import { useState } from 'react'
import { Link, Route, Routes } from 'react-router-dom'

const description = 'Studio session, 1 hour — invoice #1042'
const total = 49

const currency = new Intl.NumberFormat('en-US', {
  style: 'currency',
  currency: 'USD',
})

function Home() {
  return (
    <main className="flex min-h-svh items-center justify-center bg-stone-100 px-4">
      <Link
        to="/checkout"
        className="block w-full max-w-sm rounded-2xl bg-white p-6 text-left shadow-sm hover:shadow-md"
      >
        <p className="text-base leading-relaxed text-stone-800">{description}</p>
        <p className="mt-2 text-sm text-stone-500">{currency.format(total)}</p>
      </Link>
    </main>
  )
}

function Checkout() {
  const [paid, setPaid] = useState(false)

  return (
    <main className="flex min-h-svh items-center justify-center bg-stone-100 px-4">
      <section className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-sm">
        <p className="text-sm text-stone-500">Payment</p>
        <p className="mt-2 text-base leading-relaxed text-stone-800">
          {description}
        </p>
        <p className="mt-6 text-sm text-stone-500">Total</p>
        <p className="mt-1 text-4xl font-semibold tracking-tight text-stone-900">
          {currency.format(total)}
        </p>
        {paid ? (
          <p className="mt-6 rounded-xl bg-emerald-50 px-4 py-3 text-center text-sm font-medium text-emerald-800">
            Paid {currency.format(total)}
          </p>
        ) : (
          <button
            type="button"
            className="mt-6 w-full rounded-xl bg-stone-900 px-4 py-3 text-sm font-medium text-white hover:bg-stone-800"
            onClick={() => setPaid(true)}
          >
            Pay {currency.format(total)}
          </button>
        )}
      </section>
    </main>
  )
}

function App() {
  return (
    <Routes>
      <Route path="/" element={<Home />} />
      <Route path="/checkout" element={<Checkout />} />
    </Routes>
  )
}

export default App
