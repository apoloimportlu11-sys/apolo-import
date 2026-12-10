import type { ReactNode } from 'react'

export function LoadingState({ label }: { label: string }) {
  return (
    <div className="ap-empty">
      <p className="ap-empty-title">{label}</p>
      <p className="ap-empty-text">Un momento…</p>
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
    <div className="ap-empty">
      <p className="ap-empty-title">{title}</p>
      <p className="ap-empty-text">{body}</p>
      {action}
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
    <div className="ap-empty">
      <p className="ap-empty-title" style={{ color: 'var(--ap-red)' }}>
        {title}
      </p>
      <p className="ap-empty-text">{body}</p>
      {action}
    </div>
  )
}
