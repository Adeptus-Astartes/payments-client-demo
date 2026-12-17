import AuthPage, { type AuthPageProps } from '../auth-page'

export default function Page(props: AuthPageProps) {
  return <AuthPage {...props} register={false} />
}
