import { checkoutRequest } from '../../../../../lib/payments'

export async function GET(request: Request, context: RouteContext<'/api/payments/[id]/checkout'>) {
  const { id } = await context.params
  return checkoutRequest(request, 'payments', id, 'checkout')
}
