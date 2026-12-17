import 'server-only'
import { APIError, createAuthMiddleware } from 'better-auth/api'
import { betterAuth } from 'better-auth/minimal'
import { prismaAdapter } from 'better-auth/adapters/prisma'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { getDb } from './db'

function createAuth() {
  const baseURL = process.env.BETTER_AUTH_URL
  const secret = process.env.BETTER_AUTH_SECRET
  if (!baseURL || !secret || secret.length < 32) {
    throw new Error('Set BETTER_AUTH_URL and a random BETTER_AUTH_SECRET of at least 32 characters')
  }

  return betterAuth({
    baseURL,
    secret,
    database: prismaAdapter(getDb(), { provider: 'postgresql' }),
    emailAndPassword: { enabled: true, minPasswordLength: 12, maxPasswordLength: 128 },
    hooks: {
      before: createAuthMiddleware(async ctx => {
        if (ctx.path !== '/sign-up/email') return
        const name = ctx.body?.name
        if (typeof name !== 'string' || !name.trim() || name.length > 100) {
          throw new APIError('BAD_REQUEST', { message: 'Enter a name of up to 100 characters.' })
        }
      }),
    },
    session: { expiresIn: 60 * 60 * 24 * 7, disableSessionRefresh: true },
    advanced: {
      database: { generateId: 'uuid' },
      // There is no trusted proxy in the demo. Never trust a client-supplied IP.
      ipAddress: { ipAddressHeaders: [] },
    },
    rateLimit: {
      enabled: true,
      customRules: {
        '/sign-in/email': { window: 60, max: 10 },
        '/sign-up/email': { window: 60, max: 5 },
      },
    },
  })
}

let auth: ReturnType<typeof createAuth> | undefined

export function getAuth() {
  return auth ??= createAuth()
}

export async function getSession() {
  const requestHeaders = await headers()
  return getAuth().api.getSession({ headers: requestHeaders })
}

export async function requireUser(page: 'account' | 'checkout') {
  const session = await getSession()
  if (!session) redirect(page === 'checkout' ? '/login?next=checkout' : '/login')
  return session.user
}
