import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { setTimeout as delay } from 'node:timers/promises'
import { Client } from 'pg'
import { submitPayment, watchPayment } from '../src/app/checkout/payment-client.ts'
import { products } from '../src/lib/catalog.ts'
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
    for (const item of products) {
      const row = await db.query('SELECT description, unit_minor, currency, single_purchase FROM products WHERE id = $1', [item.id])
      assert.deepEqual(row.rows, [{ description: item.name + ' · ' + item.detail, unit_minor: String(item.cents), currency: 'USD', single_purchase: !item.repeatable }])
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
    const { payable, current } = await verifyOrders(db, cookie, owner, foreign.order)
    const conflict = await submit(payable)
    assert.equal(conflict.status, 409)
    assert.deepEqual(await conflict.json(), { code: 'IDEMPOTENCY_KEY_REUSED' })
    const stale = await submit(payable, randomUUID())
    assert.equal(stale.status, 409)
    assert.deepEqual(await stale.json(), { code: 'STALE_QUOTE' })
    await verifySubmission(db, cookie, owner, current)
    deny = true
    const limited = await submit(order)
    assert.equal(limited.status, 429)
    assert.equal(limited.headers.get('retry-after'), '7')
    assert.equal((await db.query('SELECT * FROM api_requests')).rowCount, 2)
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

async function verifyOrders(db, cookie, buyer, foreignOrder) {
  const origin = process.env.BETTER_AUTH_URL
  const post = (path, body, extraHeaders) => fetch(origin + '/api/' + path, {
    method: 'POST',
    headers: { cookie, origin, 'Content-Type': 'application/json', ...extraHeaders },
    body: JSON.stringify(body),
  })
  const get = path => fetch(origin + '/api/' + path, { headers: { cookie } })
  const product = { productId: 'coins-500' }
  assert.equal((await post('checkouts', product, { cookie: '' })).status, 401)
  assert.equal((await post('checkouts', product, { origin: 'https://other.invalid' })).status, 403)
  assert.equal((await post('checkouts', { ...product, totalMinor: 1 })).status, 400)
  const start = await post('checkouts', product)
  assert.equal(start.status, 201)
  const quote = await start.json()
  assert.equal(quote.orderId, null)
  assert.equal(quote.totalMinor, 199)
  assert.equal(quote.currency, 'USD')
  const checkout = { checkoutId: quote.checkoutId }
  assert.equal((await post('orders', { ...checkout, userId: buyer })).status, 400)
  assert.equal((await post('orders', checkout, { origin: 'https://other.invalid' })).status, 403)
  assert.equal((await get('orders/' + foreignOrder)).status, 404)

  // A new catalog price must not alter a quote the buyer has already seen.
  await db.query("UPDATE products SET unit_minor = 249 WHERE id = 'coins-500'")
  const first = await post('orders', checkout)
  assert.equal(first.status, 200)
  await first.body.cancel()
  const restored = await (await get('checkouts/' + quote.checkoutId)).json()
  const { orderId } = await (await post('orders', checkout)).json()
  assert.equal(restored.orderId, orderId)
  const summary = await get('orders/' + orderId)
  assert.match(summary.headers.get('cache-control'), /no-store/)
  assert.deepEqual(await summary.json(), {
    orderId, description: 'Raider’s Purse · 500 Gold', totalMinor: 199, currency: 'USD',
    expiresAt: quote.expiresAt, status: 'PAYABLE', paymentId: null,
  })
  const saved = await db.query('SELECT user_id, line_items FROM orders WHERE checkout_id = $1', [quote.checkoutId])
  assert.equal(saved.rowCount, 1)
  assert.equal(saved.rows[0].user_id, buyer)
  assert.equal(saved.rows[0].line_items[0].unitMinor, 199)
  const fresh = await (await post('checkouts', product)).json()
  assert.equal(fresh.totalMinor, 249)
  const current = await (await post('orders', { checkoutId: fresh.checkoutId })).json()
  return { payable: orderId, current: current.orderId }
}

// Give the browser client a session, a relative URL base and tab-local storage.
async function verifySubmission(db, cookie, buyer, orderId) {
  const origin = process.env.BETTER_AUTH_URL
  const originalFetch = globalThis.fetch
  const storage = Object.getOwnPropertyDescriptor(globalThis, 'sessionStorage')
  const values = new Map()
  const keys = []
  Object.defineProperty(globalThis, 'sessionStorage', {
    configurable: true,
    value: { getItem: key => values.get(key), setItem: (key, value) => values.set(key, value) },
  })
  globalThis.fetch = async (path, options) => {
    const headers = { ...options.headers, cookie, origin }
    const response = await originalFetch(origin + path, { ...options, headers })
    if (options.method === 'POST') {
      keys.push(headers['Idempotency-Key'])
      if (keys.length === 1 && response.status === 202) {
        await response.body.cancel()
        throw new Error('Dropped response after commit')
      }
    }
    return response
  }
  let stop
  try {
    assert.equal((await submitPayment(buyer, orderId)).code, 'UNKNOWN')
    const summary = await (await originalFetch(origin + '/api/orders/' + orderId, { headers: { cookie } })).json()
    assert.equal(summary.status, 'PENDING')
    const accepted = await submitPayment(buyer, orderId)
    assert.equal(accepted.paymentId, summary.paymentId)
    assert.ok(accepted.paymentId)
    assert.equal(keys.length, 2)
    assert.equal(keys[0], keys[1])
    const rows = await db.query(`SELECT p.id FROM payments p
      JOIN provider_operations op ON op.payment_id = p.id AND op.operation = 'CREATE'
      JOIN product_reservations r ON r.order_id = p.order_id
      WHERE p.order_id = $1 AND p.amount_minor = 249 AND p.environment = 'SANDBOX'`, [orderId])
    assert.deepEqual(rows.rows, [{ id: accepted.paymentId }])

    const states = []
    stop = watchPayment(accepted, status => states.push(status))
    async function waitForState(expected) {
      for (let i = 0; i < 100 && states.at(-1) !== expected; i++) await delay(50)
      assert.equal(states.at(-1), expected)
    }
    await waitForState('CREATING')
    // Only the disposable database simulates the future provider worker.
    await db.query("UPDATE payments SET provider_payment_id = 'test_intent', state = 'PENDING' WHERE id = $1", [accepted.paymentId])
    await waitForState('PENDING')
    await db.query("UPDATE payments SET state = 'PAID' WHERE id = $1", [accepted.paymentId])
    await waitForState('PAID')
    assert.deepEqual(states, ['CREATING', 'PENDING', 'PAID'])
  } finally {
    stop?.()
    globalThis.fetch = originalFetch
    if (storage) Object.defineProperty(globalThis, 'sessionStorage', storage)
    else delete globalThis.sessionStorage
  }
}
