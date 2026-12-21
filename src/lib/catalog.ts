// Display prices in USD cents. The payments API prices each checkout independently.
export const products = [
  { id: 'coins-500', name: 'Raider’s Purse', detail: '500 Gold', lore: 'A scout’s share of the spoils from Oak Pass.', category: 'Currency', cents: 199, color: '#ffe3a2' },
  { id: 'void-skin', badge: 'Hot', name: 'Bearclaw Chief', detail: 'Hero skin', lore: 'The chief wears the pelt of the last bear to raid the mead hall.', category: 'Skins', cents: 799, color: '#b8dcff' },
  { id: 'pulse-pack', name: 'Cinder Axe', detail: 'Weapon pack', lore: 'The smiths of Ash Peak forge these blades between eruptions.', category: 'Weapons', cents: 599, color: '#ffc097' },
  { id: 'xp-boost', badge: 'Hot', name: 'Valor Elixir', detail: '2× XP · 1 hour', lore: 'A sip before training, and every lesson sticks twice as fast.', category: 'Boosters', cents: 149, color: '#e2c6ff' },
  { id: 'coins-1500', name: 'Miner’s Haul', detail: '1,500 Gold', lore: 'Fresh from the seams beneath the village well.', category: 'Currency', cents: 499, color: '#ffde93' },
  { id: 'coin-boost', name: 'Midas Brew', detail: '2× Gold · 1 hour', lore: 'The guild keeps its best recipe under lock and key.', category: 'Boosters', cents: 149, color: '#ffe5ac' },
  { id: 'no-ads', name: 'Oak Guard', detail: 'Remove ads', lore: 'The gatekeepers turn away every traveling advertiser.', category: 'Upgrades', cents: 399, color: '#ffd1b2' },
  { id: 'nova-skin', badge: 'New', name: 'Briar Scout', detail: 'Hero skin', lore: 'She can loose three arrows before a twig hits the ground.', category: 'Skins', cents: 799, color: '#c1ebca' },
  { id: 'gems-100', name: 'Grove Crystals', detail: '100 Gems', lore: 'These gems grow between the roots of the oldest oak.', category: 'Currency', cents: 299, color: '#bcebc8' },
  { id: 'twin-blades', badge: 'New', name: 'Frostfangs', detail: 'Weapon pack', lore: 'Twin swords quenched in the icy falls of Oak Pass.', category: 'Weapons', cents: 699, color: '#bcdfff' },
  { id: 'coins-4000', badge: 'Best value', name: 'Royal Hoard', detail: '4,000 Gold', lore: 'The village dug up a crown while planting turnips. The gold was underneath.', category: 'Currency', cents: 999, color: '#ffda90' },
  { id: 'speed-boost', name: 'Swiftwing Tonic', detail: '2× Speed · 30 min', lore: 'Brewed with a feather shed by the fastest hawk in the valley.', category: 'Boosters', cents: 99, color: '#bef0ff' },
].map((item, index) => ({
  ...item, index, repeatable: item.category === 'Currency' || item.category === 'Boosters',
}))

export type Product = typeof products[number]

export function productFor(id: unknown) {
  return products.find(item => item.id === id)
}

export function checkoutUrl(item?: Product) {
  return item ? '/checkout?item=' + item.id : '/checkout'
}

export function authQuery(item?: Product) {
  return '?next=checkout' + (item ? '&item=' + item.id : '')
}

export function resumeLogin() {
  const item = productFor(new URLSearchParams(window.location.search).get('item'))
  window.location.replace('/login' + authQuery(item))
}
