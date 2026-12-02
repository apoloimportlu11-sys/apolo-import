import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { EmptyState } from '../../components/feedback/Status.tsx'
import { Button } from '../../components/ui/Button.tsx'
import { usePortfolio } from '../../hooks/usePortfolio.tsx'

const outcomes = [
  { id: 'realizada', label: 'Realizada' },
  { id: 'interes', label: 'Con interés' },
  { id: 'pedido', label: 'Generó pedido' },
  { id: 'no_encontrado', label: 'No encontrado' },
  { id: 'programada', label: 'Programada' },
  { id: 'cancelada', label: 'Cancelada' },
]

export function VisitFormPage() {
  const [params] = useSearchParams()
  const { findCustomer } = usePortfolio()
  const customer = findCustomer(params.get('cliente') ?? undefined)
  const [outcome, setOutcome] = useState('realizada')
  const [note, setNote] = useState('')
  const [saved, setSaved] = useState(false)

  if (!customer) {
    return (
      <EmptyState
        title="Falta el cliente"
        body="Elige un cliente de tu cartera para anotar la visita."
        action={
          <Link className="inline-flex min-h-11 items-center text-sm font-medium" to="/clientes">
            Ir a clientes
          </Link>
        }
      />
    )
  }

  function onSubmit(event: FormEvent) {
    event.preventDefault()
    setSaved(true)
  }

  return (
    <form className="flex flex-col gap-4" onSubmit={onSubmit}>
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Registrar visita</h1>
        <p className="mt-1 text-sm text-muted">{customer.tradeName}</p>
      </div>
      <label className="flex flex-col gap-1 text-sm">
        Resultado
        <select
          className="min-h-11 border border-line bg-bg px-3 text-base text-ink"
          value={outcome}
          onChange={(event) => {
            setOutcome(event.target.value)
            setSaved(false)
          }}
        >
          {outcomes.map((item) => (
            <option key={item.id} value={item.id}>
              {item.label}
            </option>
          ))}
        </select>
      </label>
      <label className="flex flex-col gap-1 text-sm">
        Nota
        <textarea
          className="min-h-28 border border-line bg-bg px-3 py-2 text-base text-ink"
          value={note}
          onChange={(event) => {
            setNote(event.target.value)
            setSaved(false)
          }}
          placeholder="Qué pasó en la visita"
        />
      </label>
      <Button type="submit">Guardar en esta pantalla</Button>
      {saved ? (
        <p className="border border-line bg-surface px-3 py-3 text-sm" role="status">
          Quedó anotado aquí: {outcomes.find((item) => item.id === outcome)?.label}. Todavía no se
          envía a Supabase (siguiente paso).
        </p>
      ) : null}
    </form>
  )
}
