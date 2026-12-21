import { redirect } from 'next/navigation'
import { getSession } from '../lib/session'
import { checkoutUrl, productFor } from '../lib/catalog'
import AuthForm from './auth-form'

export type AuthPageProps = { searchParams: Promise<{ next?: string | string[], item?: string | string[] }> }

export default async function AuthPage({ register, searchParams }: AuthPageProps & { register: boolean }) {
  const { next, item } = await searchParams
  const checkout = next === 'checkout'
  const product = checkout ? productFor(item) : undefined
  if (await getSession()) redirect(checkout ? checkoutUrl(product) : '/account')
  return <AuthForm register={register} checkout={checkout} product={product} />
}
