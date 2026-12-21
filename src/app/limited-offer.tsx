'use client'

import Link from 'next/link'
import { useEffect, useState } from 'react'
import { checkoutUrl, productFor } from '../lib/catalog'
import { formatPrice } from './checkout/price'

function DemoCountdown() {
  const [time, setTime] = useState('--:--:--')
  useEffect(() => {
    // The demo clock resets at UTC midnight. It never changes the server quote.
    function tick() {
      const remaining = 86_400 - Math.floor(Date.now() / 1000) % 86_400
      setTime([Math.floor(remaining / 3600), Math.floor(remaining / 60) % 60, remaining % 60]
        .map(value => String(value).padStart(2, '0')).join(':'))
    }
    tick()
    const timer = setInterval(tick, 1000)
    return () => clearInterval(timer)
  }, [])
  return <span role="timer" className="text-xs font-semibold tabular-nums text-white">Demo timer · {time}</span>
}

export default function LimitedOffer() {
  const vault = productFor('coins-4000')
  const pack = productFor('coins-500')
  if (!vault || !pack) return null
  const savings = pack.cents * 8 - vault.cents
  return (
    <aside aria-label="Limited-time demo offer" className="hoard flex flex-col items-start justify-center rounded-2xl border-[3px] border-[#673818] p-4 text-white shadow-[0_4px_0_#af7641] sm:aspect-[3.5] sm:px-10">
      <div className="flex flex-wrap items-center gap-2 rounded-lg bg-[#2b170fcc] pr-2">
        <span className="rounded-lg bg-red-700 px-2 py-1 text-xs font-black uppercase">Limited deal</span>
        <DemoCountdown />
      </div>
      <h2 className="clan-title mt-3 text-3xl sm:text-5xl">{vault.name}</h2>
      <p className="text-xl font-black text-amber-300 sm:text-3xl">{vault.detail}</p>
      <p className="mt-1 max-w-[55%] text-xs font-semibold sm:text-base">Save {formatPrice(savings, 'USD')} vs. eight Raider’s Purses</p>
      <Link href={checkoutUrl(vault)} prefetch={false} aria-label={'Buy ' + vault.name + ' featured deal'}
        className="loot-button mt-4 px-5 py-2 text-sm sm:text-base">
        Buy for {formatPrice(vault.cents, 'USD')}
      </Link>
    </aside>
  )
}
