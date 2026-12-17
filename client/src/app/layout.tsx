import type { ReactNode } from 'react'
import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = { title: 'Payments demo' }

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <main className="flex min-h-svh items-center justify-center bg-stone-100 px-4">
          {children}
        </main>
      </body>
    </html>
  )
}
