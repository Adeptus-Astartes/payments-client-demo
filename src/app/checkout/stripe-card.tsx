'use client'

import { CardElement, Elements, useElements, useStripe } from '@stripe/react-stripe-js'
import { loadStripe } from '@stripe/stripe-js/pure'
import { useState } from 'react'

type Props = { paymentId: string; refresh: () => void }

export default function StripeCard(props: Props) {
  const [stripe] = useState(() => loadStripe(process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY!))
  return <Elements stripe={stripe}><CardForm {...props} /></Elements>
}

function CardForm({ paymentId, refresh }: Props) {
  const stripe = useStripe()
  const elements = useElements()
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [submitted, setSubmitted] = useState(false)

  async function confirm() {
    const card = elements?.getElement(CardElement)
    if (!stripe || !card || busy || submitted) return
    setBusy(true)
    setError('')
    refresh()
    try {
      const response = await fetch('/api/payments/' + paymentId + '/checkout', { cache: 'no-store' })
      if (response.status === 409) return setSubmitted(true)
      if (!response.ok) throw new Error()
      const { clientSecret } = await response.json()
      const result = await stripe.confirmCardPayment(clientSecret, { payment_method: { card } })
      if (result.error) {
        setError(result.error.message || 'Check your test card and try again.')
      } else {
        setSubmitted(true)
      }
    } catch {
      setError('Could not confirm payment. Check the payment status before retrying.')
    } finally {
      setBusy(false)
      refresh()
    }
  }

  if (submitted) return <p role="status" className="mt-5">Checking payment with Stripe…</p>
  return (
    <section className="mt-5">
      <h3 className="mb-3 font-medium">Stripe sandbox · Test cards only</h3>
      <div className="rounded-xl border border-stone-300 bg-white p-3">
        <CardElement onLoadError={() => setError('Unable to load Stripe. Refresh to try again.')} />
      </div>
      {error && <p role="alert" className="mt-3 text-sm text-red-700">{error}</p>}
      <button type="button" disabled={!stripe || !elements || busy} onClick={confirm}
        className="mt-4 w-full rounded-xl bg-stone-900 px-4 py-3 font-medium text-white disabled:opacity-60">
        {busy ? 'Confirming…' : 'Confirm test payment'}
      </button>
    </section>
  )
}
