import { getAuth } from '../../../../lib/auth'

const paths = new Set(['/api/auth/sign-up/email', '/api/auth/sign-in/email', '/api/auth/sign-out'])

export async function POST(request: Request) {
  if (!paths.has(new URL(request.url).pathname)) return new Response(null, { status: 404 })
  if (request.headers.get('origin') !== process.env.BETTER_AUTH_URL) {
    return new Response(null, { status: 403 })
  }

  const response = await getAuth().handler(request)
  if (!response.ok) return response

  // Keep the session token in the HttpOnly cookie and out of the response body.
  const headers = new Headers({ 'Cache-Control': 'no-store' })
  for (const cookie of response.headers.getSetCookie()) headers.append('Set-Cookie', cookie)
  return new Response(null, { status: 204, headers })
}
