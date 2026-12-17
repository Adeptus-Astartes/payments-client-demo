import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'
import { Client } from 'pg'
import { paymentRequest } from '../src/lib/payments.ts'

// Exercise the real Spring resource server. Only the unrelated limiter is stubbed.
export async function verifyPayments(identity, token, owner, cookie) {
  await identity.query('CREATE DATABASE payments')
  const url = new URL(process.env.DATABASE_URL)
  url.pathname = '/payments'
  const db = new Client({ connectionString: url.href })
  await db.connect()
  let deny = false
  let clientIp
  const limiter = createServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    const { entries } = JSON.parse(body)
    if (entries.remote_address) clientIp = entries.remote_address
    const rule = entries.user_id ? 'per-user' : entries.remote_address ? 'per-ip' : 'global'
    res.setHeader('Content-Type', 'application/json')
    if (deny) res.setHeader('Retry-After', '7')
    res.end(JSON.stringify({ allowed: !deny, rule }))
  })
  limiter.listen(0, '127.0.0.1')
  await once(limiter, 'listening')

  const spring = spawn('java', ['-jar', process.env.PAYMENTS_TEST_JAR], {
    env: {
      PATH: process.env.PATH,
      SERVER_ADDRESS: '127.0.0.1',
      SERVER_PORT: '3428',
      PAYMENTS_JWT_ISSUER_URI: process.env.BETTER_AUTH_URL,
      PAYMENTS_JWT_AUDIENCE: 'payments',
      PAYMENTS_DB_URL: 'jdbc:postgresql://' + url.host + url.pathname,
      PAYMENTS_DB_USER: url.username,
      PAYMENTS_DB_PASSWORD: url.password,
      PAYMENTS_RATE_LIMIT_URL: 'http://127.0.0.1:' + limiter.address().port,
    },
    stdio: 'inherit',
  })
  try {
    await once(spring, 'spawn')
    const base = 'http://127.0.0.1:3428'
    for (let i = 0; i < 100; i++) {
      assert.equal(spring.exitCode, null, 'Spring exited before becoming ready')
      const health = await fetch(base + '/actuator/health').catch(() => null)
      if (health?.ok) break
      await delay(200)
    }
    const { payment, order } = await seedPayment(db, owner)
    const foreign = await seedPayment(db, randomUUID())
    const endpoint = base + '/v1/payments/' + payment
    const read = (jwt, id = payment) => fetch(base + '/v1/payments/' + id, { headers: { Authorization: 'Bearer ' + jwt } })
    assert.equal((await fetch(endpoint)).status, 401)
    const response = await read(token)
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { paymentId: payment, status: 'CREATING' })
    assert.equal((await read(token.slice(0, -5) + 'xxxxx')).status, 401)
    assert.equal((await read(token, foreign.payment)).status, 404)

    const api = process.env.BETTER_AUTH_URL + '/api/payments'
    assert.equal(clientIp, '127.0.0.1')
    process.env.PAYMENTS_TRUST_PROXY = 'true'
    try {
      const request = new Request(api + '/' + payment, { headers: { cookie, 'x-real-ip': '192.0.2.7' } })
      assert.equal((await paymentRequest(request, payment)).status, 200)
      assert.equal(clientIp, '192.0.2.7')
    } finally {
      process.env.PAYMENTS_TRUST_PROXY = 'false'
    }

    const key = randomUUID()
    const submit = (orderId, idempotencyKey = key) => fetch(api, {
      method: 'POST',
      headers: { cookie, origin: process.env.BETTER_AUTH_URL, 'Content-Type': 'application/json', 'Idempotency-Key': idempotencyKey },
      body: JSON.stringify({ orderId }),
    })
    // Discard the first accepted response and recover using the original key.
    const first = await submit(order)
    assert.equal(first.status, 202)
    await first.body.cancel()
    const replay = await submit(order)
    assert.equal(replay.status, 202)
    const accepted = await replay.json()
    assert.deepEqual(accepted, { paymentId: payment, statusUrl: '/api/payments/' + payment })
    const status = await fetch(process.env.BETTER_AUTH_URL + accepted.statusUrl, { headers: { cookie } })
    assert.equal(clientIp, '127.0.0.1')
    assert.deepEqual(await status.json(), { paymentId: payment, status: 'CREATING' })
    assert.equal((await submit(foreign.order)).status, 404)
    assert.equal((await fetch(api + '/' + foreign.payment, { headers: { cookie } })).status, 404)
    const payable = randomUUID()
    await db.query(`INSERT INTO orders (id, user_id, checkout_id, line_items, total_minor, currency, expires_at)
      VALUES ($1, $2, gen_random_uuid(), '[{"quantity":1}]', 1200, 'USD', now() + interval '1 hour')`, [payable, owner])
    const conflict = await submit(payable)
    assert.equal(conflict.status, 409)
    assert.deepEqual(await conflict.json(), { code: 'IDEMPOTENCY_KEY_REUSED' })
    assert.equal((await submit(payable, randomUUID())).status, 503)
    deny = true
    const limited = await submit(order)
    assert.equal(limited.status, 429)
    assert.equal(limited.headers.get('retry-after'), '7')
    assert.equal((await db.query('SELECT * FROM api_requests')).rowCount, 1)
    assert.equal((await db.query('SELECT * FROM payments WHERE order_id = $1', [order])).rowCount, 1)
    assert.equal((await db.query('SELECT operation FROM provider_operations WHERE payment_id = $1 AND operation = $2', [payment, 'CREATE'])).rowCount, 1)
  } finally {
    if (spring.kill()) await once(spring, 'exit')
    limiter.close()
    await db.end()
  }
}

async function seedPayment(db, buyer) {
  const order = randomUUID()
  const payment = randomUUID()
  await db.query(`INSERT INTO orders (id, user_id, checkout_id, line_items, total_minor, currency, expires_at, status)
    VALUES ($1, $2, gen_random_uuid(), '[{"quantity":1}]', 1200, 'USD', now() + interval '1 hour', 'PENDING')`, [order, buyer])
  await db.query(`INSERT INTO payments (id, order_id, amount_minor, currency, provider, account, environment)
    VALUES ($1, $2, 1200, 'USD', 'stripe', 'test', 'SANDBOX')`, [payment, order])
  await db.query(`INSERT INTO provider_operations (payment_id, operation, provider_key, request_parameters)
    VALUES ($1, 'CREATE', $2, '{}')`, [payment, randomUUID()])
  return { payment, order }
}
