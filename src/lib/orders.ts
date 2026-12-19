import { z } from 'zod'

const price = z.object({
  description: z.string().min(1),
  totalMinor: z.int().positive(),
  currency: z.string().regex(/^[A-Z]{3}$/),
  expiresAt: z.iso.datetime({ offset: true }),
})

export const quote = price.extend({
  checkoutId: z.guid(),
  expired: z.boolean(),
  orderId: z.guid().nullable(),
})

export const createdOrder = z.object({ orderId: z.guid() })

export const order = price.extend({
  paymentId: z.guid().nullable(),
  orderId: z.guid(),
  status: z.enum(['PAYABLE', 'PENDING', 'PAID', 'CANCELED', 'EXPIRED', 'REVIEW']),
})

export type Quote = z.infer<typeof quote>
export type Order = z.infer<typeof order>
