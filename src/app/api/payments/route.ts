import { paymentRequest } from '../../../lib/payments'

export async function POST(request: Request) {
  return paymentRequest(request)
}
