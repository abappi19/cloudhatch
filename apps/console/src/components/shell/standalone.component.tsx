import type { ReactNode } from 'react'
import { Brand } from './brand.component'

/** The frame of the pages outside the console: setup and sign-in. */
export function Standalone({ title, wide, children }: { title: string; wide?: boolean; children: ReactNode }) {
  return (
    <div className="min-h-dvh">
      <header className="flex h-12 items-center bg-bar px-4">
        <Brand />
      </header>
      <main className={wide ? 'mx-auto max-w-4xl px-4 py-10' : 'mx-auto max-w-sm px-4 py-16'}>
        <h1 className="mb-6 text-2xl font-semibold">{title}</h1>
        {children}
      </main>
    </div>
  )
}
