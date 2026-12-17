import Link from 'next/link'

export default function Home() {
  return (
    <div className="w-full max-w-sm">
      <Link
        href="/checkout"
        className="block rounded-2xl bg-white p-6 text-left shadow-sm hover:shadow-md"
      >
        <p className="text-base leading-relaxed text-stone-800">Studio session, 1 hour</p>
        <p className="mt-2 text-sm text-stone-500">Review price and order →</p>
      </Link>
      <Link href="/account" className="mt-4 block text-center text-sm text-stone-600 underline">
        My account
      </Link>
    </div>
  )
}
