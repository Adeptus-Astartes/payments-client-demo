'use client'

import { useState } from 'react'
import { description, total } from '../invoice'

export default function Checkout() {
  const [paid, setPaid] = useState(false)

  return (
    <section className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-sm">
      <p className="text-sm text-stone-500">Payment</p>
      <p className="mt-2 text-base leading-relaxed text-stone-800">
        {description}
      </p>
      <p className="mt-6 text-sm text-stone-500">Total</p>
      <p className="mt-1 text-4xl font-semibold tracking-tight text-stone-900">
        {total}
      </p>
      {paid ? (
        <p className="mt-6 rounded-xl bg-emerald-50 px-4 py-3 text-center text-sm font-medium text-emerald-800">
          Paid {total}
        </p>
      ) : (
        <button
          type="button"
          className="mt-6 w-full rounded-xl bg-stone-900 px-4 py-3 text-sm font-medium text-white hover:bg-stone-800"
          onClick={() => setPaid(true)}
        >
          Pay {total}
        </button>
      )}
    </section>
  )
}
