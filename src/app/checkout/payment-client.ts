import { CheckoutState, PaymentStatus } from '../../lib/checkout-status'

type Accepted = { paymentId: string; statusUrl: string }
type Failure = { code: string; retryAfter: number }

function retryAfter(response: Response) {
  const value = response.headers.get('Retry-After')
  if (!value) return 0
  const ms = /^\d+$/.test(value) ? Number(value) * 1000 : Date.parse(value) - Date.now()
  return Number.isFinite(ms) ? Math.min(Math.max(ms, 0), 2_147_483_647) : 0
}

export async function submitPayment(buyerId: string, orderId: string): Promise<Accepted | Failure> {
  const slot = 'payment:' + buyerId + ':' + orderId
  let key: string
  try {
    key = sessionStorage.getItem(slot) ?? crypto.randomUUID()
    // Persist before sending. A timeout cannot tell us whether Spring committed.
    sessionStorage.setItem(slot, key)
  } catch {
    return { code: 'STORAGE_UNAVAILABLE', retryAfter: 0 }
  }

  try {
    const response = await fetch('/api/payments', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'Idempotency-Key': key },
      body: JSON.stringify({ orderId }),
      signal: AbortSignal.timeout(15_000),
    })
    if (response.status === 401) return { code: CheckoutState.UNAUTHENTICATED, retryAfter: 0 }
    if (response.status === 429) return { code: 'THROTTLED', retryAfter: retryAfter(response) || 5000 }
    if (response.status === 404) return { code: 'NOT_FOUND', retryAfter: 0 }
    if (response.status === 409) {
      const { code } = await response.json()
      return { code: code ?? 'ORDER_CLOSED', retryAfter: 0 }
    }
    if (response.status === 202) {
      const { paymentId, statusUrl } = await response.json()
      if (typeof paymentId === 'string' && statusUrl === '/api/payments/' + paymentId) {
        return { paymentId, statusUrl }
      }
    }
    return { code: 'UNKNOWN', retryAfter: retryAfter(response) }
  } catch {
    return { code: 'UNKNOWN', retryAfter: 0 }
  }
}

export function watchPayment(
  payment: Accepted,
  update: (status: PaymentStatus | typeof CheckoutState.PAUSED | typeof CheckoutState.UNAUTHENTICATED) => void,
) {
  const controller = new AbortController()
  let timer: ReturnType<typeof setTimeout>
  let attempts = 0

  async function check() {
    let delay = Math.min(1000 * 2 ** attempts++, 10_000)
    try {
      const response = await fetch(payment.statusUrl, {
        cache: 'no-store',
        signal: AbortSignal.any([controller.signal, AbortSignal.timeout(15_000)]),
      })
      if (controller.signal.aborted) return
      if (response.status === 401) return update(CheckoutState.UNAUTHENTICATED)
      if (response.status === 200) {
        const { paymentId, status } = await response.json()
        if (controller.signal.aborted) return
        if (paymentId !== payment.paymentId) return update(CheckoutState.PAUSED)
        if (status === PaymentStatus.PAID || status === PaymentStatus.CANCELED || status === PaymentStatus.REVIEW) return update(status)
        if (status !== PaymentStatus.CREATING && status !== PaymentStatus.PENDING) return update(CheckoutState.PAUSED)
        update(status)
      } else if (response.status === 429 || response.status >= 500) {
        delay = Math.max(delay, retryAfter(response))
      } else {
        return update(CheckoutState.PAUSED)
      }
    } catch {
      // Retry transient read failures without resubmitting the payment.
    }
    if (controller.signal.aborted) return
    if (attempts >= 20) return update(CheckoutState.PAUSED)
    timer = setTimeout(check, delay)
  }

  void check()
  return () => {
    controller.abort()
    clearTimeout(timer)
  }
}
