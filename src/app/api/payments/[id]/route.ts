import { paymentRequest } from '../../../../lib/payments'

export async function GET(request: Request, context: RouteContext<'/api/payments/[id]'>) {
  const { id } = await context.params
  return paymentRequest(request, id)
}
