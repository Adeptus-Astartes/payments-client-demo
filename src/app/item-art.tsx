import type { Product } from '../lib/catalog'

export default function ItemArt({ item }: { item: Product }) {
  return (
    <div aria-hidden className="aspect-square h-full bg-[url(/relics.webp)] bg-size-[400%_300%] mix-blend-multiply transition-transform duration-300 motion-safe:group-hover:scale-105"
      style={{
        // Leave the neighboring archer’s quiver outside the shield tile.
        clipPath: item.id === 'no-ads' ? 'inset(0 4% 0 0)' : undefined,
        backgroundPosition: (item.index % 4) * 100 / 3 + '% ' + Math.floor(item.index / 4) * 50 + '%',
      }} />
  )
}
