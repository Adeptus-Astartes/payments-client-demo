export function formatPrice(totalMinor: number, currency: string) {
  const format = new Intl.NumberFormat('en-US', { style: 'currency', currency })
  const decimals = format.resolvedOptions().maximumFractionDigits ?? 2
  return format.format(totalMinor / 10 ** decimals)
}
