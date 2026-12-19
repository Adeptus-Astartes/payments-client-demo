const shared = {
  PENDING: 'PENDING',
  PAID: 'PAID',
  CANCELED: 'CANCELED',
  REVIEW: 'REVIEW',
} as const

export const PaymentStatus = { ...shared, CREATING: 'CREATING' } as const
export type PaymentStatus = (typeof PaymentStatus)[keyof typeof PaymentStatus]

export const OrderStatus = { ...shared, PAYABLE: 'PAYABLE', EXPIRED: 'EXPIRED' } as const

export const CheckoutState = {
  ...OrderStatus,
  ...PaymentStatus,
  SUBMITTING: 'SUBMITTING',
  PAUSED: 'PAUSED',
  UNAUTHENTICATED: 'UNAUTHENTICATED',
} as const
export type CheckoutState = (typeof CheckoutState)[keyof typeof CheckoutState]
