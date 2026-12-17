import { paymentsIssuer } from '../../../lib/payments-jwt'

export function GET() {
  const issuer = paymentsIssuer()
  return Response.json({ issuer, jwks_uri: issuer + '/.well-known/jwks.json' })
}
