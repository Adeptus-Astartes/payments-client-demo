import Link from 'next/link'
import { requireUser } from '../../lib/session'
import SignOut from './sign-out'

export default async function Account() {
  const user = await requireUser('account')
  return (
    <section className="w-full max-w-sm rounded-2xl bg-white p-6 shadow-sm">
      <h1 className="text-2xl font-semibold">Your account</h1>
      <p className="mt-4 wrap-anywhere">{user.name}</p>
      <p className="wrap-anywhere text-sm text-stone-600">{user.email}</p>
      <Link href="/checkout" className="mt-6 block rounded-xl bg-stone-900 p-3 text-center font-medium text-white hover:bg-stone-800">
        Go to checkout
      </Link>
      <SignOut />
    </section>
  )
}
