import 'server-only'
import { createPrivateKey, createPublicKey } from 'node:crypto'
import { calculateJwkThumbprint, SignJWT } from 'jose'
import { getAuth } from './auth'

export function paymentsIssuer() {
  const issuer = process.env.BETTER_AUTH_URL
  if (!issuer || new URL(issuer).origin !== issuer) {
    throw new Error('BETTER_AUTH_URL must be an origin without a trailing slash')
  }
  return issuer
}

async function loadKey() {
  const encoded = process.env.PAYMENTS_JWT_PRIVATE_KEY
  if (!encoded) throw new Error('PAYMENTS_JWT_PRIVATE_KEY is required')

  const privateKey = createPrivateKey({
    key: Buffer.from(encoded, 'base64'),
    type: 'pkcs8',
    format: 'der',
  })
  if (privateKey.asymmetricKeyType !== 'rsa' || (privateKey.asymmetricKeyDetails?.modulusLength ?? 0) < 2048) {
    throw new Error('The payments signing key must be RSA with at least 2048 bits')
  }
  const jwk = createPublicKey(privateKey).export({ format: 'jwk' })
  const kid = await calculateJwkThumbprint(jwk)
  return { privateKey, publicKey: { ...jwk, kid, alg: 'RS256', use: 'sig' } }
}

let key: ReturnType<typeof loadKey> | undefined

function signingKey() {
  return key ??= loadKey()
}

export async function paymentsJwks() {
  return { keys: [(await signingKey()).publicKey] }
}

// Called only by server-side payment requests. Never accept a buyer ID from the browser.
export async function issuePaymentsToken(headers: Headers, clientIp?: string): Promise<string | null> {
  const session = await getAuth().api.getSession({ headers })
  if (!session) return null

  const now = Math.floor(Date.now() / 1000)
  const expires = Math.min(now + 300, Math.floor(session.session.expiresAt.getTime() / 1000))
  if (expires <= now) return null

  const audience = process.env.PAYMENTS_JWT_AUDIENCE
  if (!audience) throw new Error('PAYMENTS_JWT_AUDIENCE is required')
  const { privateKey, publicKey } = await signingKey()
  return new SignJWT(clientIp ? { client_ip: clientIp } : {})
    .setProtectedHeader({ alg: publicKey.alg, kid: publicKey.kid, typ: 'JWT' })
    .setIssuer(paymentsIssuer())
    .setAudience(audience)
    .setSubject(session.user.id)
    .setIssuedAt(now)
    .setExpirationTime(expires)
    .sign(privateKey)
}
