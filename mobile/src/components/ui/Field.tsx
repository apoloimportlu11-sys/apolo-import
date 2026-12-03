import type { InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react'

const control =
  'w-full rounded-lg border border-line bg-bg px-3 text-base text-ink placeholder:text-muted focus-visible:border-primary'

export function Field({
  label,
  ...props
}: { label: string } & InputHTMLAttributes<HTMLInputElement>) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-medium">
      {label}
      <input {...props} className={`${control} min-h-12 ${props.className ?? ''}`} />
    </label>
  )
}

export function SelectField({
  label,
  children,
  ...props
}: { label: string } & SelectHTMLAttributes<HTMLSelectElement>) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-medium">
      {label}
      <select {...props} className={`${control} min-h-12 ${props.className ?? ''}`}>
        {children}
      </select>
    </label>
  )
}

export function TextAreaField({
  label,
  ...props
}: { label: string } & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  return (
    <label className="flex flex-col gap-1.5 text-sm font-medium">
      {label}
      <textarea {...props} className={`${control} min-h-28 py-2.5 ${props.className ?? ''}`} />
    </label>
  )
}
