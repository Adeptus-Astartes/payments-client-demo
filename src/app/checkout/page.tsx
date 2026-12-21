import Link from 'next/link'
import { notFound } from 'next/navigation'
import { requireUser } from '../../lib/session'
import { productFor } from '../../lib/catalog'
import OrderReview from './order-review'
import ItemArt from '../item-art'

export default async function Checkout({ searchParams }: { searchParams: Promise<{ item?: string | string[] }> }) {
  const { item } = await searchParams
  const product = productFor(item)
  if (item !== undefined && !product) notFound()
  const user = await requireUser('checkout', product)
  return (
    <div className="w-full max-w-sm py-8">
      <div className="mb-4 flex justify-between gap-5 text-sm text-stone-600">
        <Link href="/" className="shrink-0 underline">← Village shop</Link>
        <Link href="/account" className="truncate underline">{user.email}</Link>
      </div>
      {product ? (
        <>
          <div className="loot-art flex h-36 justify-center rounded-2xl p-3" style={{ backgroundColor: product.color }}>
            <ItemArt item={product} />
          </div>
          <p className="my-3 text-center text-sm italic text-amber-950">{product.lore}</p>
          <OrderReview key={user.id + product.id} buyerId={user.id} product={product} />
        </>
      ) : <Link href="/">Choose an item to start checkout</Link>}
    </div>
  )
}
