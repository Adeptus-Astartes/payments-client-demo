import { paymentsJwks } from '../../../lib/payments-jwt'

export async function GET() {
  return Response.json(await paymentsJwks())
}
