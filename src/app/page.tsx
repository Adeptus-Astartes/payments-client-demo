import Link from 'next/link'
import { getSession } from '../lib/session'
import Shop from './shop'

export default async function Home() {
  const session = await getSession()
  return (
    <div className="min-h-svh w-full text-[#422613]">
      <header className="border-b-4 border-[#382010] bg-linear-to-b from-[#824326] to-[#542b1b] shadow-md">
        <div className="mx-auto flex max-w-6xl items-center justify-between px-4 py-3 sm:px-7">
          <div className="clan-title flex items-center gap-2 text-xl text-amber-200 sm:text-2xl">
            <span className="h-11 w-10 bg-[url(/icon.svg)] bg-contain bg-center bg-no-repeat" aria-hidden />
            Bramblehold
          </div>
          <Link href={session ? '/account' : '/login'} className="rounded-xl border-2 border-amber-900 bg-amber-100 px-3 py-2 text-sm font-black shadow-sm hover:bg-white sm:px-5">
            {session ? 'My account' : 'Sign in'}
          </Link>
        </div>
      </header>
      <Shop />
    </div>
  )
}
