'use client'

import { useEffect, useRef, useState } from 'react'
import type { Order } from '../../lib/orders'
import { submitPayment, watchPayment, type PaymentStatus } from './payment-client'
import StripeCard from './stripe-card'
import { formatPrice } from './price'

type Props = { buyerId: string; order: Order; restart: () => void }
type State = PaymentStatus | 'PAYABLE' | 'SUBMITTING' | 'PAUSED' | 'EXPIRED' | 'UNAUTHENTICATED'

const button = 'mt-4 w-full rounded-xl bg-stone-900 px-4 py-3 font-medium text-white hover:bg-stone-800 disabled:opacity-60'
const errors: Record<string, string> = {
  STALE_QUOTE: 'The quote expired or changed. Review the current price before paying.',
  INVENTORY_UNAVAILABLE: 'This session is no longer available.',
  IDEMPOTENCY_KEY_REUSED: 'This payment reference belongs to another order. Check your order before continuing.',
  ORDER_CLOSED: 'This order is closed. Refresh to see its current status.',
  NOT_FOUND: 'This order is unavailable.',
  THROTTLED: 'Too many requests. Please wait before retrying.',
  STORAGE_UNAVAILABLE: 'Enable session storage before paying. No request was sent.',
  UNKNOWN: 'Payment submission could not be confirmed. Retry to recover the same payment.',
}

export default function Payment({ buyerId, order, restart }: Props) {
  const [state, setState] = useState<State>(order.status === 'PENDING' && order.paymentId ? 'CREATING' : order.status)
  const [payment, setPayment] = useState(() => order.paymentId && order.status === 'PENDING'
    ? { paymentId: order.paymentId, statusUrl: '/api/payments/' + order.paymentId }
    : null)
  const [error, setError] = useState('')
  const [retryDelay, setRetryDelay] = useState(0)
  const submitting = useRef(false)

  useEffect(() => {
    if (state === 'UNAUTHENTICATED') window.location.replace('/login?next=checkout')
    if (state !== 'PAYABLE' || error === 'UNKNOWN') return
    const delay = Date.parse(order.expiresAt) - Date.now()
    const timer = setTimeout(() => setState('EXPIRED'), Math.max(0, delay))
    return () => clearTimeout(timer)
  }, [order.expiresAt, state, error])

  useEffect(() => {
    if (!retryDelay) return
    const timer = setTimeout(() => setRetryDelay(0), retryDelay)
    return () => clearTimeout(timer)
  }, [retryDelay])

  useEffect(() => {
    if (payment) return watchPayment(payment, setState)
  }, [payment])

  async function pay() {
    if (submitting.current || state !== 'PAYABLE' || retryDelay) return
    submitting.current = true
    setState('SUBMITTING')
    setError('')
    const result = await submitPayment(buyerId, order.orderId)
    submitting.current = false
    if ('paymentId' in result) {
      setState('CREATING')
      setPayment(result)
    } else if (result.code === 'UNAUTHENTICATED') {
      setState('UNAUTHENTICATED')
    } else {
      setState('PAYABLE')
      setError(result.code)
      setRetryDelay(result.retryAfter)
    }
  }

  if (state === 'PAID') return <p className="mt-5 font-medium text-emerald-700">Paid</p>
  if (state === 'REVIEW') return <p className="mt-5">Payment under review. Do not pay again.</p>
  if (state === 'UNAUTHENTICATED') return <p className="mt-5">Sign in to continue.</p>
  if (state === 'PENDING' && payment && process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.startsWith('pk_test_')) {
    return <StripeCard paymentId={payment.paymentId} refresh={() => setPayment({ ...payment })} />
  }
  if (state === 'CREATING' || (state === 'PENDING' && payment)) {
    return <p role="status" className="mt-5 font-medium">Payment pending. Checking status…</p>
  }

  const newQuote = state === 'CANCELED' || state === 'EXPIRED' ||
    error === 'STALE_QUOTE' || error === 'INVENTORY_UNAVAILABLE'
  const refresh = state === 'PAUSED' || state === 'PENDING' || error === 'ORDER_CLOSED' ||
    error === 'IDEMPOTENCY_KEY_REUSED' || error === 'NOT_FOUND'

  return (
    <>
      {state === 'CANCELED' && <p className="mt-4">Payment canceled.</p>}
      {state === 'EXPIRED' && <p className="mt-4">Order expired.</p>}
      {(state === 'PAUSED' || state === 'PENDING') && <p className="mt-4">Payment status unconfirmed. Check again before paying.</p>}
      {error && <p role="alert" className="mt-4 text-sm text-red-700">{errors[error] ?? errors.UNKNOWN}</p>}
      {newQuote ? (
        <button className={button} onClick={restart}>Get a new quote</button>
      ) : refresh ? (
        <button className={button} onClick={() => window.location.reload()}>Refresh status</button>
      ) : (
        <button className={button} disabled={state === 'SUBMITTING' || retryDelay > 0} onClick={pay}>
          {state === 'SUBMITTING' ? 'Submitting…' : error ? 'Retry payment' : 'Pay ' + formatPrice(order.totalMinor, order.currency)}
        </button>
      )}
    </>
  )
}
