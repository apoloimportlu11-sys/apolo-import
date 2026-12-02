import type { ReactNode } from 'react'

export function LoadingState({ label = 'Preparando la jornada de demostración' }: { label?: string }) {
  return (
    <div className="flex flex-col gap-4 py-10" role="status" aria-live="polite">
      <span className="h-1 w-16 bg-primary" />
      <p className="text-base font-medium">{label}</p>
      <div className="h-24 border border-line bg-surface" />
      <div className="h-16 border border-line bg-surface" />
    </div>
  )
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string
  body: string
  action?: ReactNode
}) {
  return (
    <div className="border border-dashed border-line bg-surface px-4 py-8">
      <h2 className="text-lg font-semibold tracking-tight">{title}</h2>
      <p className="mt-2 max-w-[36ch] text-sm text-muted">{body}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  )
}

export function ErrorState({
  title,
  body,
  action,
}: {
  title: string
  body: string
  action?: ReactNode
}) {
  return (
    <div className="border border-primary bg-surface px-4 py-8" role="alert">
      <h2 className="text-lg font-semibold tracking-tight text-primary">{title}</h2>
      <p className="mt-2 max-w-[36ch] text-sm text-ink">{body}</p>
      {action ? <div className="mt-4">{action}</div> : null}
    </div>
  )
}
