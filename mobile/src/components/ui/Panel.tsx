import type { ReactNode } from 'react'
import { fixtureNotice } from '../../data/fixtures.ts'

export function FictionMark({ onDark = false }: { onDark?: boolean }) {
  const tone = onDark ? 'border-accent/80 text-accent' : 'border-primary text-primary'
  return (
    <p className={`inline-flex items-center rounded-full border px-2.5 py-1 text-[11px] font-medium tracking-wide ${tone}`}>
      {fixtureNotice}
    </p>
  )
}

export function Panel({ children, className = '' }: { children: ReactNode; className?: string }) {
  return <section className={`overflow-hidden rounded-xl bg-surface ${className}`}>{children}</section>
}

export function Mark({ children }: { children: ReactNode }) {
  return (
    <span className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-graphite text-xs font-semibold tracking-wide text-white">
      {children}
    </span>
  )
}
