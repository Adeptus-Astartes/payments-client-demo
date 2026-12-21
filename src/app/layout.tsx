import type { ReactNode } from 'react'
import type { Metadata } from 'next'
import './globals.css'

export const metadata: Metadata = { title: 'Bramblehold · Village shop' }

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <main className="flex min-h-svh items-center justify-center bg-[#fff5e0] [&>section]:mx-4">
          {children}
        </main>
      </body>
    </html>
  )
}
