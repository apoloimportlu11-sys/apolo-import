import type { ButtonHTMLAttributes } from 'react'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: 'primary' | 'quiet'
}

export function Button({ tone = 'primary', className = '', type = 'button', ...props }: ButtonProps) {
  const toneClass =
    tone === 'primary'
      ? 'bg-primary text-on-primary active:bg-primary/90'
      : 'border border-line bg-transparent text-ink active:bg-surface'
  return (
    <button
      type={type}
      className={`inline-flex min-h-12 items-center justify-center rounded-lg px-4 text-sm font-semibold disabled:opacity-50 ${toneClass} ${className}`}
      {...props}
    />
  )
}
