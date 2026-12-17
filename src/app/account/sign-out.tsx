'use client'

import { useState } from 'react'

export default function SignOut() {
  const [state, setState] = useState<'idle' | 'pending' | 'error'>('idle')

  async function signOut() {
    setState('pending')
    try {
      const result = await fetch('/api/auth/sign-out', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      })
      if (result.ok) {
        window.location.replace('/login')
        return
      }
    } catch {
      // Keep the account visible until the server confirms logout.
    }
    setState('error')
  }

  return (
    <>
      <button onClick={signOut} disabled={state === 'pending'} className="mt-4 w-full text-sm underline">
        {state === 'pending' ? 'Signing out…' : 'Sign out'}
      </button>
      {state === 'error' && <p role="alert">Could not sign out. Try again.</p>}
    </>
  )
}
