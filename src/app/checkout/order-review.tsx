'use client'

import { useEffect, useRef, useState } from 'react'
import { resumeLogin, type Product } from '../../lib/catalog'
import { OrderStatus } from '../../lib/checkout-status'
import type { Order, Quote } from '../../lib/orders'
import { formatPrice } from './price'
import Payment from './payment'

type Review = Quote | Order

async function request<T>(path: string, body?: Record<string, string>): Promise<T> {
  const response = await fetch('/api/' + path, {
    method: body ? 'POST' : 'GET',
    headers: body ? { 'Content-Type': 'application/json' } : {},
    body: body && JSON.stringify(body),
    cache: 'no-store',
  })
  if (response.status === 401) resumeLogin()
  if (!response.ok) throw new Error(String(response.status))
  return response.json()
}

async function resume(key: string, productId: string): Promise<Review> {
  const id = sessionStorage.getItem(key)
  const quote = id
    ? await request<Quote>('checkouts/' + encodeURIComponent(id))
    : await request<Quote>('checkouts', { productId })
  // Save the checkout before the buyer can submit, including across a lost order response.
  sessionStorage.setItem(key, quote.checkoutId)
  return quote.orderId ? request<Order>('orders/' + quote.orderId) : quote
}

export default function OrderReview({ buyerId, product }: { buyerId: string; product: Product }) {
  const key = product.id + ':checkout:' + buyerId
  const initial = useRef<Promise<Review> | null>(null)
  const [review, setReview] = useState<Review>()
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string>()
  const [expired, setExpired] = useState(false)

  useEffect(() => {
    let active = true
    initial.current ??= resume(key, product.id)
    initial.current.then(
      result => { if (active) setReview(result) },
      cause => { if (active) setError(cause.message) },
    )
    return () => { active = false }
  }, [key, product.id])

  useEffect(() => {
    if (!review || 'status' in review) return
    const delay = Date.parse(review.expiresAt) - Date.now()
    const timer = setTimeout(() => setExpired(true), Math.max(0, delay))
    return () => clearTimeout(timer)
  }, [review])

  async function createOrder(checkoutId: string) {
    setBusy(true)
    try {
      const { orderId } = await request<{ orderId: string }>('orders', { checkoutId })
      setReview(await request<Order>('orders/' + orderId))
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'unavailable')
    } finally {
      setBusy(false)
    }
  }

  function restart() {
    sessionStorage.removeItem(key)
    window.location.reload()
  }

  const button = 'mt-6 w-full rounded-xl bg-stone-900 px-4 py-3 font-medium text-white hover:bg-stone-800 disabled:opacity-60'
  const stale = error === '409' || error === '404' ||
    (review && ('status' in review ? review.status === OrderStatus.EXPIRED : expired || review.expired))

  return (
    <section className="rounded-2xl bg-white p-6 shadow-sm" aria-live="polite">
      <h1 className="text-sm text-stone-500">{review?.orderId ? 'Order summary' : 'Review your order'}</h1>
      {review && (
        <>
          <p className="mt-2 text-stone-800">{review.description}</p>
          <p className="mt-6 text-sm text-stone-500">Total</p>
          <p className="mt-1 text-4xl font-semibold tracking-tight text-stone-900">
            {formatPrice(review.totalMinor, review.currency)}
          </p>
        </>
      )}
      {stale ? (
        <>
          <p className="mt-4 text-sm">This checkout is no longer available.</p>
          <button className={button} onClick={restart}>Get a new quote</button>
        </>
      ) : error ? (
        <>
          <p role="alert" className="mt-4 text-sm text-red-700">
            {error === '429' ? 'Too many requests. Please wait before retrying.' : 'Could not load your order. Please try again.'}
          </p>
          <button className={button} onClick={() => window.location.reload()}>Retry</button>
        </>
      ) : !review ? (
        <p className="mt-4">Loading checkout…</p>
      ) : 'status' in review ? (
        <>
          <Payment key={review.orderId} buyerId={buyerId} order={review} restart={restart} repeatable={product.repeatable} />
          <p className="mt-2 break-all text-xs text-stone-500">Order {review.orderId}</p>
        </>
      ) : (
        <>
          <p className="mt-4 text-sm text-stone-500">
            Quote expires at {new Date(review.expiresAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}
          </p>
          <button className={button} disabled={busy} onClick={() => createOrder(review.checkoutId)}>
            {busy ? 'Creating order…' : 'Create order'}
          </button>
        </>
      )}
    </section>
  )
}
