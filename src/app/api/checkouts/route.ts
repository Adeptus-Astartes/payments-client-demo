import { checkoutRequest } from '../../../lib/payments'

export async function POST(request: Request) {
  return checkoutRequest(request, 'checkouts')
}
