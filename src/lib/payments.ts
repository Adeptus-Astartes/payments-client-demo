import 'server-only'
import { isIP } from 'node:net'
import { PaymentStatus } from './checkout-status'
import { createdOrder, order, quote } from './orders'
import { issuePaymentsToken, paymentsIssuer } from './payments-jwt'

const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const keyV4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const states = new Set(Object.values(PaymentStatus))
const noStore = { 'Cache-Control': 'private, no-store' }

function failure(status: number, code: string, retryAfter?: string | null) {
  const headers = new Headers(noStore)
  if (retryAfter) headers.set('Retry-After', retryAfter)
  return Response.json({ code }, { status, headers })
}

const inputFields = { payments: 'orderId', orders: 'checkoutId', checkouts: 'productId' } as const
type Resource = keyof typeof inputFields

async function submitBody(request: Request, resource: Resource) {
  const reader = request.body?.getReader()
  if (!reader) return null
  const bytes = new Uint8Array(1024)
  let size = 0
  while (true) {
    const { done, value } = await reader.read()
    if (done) break
    if (size + value.length > bytes.length) {
      await reader.cancel()
      return null
    }
    bytes.set(value, size)
    size += value.length
  }
  try {
    const raw = new TextDecoder('utf-8', { fatal: true }).decode(bytes.subarray(0, size))
    const input = JSON.parse(raw)
    // Keep the original JSON so Spring's strict parser can detect duplicate keys.
    const value = input?.[inputFields[resource]]
    if (typeof value !== 'string' || Object.keys(input).length !== 1) return null
    const valid = resource === 'checkouts' ? /^[a-z0-9-]{1,64}$/.test(value) : uuid.test(value)
    return valid ? raw : null
  } catch {
    // Invalid UTF-8 or JSON.
  }
  return null
}

export function paymentRequest(request: Request, id?: string) {
  return checkoutRequest(request, 'payments', id)
}

export async function checkoutRequest(request: Request, resource: Resource, id?: string, action?: 'checkout') {
  if (action && (resource !== 'payments' || !id)) return failure(400, 'INVALID_PAYMENT_ID')
  const submitting = id === undefined
  if (submitting && request.headers.get('origin') !== paymentsIssuer()) {
    return failure(403, 'INVALID_ORIGIN')
  }

  let clientIp: string | undefined
  if (process.env.PAYMENTS_TRUST_PROXY === 'true') {
    const address = request.headers.get('x-real-ip')
    if (!address || !isIP(address) || address.includes('%')) return failure(400, 'INVALID_CLIENT_IP')
    clientIp = address
  }
  const token = await issuePaymentsToken(request.headers, clientIp)
  if (!token) return failure(401, 'UNAUTHENTICATED')

  const headers = new Headers({ Authorization: 'Bearer ' + token })
  let body: string | undefined
  if (submitting) {
    const type = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
    if (type !== 'application/json') return failure(415, 'UNSUPPORTED_MEDIA_TYPE')
    if (resource === 'payments') {
      const key = request.headers.get('idempotency-key')
      if (!key || !keyV4.test(key)) return failure(400, 'INVALID_IDEMPOTENCY_KEY')
      headers.set('Idempotency-Key', key)
    }
    const raw = await submitBody(request, resource)
    if (!raw) return failure(400, 'INVALID_ORDER')
    body = raw
    headers.set('Content-Type', 'application/json')
  } else if (!uuid.test(id)) {
    return failure(400, resource === 'payments' ? 'INVALID_PAYMENT_ID' : 'INVALID_ID')
  }

  const origin = process.env.PAYMENTS_API_URL ?? 'http://127.0.0.1:8081'
  const timeout = Number(process.env.PAYMENTS_API_TIMEOUT_MS ?? 5000)
  if (!Number.isSafeInteger(timeout) || timeout < 1 || timeout > 2_147_483_647) {
    return failure(500, 'INVALID_PAYMENTS_TIMEOUT')
  }
  const signal = AbortSignal.timeout(timeout)
  try {
    const path = '/v1/' + resource + (submitting ? '' : '/' + id) + (action ? '/checkout' : '')
    const response = await fetch(new URL(path, origin), {
      method: submitting ? 'POST' : 'GET',
      headers, body, signal, cache: 'no-store', redirect: 'error',
    })
    if (action && response.ok) {
      const result = await response.json()
      const clientSecret = result?.clientSecret
      if (response.status !== 200 || typeof clientSecret !== 'string' || !/^pi_[a-zA-Z0-9]+_secret_[a-zA-Z0-9]+$/.test(clientSecret)) {
        return failure(502, 'INVALID_PAYMENTS_RESPONSE')
      }
      return Response.json({ clientSecret }, { headers: noStore })
    }
    return await checkoutResponse(response, resource, id)
  } catch {
    return signal.aborted ? failure(504, 'PAYMENTS_TIMEOUT') : failure(502, 'PAYMENTS_UNAVAILABLE')
  }
}

async function checkoutResponse(response: Response, resource: Resource, id?: string) {
  const { status } = response
  if (!response.ok) {
    const retryAfter = response.headers.get('retry-after')
    if (status === 409 || response.headers.get('content-type')?.includes('application/json')) {
      const error = await response.json().catch(cause => {
        if (cause instanceof SyntaxError) return null
        throw cause
      })
      if (typeof error?.code === 'string' && /^[A-Z0-9_]{1,80}$/.test(error.code)) {
        return failure(status, error.code, retryAfter)
      }
    }
    return failure(status, 'PAYMENTS_ERROR', retryAfter)
  }

  const result = await response.json()
  if (resource !== 'payments') {
    const schema = resource === 'checkouts' ? quote : id ? order : createdOrder
    const parsed = schema.safeParse(result)
    const expected = resource === 'checkouts' && !id ? 201 : 200
    if (!parsed.success || status !== expected ||
        (id && result[resource === 'checkouts' ? 'checkoutId' : 'orderId'] !== id.toLowerCase())) {
      return failure(502, 'INVALID_PAYMENTS_RESPONSE')
    }
    return Response.json(parsed.data, { status, headers: noStore })
  }
  const paymentId = result?.paymentId
  if (typeof paymentId === 'string' && uuid.test(paymentId)) {
    if (!id && status === 202 && result.statusUrl === '/v1/payments/' + paymentId) {
      return Response.json({ paymentId, statusUrl: '/api/payments/' + paymentId }, { status, headers: noStore })
    }
    if (id?.toLowerCase() === paymentId && status === 200 && states.has(result.status)) {
      return Response.json({ paymentId, status: result.status }, { headers: noStore })
    }
  }
  return failure(502, 'INVALID_PAYMENTS_RESPONSE')
}
