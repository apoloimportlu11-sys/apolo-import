import type { ButtonHTMLAttributes } from 'react'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: 'primary' | 'quiet'
}

export function Button({ tone = 'primary', className = '', type = 'button', ...props }: ButtonProps) {
  const toneClass =
    tone === 'primary'
      ? 'bg-primary text-on-primary'
      : 'border border-line bg-transparent text-ink'
  return (
    <button
      type={type}
      className={`inline-flex min-h-11 items-center justify-center px-4 text-sm font-medium ${toneClass} ${className}`}
      {...props}
    />
  )
}
