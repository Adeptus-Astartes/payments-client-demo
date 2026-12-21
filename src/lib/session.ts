import 'server-only'
import { authQuery, type Product } from './catalog'
import { headers } from 'next/headers'
import { redirect } from 'next/navigation'
import { getAuth } from './auth'

export async function getSession() {
  const requestHeaders = await headers()
  return getAuth().api.getSession({ headers: requestHeaders })
}

export async function requireUser(page: 'account' | 'checkout', product?: Product) {
  const session = await getSession()
  if (!session) redirect(page === 'checkout' ? '/login' + authQuery(product) : '/login')
  return session.user
}
