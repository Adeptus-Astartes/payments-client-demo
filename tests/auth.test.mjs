import assert from 'node:assert/strict'
import { test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { Client } from 'pg'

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

test('registration, credential storage, session revocation and expiry', async t => {
  const db = new Client({ connectionString: process.env.DATABASE_URL })
  await db.connect()
  t.after(() => db.end())

  assert.equal((await post('sign-up/email', { ...buyer, password: 'short' })).status, 400)
  assert.equal((await post('sign-up/email', { ...buyer, name: '  ' })).status, 400)
  const cookie = sessionCookie(await post('sign-up/email', buyer))
  const { rows } = await db.query('SELECT "userId", password FROM accounts')
  assert.equal(rows.length, 1)
  assert.match(rows[0].userId, /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/)
  assert.ok(rows[0].password && !rows[0].password.includes(buyer.password))
  assert.equal((await post('sign-up/email', buyer)).status, 422)
  assert.equal((await page('/checkout', cookie)).status, 200)
  assert.match(await (await page('/account', cookie)).text(), /buyer@example.invalid/)
  assert.equal((await page('/account', cookie + 'x')).status, 307)
  assert.equal((await post('sign-out', {}, cookie, 'https://other.invalid')).status, 403)
  assert.equal((await page('/account', cookie)).status, 200)
  assert.equal((await post('sign-out', {}, cookie)).status, 204)
  assert.equal((await page('/account', cookie)).status, 307)
  assert.equal((await db.query('SELECT id FROM sessions')).rowCount, 0)

  const wrong = { ...buyer, password: randomUUID() }
  assert.equal((await post('sign-in/email', wrong)).status, 401)
  const fresh = sessionCookie(await post('sign-in/email', buyer))
  assert.notEqual(fresh, cookie)
  assert.equal((await page('/account', fresh)).status, 200)
  await db.query('UPDATE sessions SET "expiresAt" = now() WHERE "userId" = $1', [rows[0].userId])
  assert.equal((await page('/checkout', fresh)).status, 307)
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
