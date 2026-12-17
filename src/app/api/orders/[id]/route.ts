import { checkoutRequest } from '../../../../lib/payments'

export async function GET(request: Request, context: RouteContext<'/api/orders/[id]'>) {
  const { id } = await context.params
  return checkoutRequest(request, 'orders', id)
}
