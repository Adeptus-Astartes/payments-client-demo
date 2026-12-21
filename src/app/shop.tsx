'use client'

import Link from 'next/link'
import { useState } from 'react'
import LimitedOffer from './limited-offer'
import { products, checkoutUrl } from '../lib/catalog'
import { formatPrice } from './checkout/price'
import ItemArt from './item-art'

const filters = ['All items', ...new Set(products.map(item => item.category))]

const badgeColors: Record<string, string> = {
  Hot: 'bg-rose-600',
  New: 'bg-violet-700',
  'Best value': 'bg-teal-700',
}

export default function Shop() {
  const [filter, setFilter] = useState(filters[0])
  const items = products.filter(item => filter === filters[0] || filter === item.category)
  return (
    <section className="mx-auto max-w-6xl px-4 pt-6 pb-16 sm:px-7">
      <h1 className="mb-4 text-3xl font-black tracking-tight sm:text-4xl">Village shop</h1>
      <LimitedOffer />
      <div className="my-6 flex flex-wrap items-center gap-2">
        {filters.map(label => (
          <button key={label} aria-pressed={label === filter} onClick={() => setFilter(label)}
            className="cursor-pointer rounded-full border border-[#d7b78b] bg-[#fffdf5] px-4 py-2 text-sm font-bold hover:border-amber-900 aria-pressed:border-[#58311c] aria-pressed:bg-[#683920] aria-pressed:text-white">
            {label}
          </button>
        ))}
        <span aria-live="polite" className="ml-auto text-sm text-[#795438]">{items.length} {items.length === 1 ? 'item' : 'items'}</span>
      </div>
      <div className="grid grid-cols-2 gap-3 sm:gap-5 md:grid-cols-3 lg:grid-cols-4">
        {items.map(item => (
          <article key={item.id} className="group flex flex-col overflow-hidden rounded-2xl border-2 border-[#c79a5f] bg-[#fffcf2] shadow-[0_3px_0_#be9059]">
            <div className="loot-art relative flex aspect-[1.55] border-b border-[#e6c598] justify-center py-[6%]" style={{ backgroundColor: item.color }}>
              <ItemArt item={item} />
              {item.badge && (
                <span className={`absolute bottom-0 left-0 rounded-tr-xl px-2.5 py-1 text-[11px] font-bold text-white sm:px-3 sm:text-xs ${badgeColors[item.badge]}`}>
                  {item.badge}
                </span>
              )}
            </div>
            <div className="flex grow flex-col p-3 sm:p-5">
              <h2 className="text-base leading-tight font-black tracking-tight sm:text-xl">{item.name}</h2>
              <p className="mt-1 mb-4 text-xs text-[#795438] sm:text-sm">
                {item.detail}{!item.repeatable && ' · One-time'}
              </p>
              <div className="mt-auto flex flex-wrap items-center justify-between gap-2">
                <span className="font-bold sm:text-lg">{formatPrice(item.cents, 'USD')}</span>
                <Link prefetch={false} href={checkoutUrl(item)} aria-label={'Buy ' + item.name}
                  className="loot-button px-4 py-2 text-sm sm:px-6">Buy</Link>
              </div>
            </div>
          </article>
        ))}
      </div>
    </section>
  )
}
