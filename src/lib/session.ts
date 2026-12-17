import 'server-only'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { getAuth } from './auth'

export async function getSession() {
  const requestHeaders = await headers()
  return getAuth().api.getSession({ headers: requestHeaders })
}

export async function requireUser(page: 'account' | 'checkout') {
  const session = await getSession()
  if (!session) redirect(page === 'checkout' ? '/login?next=checkout' : '/login')
  return session.user
}
