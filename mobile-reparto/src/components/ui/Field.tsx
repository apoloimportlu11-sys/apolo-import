import type { InputHTMLAttributes, SelectHTMLAttributes, TextareaHTMLAttributes } from 'react'

type FieldExtra = {
  label: string
  hint?: string
  error?: string
}

export function Field({
  label,
  hint,
  error,
  id,
  className = '',
  ...props
}: FieldExtra & InputHTMLAttributes<HTMLInputElement>) {
  const fieldId = id || props.name || undefined
  return (
    <div className="ap-field">
      <label className="ap-label" htmlFor={fieldId}>
        {label}
        {props.required ? <span aria-hidden="true"> *</span> : null}
      </label>
      <input
        {...props}
        id={fieldId}
        className={`ap-input ${className}`.trim()}
        aria-invalid={error ? true : undefined}
      />
      {hint && !error ? <p className="ap-field-hint">{hint}</p> : null}
      {error ? (
        <p className="ap-error is-visible" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}

export function SelectField({
  label,
  hint,
  error,
  id,
  className = '',
  children,
  ...props
}: FieldExtra & SelectHTMLAttributes<HTMLSelectElement>) {
  const fieldId = id || props.name || undefined
  return (
    <div className="ap-field">
      <label className="ap-label" htmlFor={fieldId}>
        {label}
        {props.required ? <span aria-hidden="true"> *</span> : null}
      </label>
      <select
        {...props}
        id={fieldId}
        className={`ap-select ${className}`.trim()}
        aria-invalid={error ? true : undefined}
      >
        {children}
      </select>
      {hint && !error ? <p className="ap-field-hint">{hint}</p> : null}
      {error ? (
        <p className="ap-error is-visible" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}

export function TextAreaField({
  label,
  hint,
  error,
  id,
  className = '',
  ...props
}: FieldExtra & TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const fieldId = id || props.name || undefined
  return (
    <div className="ap-field">
      <label className="ap-label" htmlFor={fieldId}>
        {label}
        {props.required ? <span aria-hidden="true"> *</span> : null}
      </label>
      <textarea
        {...props}
        id={fieldId}
        className={`ap-textarea ${className}`.trim()}
        aria-invalid={error ? true : undefined}
      />
      {hint && !error ? <p className="ap-field-hint">{hint}</p> : null}
      {error ? (
        <p className="ap-error is-visible" role="alert">
          {error}
        </p>
      ) : null}
    </div>
  )
}
