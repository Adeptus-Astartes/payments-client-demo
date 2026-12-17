import Link from 'next/link'
import { description, total } from './invoice'

export default function Home() {
  return (
    <Link
      href="/checkout"
      className="block w-full max-w-sm rounded-2xl bg-white p-6 text-left shadow-sm hover:shadow-md"
    >
      <p className="text-base leading-relaxed text-stone-800">{description}</p>
      <p className="mt-2 text-sm text-stone-500">{total}</p>
    </Link>
  )
}
