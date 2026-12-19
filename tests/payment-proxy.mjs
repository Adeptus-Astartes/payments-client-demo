import assert from 'node:assert/strict'
import { randomUUID } from 'node:crypto'
import { once } from 'node:events'
import { createServer } from 'node:http'
import { decodeJwt } from 'jose'
import { paymentRequest } from '../src/lib/payments.ts'

export async function verifyProxy(cookie, owner) {
  const origin = process.env.BETTER_AUTH_URL
  const api = origin + '/api/payments'
  const orderId = randomUUID()
  const paymentId = randomUUID()
  const key = randomUUID()
  const headers = {
    cookie, origin, 'content-type': 'application/json', 'idempotency-key': key,
    authorization: 'Bearer untrusted', 'x-real-ip': '192.0.2.1', 'x-forwarded-for': '192.0.2.2',
  }
  const submit = (changes = {}, body = { orderId }) => fetch(api, {
    method: 'POST', headers: { ...headers, ...changes }, body: JSON.stringify(body),
  })
  const read = () => fetch(api + '/' + paymentId, { headers })
  const calls = []
  let behavior = 'normal'
  const upstream = createServer(async (req, res) => {
    let body = ''
    for await (const chunk of req) body += chunk
    calls.push({ headers: req.headers, url: req.url, body })
    if (behavior === 'timeout') return
    if (behavior === 'redirect') return res.writeHead(307, { Location: '/unexpected' }).end()
    res.setHeader('content-type', 'application/json')
    res.setHeader('set-cookie', 'upstream=private')
    if (behavior === 'invalid') return res.end('{}')
    if (req.url.endsWith('/checkout')) {
      return res.end(JSON.stringify({ clientSecret: 'pi_test_secret_example', secret: 'private' }))
    }
    if (req.method === 'POST') {
      res.writeHead(202).end(JSON.stringify({ paymentId, statusUrl: '/v1/payments/' + paymentId, secret: 'private' }))
    } else {
      res.end(JSON.stringify({ paymentId, status: 'PENDING', secret: 'private' }))
    }
  })
  upstream.listen(3428, '127.0.0.1')
  await once(upstream, 'listening')
  try {
    assert.equal((await submit({ cookie: '' })).status, 401)
    assert.equal((await fetch(api + '/' + paymentId)).status, 401)
    assert.equal((await submit({ origin: 'https://other.invalid' })).status, 403)
    assert.equal((await submit({ 'idempotency-key': 'invalid' })).status, 400)
    assert.equal((await submit({ 'content-type': 'text/plain' })).status, 415)
    assert.equal((await submit({}, { orderId, amount: 1 })).status, 400)
    assert.equal((await submit({}, { orderId: 'x'.repeat(2048) })).status, 400)
    assert.equal((await fetch(api + '/invalid', { headers })).status, 400)
    assert.equal(calls.length, 0)
    const response = await submit()
    assert.equal(response.status, 202)
    assert.match(response.headers.get('cache-control'), /no-store/)
    assert.equal(response.headers.get('set-cookie'), null)
    assert.deepEqual(await response.json(), { paymentId, statusUrl: '/api/payments/' + paymentId })
    assert.equal(calls[0].url, '/v1/payments')
    assert.equal(calls[0].headers['idempotency-key'], key)
    assert.deepEqual(JSON.parse(calls[0].body), { orderId })
    assert.deepEqual(await (await read()).json(), { paymentId, status: 'PENDING' })
    assert.equal(calls[1].url, '/v1/payments/' + paymentId)
    const checkout = api + '/' + paymentId + '/checkout'
    assert.equal((await fetch(checkout)).status, 401)
    const credentials = await fetch(checkout, { headers })
    assert.match(credentials.headers.get('cache-control'), /no-store/)
    assert.deepEqual(await credentials.json(), { clientSecret: 'pi_test_secret_example' })
    assert.equal(calls[2].url, '/v1/payments/' + paymentId + '/checkout')
    for (const call of calls) {
      assert.equal(call.headers.cookie, undefined)
      assert.equal(call.headers['x-forwarded-for'], undefined)
      assert.equal(call.headers['x-real-ip'], undefined)
      const claims = decodeJwt(call.headers.authorization.slice(7))
      assert.equal(claims.sub, owner)
      assert.equal(claims.client_ip, undefined)
    }

    process.env.PAYMENTS_TRUST_PROXY = 'true'
    const trusted = new Request(api + '/' + paymentId, { headers })
    assert.equal((await paymentRequest(trusted, paymentId)).status, 200)
    assert.equal(decodeJwt(calls.at(-1).headers.authorization.slice(7)).client_ip, '192.0.2.1')
    trusted.headers.set('x-real-ip', '192.0.2.1, 192.0.2.2')
    assert.equal((await paymentRequest(trusted, paymentId)).status, 400)

    behavior = 'invalid'
    assert.equal((await fetch(checkout, { headers })).status, 502)
    assert.equal((await read()).status, 502)
    behavior = 'redirect'
    assert.equal((await read()).status, 502)
    behavior = 'timeout'
    assert.equal((await submit()).status, 504)
  } finally {
    process.env.PAYMENTS_TRUST_PROXY = 'false'
    upstream.close()
    upstream.closeAllConnections()
    await once(upstream, 'close')
  }
}
