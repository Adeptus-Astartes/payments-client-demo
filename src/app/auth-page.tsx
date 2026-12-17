import { redirect } from 'next/navigation'
import { getSession } from '../lib/session'
import AuthForm from './auth-form'

export type AuthPageProps = { searchParams: Promise<{ next?: string | string[] }> }

export default async function AuthPage({ register, searchParams }: AuthPageProps & { register: boolean }) {
  const checkout = (await searchParams).next === 'checkout'
  if (await getSession()) redirect(checkout ? '/checkout' : '/account')
  return <AuthForm register={register} checkout={checkout} />
}
