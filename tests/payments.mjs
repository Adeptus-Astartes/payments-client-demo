import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'
import { Client } from 'pg'

// Exercise the real Spring resource server. Only the unrelated limiter is stubbed.
export async function verifyPayments(identity, token, owner) {
  await identity.query('CREATE DATABASE payments')
  const url = new URL(process.env.DATABASE_URL)
  url.pathname = '/payments'
  const db = new Client({ connectionString: url.href })
  await db.connect()
  const limiter = createServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    const { entries } = JSON.parse(body)
    const rule = entries.user_id ? 'per-user' : entries.remote_address ? 'per-ip' : 'global'
    res.setHeader('Content-Type', 'application/json')
    res.end(JSON.stringify({ allowed: true, rule }))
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
    const payment = await seedPayment(db, owner)
    const foreign = await seedPayment(db, randomUUID())
    const endpoint = base + '/v1/payments/' + payment
    const read = (jwt, id = payment) => fetch(base + '/v1/payments/' + id, { headers: { Authorization: 'Bearer ' + jwt } })
    assert.equal((await fetch(endpoint)).status, 401)
    const response = await read(token)
    assert.equal(response.status, 200)
    assert.deepEqual(await response.json(), { paymentId: payment, status: 'CREATING' })
    assert.equal((await read(token.slice(0, -5) + 'xxxxx')).status, 401)
    assert.equal((await read(token, foreign)).status, 404)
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
  return payment
}
