import Link from 'next/link'
import { description, total } from './invoice'

export default function Home() {
  return (
    <div className="w-full max-w-sm">
      <Link
        href="/checkout"
        className="block rounded-2xl bg-white p-6 text-left shadow-sm hover:shadow-md"
      >
        <p className="text-base leading-relaxed text-stone-800">{description}</p>
        <p className="mt-2 text-sm text-stone-500">{total}</p>
      </Link>
      <Link href="/account" className="mt-4 block text-center text-sm text-stone-600 underline">
        My account
      </Link>
    </div>
  )
}
