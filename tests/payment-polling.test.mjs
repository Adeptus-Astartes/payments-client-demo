import assert from 'node:assert/strict'
import { test } from 'node:test'
import { randomUUID } from 'node:crypto'
import { PaymentStatus } from '../src/lib/checkout-status.ts'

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
  response = Response.json({ paymentId, status: PaymentStatus.PENDING })
  await scheduled.shift().callback()
  assert.deepEqual(updates, [PaymentStatus.PENDING])
  stop()
  assert.ok(read.mock.calls.at(-1).arguments[1].signal.aborted)
  scheduled.length = 0
  for (const status of [PaymentStatus.CANCELED, PaymentStatus.REVIEW, PaymentStatus.PAID]) {
    response = Response.json({ paymentId, status })
    watchPayment(payment, update)
    await new Promise(resolve => setImmediate(resolve))
    assert.equal(updates.at(-1), status)
    assert.equal(scheduled.length, 0)
  }
})
