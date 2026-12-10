import type { ButtonHTMLAttributes } from 'react'

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  tone?: 'primary' | 'secondary' | 'ghost' | 'danger'
  block?: boolean
  size?: 'sm' | 'md'
}

export function Button({
  tone = 'primary',
  block = false,
  size = 'md',
  className = '',
  type = 'button',
  ...props
}: ButtonProps) {
  const toneClass =
    tone === 'primary'
      ? 'ap-btn-primary'
      : tone === 'secondary'
        ? 'ap-btn-secondary'
        : tone === 'danger'
          ? 'ap-btn-danger'
          : 'ap-btn-ghost'
  const sizeClass = size === 'sm' ? 'ap-btn-sm' : ''
  const blockClass = block ? 'ap-btn-block' : ''
  return (
    <button
      type={type}
      className={`ap-btn ${toneClass} ${sizeClass} ${blockClass} ${className}`.trim()}
      {...props}
    />
  )
}
