import assert from 'node:assert/strict'
import { test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { Client } from 'pg'
import { createRemoteJWKSet, decodeJwt, jwtVerify } from 'jose'
import { issuePaymentsToken } from '../src/lib/payments-jwt.ts'
import { getDb } from '../src/lib/db.ts'
import { verifyProxy } from './payment-proxy.mjs'
import { verifyPayments } from './payments.mjs'

const base = process.env.BETTER_AUTH_URL
assert.equal(base, 'http://127.0.0.1:3427', 'Run with npm run test:auth')
assert.match(process.env.DATABASE_URL, /^postgresql:\/\/postgres:auth_test@127\.0\.0\.1:\d+\/postgres$/)
const buyer = { name: 'Test Buyer', email: 'buyer@example.invalid', password: randomUUID() }

function post(path, body, cookie = '', origin = base) {
  return fetch(base + '/api/auth/' + path, {
    method: 'POST',
    headers: { origin, cookie, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
    redirect: 'manual',
  })
}

function page(path, cookie = '') {
  return fetch(base + path, { headers: { cookie }, redirect: 'manual' })
}

function sessionCookie(response) {
  assert.equal(response.status, 204)
  const cookie = response.headers.getSetCookie().find(value => value.includes('session_token='))
  assert.match(cookie, /HttpOnly/i)
  assert.match(cookie, /SameSite=Lax/i)
  assert.match(cookie, /Max-Age=604800/i)
  return cookie.split(';')[0]
}

test('checkout and account require a session', async () => {
  for (const [path, destination] of [['/checkout', '/login?next=checkout'], ['/account', '/login']]) {
    const response = await page(path)
    assert.equal(response.status, 307)
    assert.equal(response.headers.get('location'), destination)
  }
})

test('registration, payment routes, session revocation and expiry', async t => {
  const db = new Client({ connectionString: process.env.DATABASE_URL })
  await db.connect()
  t.after(() => db.end())
  t.after(() => getDb().$disconnect())
  assert.equal(await issuePaymentsToken(new Headers()), null)

  assert.equal((await post('sign-up/email', { ...buyer, password: 'short' })).status, 400)
  assert.equal((await post('sign-up/email', { ...buyer, name: '  ' })).status, 400)
  const cookie = sessionCookie(await post('sign-up/email', buyer))
  const { rows } = await db.query('SELECT "userId", password FROM accounts')
  assert.equal(rows.length, 1)
  assert.match(rows[0].userId, /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)
  assert.ok(rows[0].password && !rows[0].password.includes(buyer.password))
  const request = new Headers({ cookie })
  const token = await verifyToken(request, rows[0].userId)
  await verifyProxy(cookie, rows[0].userId)
  if (process.env.PAYMENTS_TEST_JAR) {
    await verifyPayments(db, token, rows[0].userId, cookie)
  }
  assert.equal((await post('sign-up/email', buyer)).status, 422)
  assert.equal((await page('/checkout', cookie)).status, 200)
  assert.match(await (await page('/account', cookie)).text(), /buyer@example.invalid/)
  assert.equal((await page('/account', cookie + 'x')).status, 307)
  assert.equal((await post('sign-out', {}, cookie, 'https://other.invalid')).status, 403)
  assert.equal((await page('/account', cookie)).status, 200)
  assert.equal((await post('sign-out', {}, cookie)).status, 204)
  assert.equal((await page('/account', cookie)).status, 307)
  assert.equal((await db.query('SELECT id FROM sessions')).rowCount, 0)
  assert.equal(await issuePaymentsToken(request), null)

  const wrong = { ...buyer, password: randomUUID() }
  assert.equal((await post('sign-in/email', wrong)).status, 401)
  const fresh = sessionCookie(await post('sign-in/email', buyer))
  assert.notEqual(fresh, cookie)
  assert.equal((await page('/account', fresh)).status, 200)
  const expires = new Date(Date.now() + 60_000)
  await db.query('UPDATE sessions SET "expiresAt" = $1 WHERE "userId" = $2', [expires, rows[0].userId])
  const short = await issuePaymentsToken(new Headers({ cookie: fresh }))
  assert.equal(decodeJwt(short).exp, Math.floor(expires.getTime() / 1000))
  await db.query('UPDATE sessions SET "expiresAt" = now() WHERE "userId" = $1', [rows[0].userId])
  assert.equal((await page('/checkout', fresh)).status, 307)
  assert.equal(await issuePaymentsToken(new Headers({ cookie: fresh })), null)
})

test('registration and login are throttled separately', async () => {
  for (const [path, limit] of [['sign-up/email', 5], ['sign-in/email', 10]]) {
    let status
    for (let i = 0; i <= limit; i++) {
      status = (await post(path, { ...buyer, password: 'short' })).status
      if (status === 429) break
      assert.equal(status, path === 'sign-up/email' ? 400 : 401)
    }
    assert.equal(status, 429)
  }
})

async function verifyToken(request, owner) {
  const token = await issuePaymentsToken(request)
  const discovery = await (await fetch(base + '/.well-known/openid-configuration')).json()
  assert.equal(discovery.issuer, base)
  assert.equal(discovery.jwks_uri, base + '/.well-known/jwks.json')
  const { keys } = await (await fetch(discovery.jwks_uri)).json()
  assert.deepEqual(Object.keys(keys[0]).sort(), ['alg', 'e', 'kid', 'kty', 'n', 'use'])
  const { payload, protectedHeader } = await jwtVerify(token, createRemoteJWKSet(new URL(discovery.jwks_uri)), {
    algorithms: ['RS256'], issuer: base, audience: 'payments', subject: owner,
  })
  assert.equal(protectedHeader.kid, keys[0].kid)
  assert.deepEqual(Object.keys(payload).sort(), ['aud', 'exp', 'iat', 'iss', 'sub'])
  assert.equal(payload.exp - payload.iat, 300)
  assert.equal((await page('/api/auth/token', request.get('cookie'))).status, 405)
  return token
}

test('payment polling stops after a terminal response or unmount', async t => {
  const { watchPayment } = await import('../src/app/checkout/payment-client.ts')
  const paymentId = randomUUID()
  const payment = { paymentId, statusUrl: '/api/payments/' + paymentId }
  const scheduled = []
  t.mock.method(globalThis, 'setTimeout', (callback, ms) => scheduled.push({ callback, ms }))
  let response
  const read = t.mock.method(globalThis, 'fetch', async () => response)
  const updates = []
  const update = state => updates.push(state)
  response = new Response(null, { status: 429, headers: { 'Retry-After': '7' } })
  const stop = watchPayment(payment, update)
  await new Promise(resolve => setImmediate(resolve))
  assert.equal(scheduled[0].ms, 7000)
  response = Response.json({ paymentId, status: 'PENDING' })
  await scheduled.shift().callback()
  assert.deepEqual(updates, ['PENDING'])
  stop()
  assert.ok(read.mock.calls.at(-1).arguments[1].signal.aborted)
  scheduled.length = 0
  for (const status of ['CANCELED', 'REVIEW', 'PAID']) {
    response = Response.json({ paymentId, status })
    watchPayment(payment, update)
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(updates.at(-1), status)
    assert.equal(scheduled.length, 0)
  }
})
