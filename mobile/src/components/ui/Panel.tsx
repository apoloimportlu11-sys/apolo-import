import type { ReactNode } from 'react'
import { fixtureNotice } from '../../data/fixtures.ts'

export function FictionMark({ onDark = false }: { onDark?: boolean }) {
  const tone = onDark ? 'border-accent text-accent' : 'border-primary text-primary'
  const mark = onDark ? 'bg-accent' : 'bg-primary'
  return (
    <p className={`inline-flex items-center gap-2 border px-2 py-1 text-xs font-medium ${tone}`}>
      <span aria-hidden="true" className={`h-2 w-2 ${mark}`} />
      {fixtureNotice}
    </p>
  )
}

export function Panel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`border border-line bg-surface ${className}`}>{children}</section>
}
