'use client'

import Link from 'next/link'
import { useState, type FormEvent } from 'react'

import { authQuery, checkoutUrl, type Product } from '../lib/catalog'
import ItemArt from './item-art'

type Props = { register: boolean; checkout: boolean; product?: Product }

export default function AuthForm({ register, checkout, product }: Props) {
  const [error, setError] = useState('')
  const [pending, setPending] = useState(false)
  const title = register ? 'Create account' : 'Sign in'
  const alternate = (register ? '/login' : '/register') + (checkout ? authQuery(product) : '')

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (pending) return
    const data = new FormData(event.currentTarget)
    const name = String(data.get('name') ?? '').trim()
    if (register && !name) {
      setError('Enter your name.')
      return
    }
    setPending(true)
    setError('')
    try {
      const result = await fetch(register ? '/api/auth/sign-up/email' : '/api/auth/sign-in/email', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: register ? name : undefined,
          email: String(data.get('email')).trim(),
          password: data.get('password'),
        }),
      })
      if (result.ok) {
        window.location.replace(checkout ? checkoutUrl(product) : '/account')
        return
      }
      if (result.status === 429) setError('Too many attempts. Wait a minute and try again.')
      else if (result.status >= 500) setError('The service is unavailable. Try again later.')
      else if (register) setError('Could not create an account. Check your details or sign in.')
      else setError('Incorrect email or password.')
    } catch {
      setError('Could not connect. Check your connection and try again.')
    }
    setPending(false)
  }

  return (
    <section className="w-full max-w-sm rounded-2xl bg-white p-6 text-stone-900 shadow-sm">
      <Link href="/" className="mb-4 block text-sm text-amber-900">← Village shop</Link>
      {product && <div className="mb-5 flex items-center gap-3 rounded-xl p-3" style={{ backgroundColor: product.color }}>
        <div className="h-14"><ItemArt item={product} /></div>
        <div><strong>{product.name}</strong><p className="text-sm">{product.detail}</p></div>
      </div>}
      <h1 className="text-2xl font-semibold">{title}</h1>
      {checkout && <p className="mt-1 text-sm text-stone-600">Continue to checkout with your account</p>}
      <form method="post" onSubmit={submit} className="mt-6 space-y-4 text-sm">
        {register && (
          <label className="block">
            Name
            <input name="name" autoComplete="name" required maxLength={100} className="auth-input" />
          </label>
        )}
        <label className="block">
          Email
          <input type="email" name="email" autoComplete="email" required className="auth-input" />
        </label>
        <label className="block">
          Password
          <input type="password" name="password" required minLength={register ? 12 : undefined}
            maxLength={128} autoComplete={register ? 'new-password' : 'current-password'} className="auth-input" />
          {register && <span className="mt-1 block text-stone-500">Use 12 to 128 characters.</span>}
        </label>
        {error && <p role="alert" className="text-red-700">{error}</p>}
        <button disabled={pending} className="w-full rounded-xl bg-stone-900 p-3 text-base font-medium text-white hover:bg-stone-800 disabled:opacity-60">
          {pending ? 'Please wait…' : title}
        </button>
      </form>
      <p className="mt-5 text-center text-sm text-stone-600">
        {register ? 'Already registered?' : 'New here?'}{' '}
        <Link href={alternate} className="font-medium text-stone-900 underline">
          {register ? 'Sign in' : 'Create account'}
        </Link>
      </p>
    </section>
  )
}
