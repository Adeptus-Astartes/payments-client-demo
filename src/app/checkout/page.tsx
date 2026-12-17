import Link from 'next/link'
import { requireUser } from '../../lib/session'
import Payment from './payment'

export default async function Checkout() {
  const user = await requireUser('checkout')
  return (
    <div className="w-full max-w-sm">
      <Link href="/account" className="mb-3 block truncate text-sm text-stone-600 underline">
        {user.email}
      </Link>
      <Payment />
    </div>
  )
}
