import { useState, type FormEvent } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import { EmptyState } from '../../components/feedback/Status.tsx'
import { Icon } from '../../components/ui/Icon.tsx'
import { useAuth } from '../../hooks/useAuth.tsx'
import { usePortfolio } from '../../hooks/usePortfolio.tsx'
import { recordVisit, visitOutcomeCode } from '../../services/establishment.ts'
import { getSupabase } from '../../services/supabase.ts'

const outcomes = [
  'Realizada',
  'Con interés',
  'Pedido generado',
  'No encontrado',
  'Programada',
  'Cancelada',
]

const types = ['Rutina', 'Seguimiento', 'Cobranza']

export function VisitFormPage() {
  const [params] = useSearchParams()
  const { profile } = useAuth()
  const { findCustomer, customers } = usePortfolio()
  const preselected = findCustomer(params.get('cliente') ?? undefined)
  const [customerId, setCustomerId] = useState(preselected?.id ?? '')
  const [visitType, setVisitType] = useState('Rutina')
  const [outcome, setOutcome] = useState('Realizada')
  const [note, setNote] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  const customer = findCustomer(customerId)

  if (customers.length === 0) {
    return (
      <section className="ap-screen">
        <EmptyState
          title="Falta el cliente"
          body="Elige un cliente de tu cartera para anotar la visita."
          action={
            <Link className="ap-btn ap-btn-secondary" to="/clientes">
              Ir a clientes
            </Link>
          }
        />
      </section>
    )
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    const supabase = getSupabase()
    if (!customerId || !supabase || !profile) return
    const chosen = findCustomer(customerId)
    const code = visitOutcomeCode(outcome)
    const closes = code === 'realizada' || code === 'interes' || code === 'pedido'
    if (closes && !chosen?.photoUrl) {
      setError('Primero guarda la foto del establecimiento en su ficha.')
      return
    }
    setSaving(true)
    setError(null)
    try {
      await recordVisit(supabase, {
        sellerId: profile.id,
        customerId,
        outcome: code,
        notes: [visitType, note].filter(Boolean).join(' · '),
        markVisited: closes,
      })
      setSaved(true)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar la visita.')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="ap-screen">
      <header className="ap-head">
        <div className="ap-head-row">
          <div className="ap-head-left">
            <Link className="ap-iconbtn" to={customer ? `/clientes/${customer.id}` : '/visitas'} aria-label="Volver">
              <Icon name="chevronLeft" className="od-icon i-20" />
            </Link>
            <div>
              <p className="ap-eyebrow">Queda en la cartera</p>
              <h1 className="ap-title ap-title-sm">Registrar visita</h1>
            </div>
          </div>
        </div>
      </header>

      <form onSubmit={onSubmit}>
        <div className="ap-field">
          <label className="ap-label" htmlFor="visit-client">
            Cliente <span>*</span>
          </label>
          <select
            id="visit-client"
            className="ap-select"
            value={customerId}
            onChange={(event) => {
              setCustomerId(event.target.value)
              setSaved(false)
            }}
            required
          >
            <option value="">Selecciona un cliente</option>
            {customers.map((item) => (
              <option key={item.id} value={item.id}>
                {item.tradeName}
              </option>
            ))}
          </select>
        </div>

        <fieldset className="ap-field" style={{ border: 0, padding: 0 }}>
          <legend className="ap-label" style={{ marginBottom: 6 }}>
            Tipo de visita
          </legend>
          <div className="ap-seg">
            {types.map((type) => (
              <label key={type}>
                <input
                  type="radio"
                  name="visit-type"
                  value={type}
                  checked={visitType === type}
                  onChange={() => setVisitType(type)}
                />
                <span>{type}</span>
              </label>
            ))}
          </div>
        </fieldset>

        <div className="ap-field">
          <label className="ap-label" htmlFor="visit-outcome">
            Resultado <span>*</span>
          </label>
          <select
            id="visit-outcome"
            className="ap-select"
            value={outcome}
            onChange={(event) => {
              setOutcome(event.target.value)
              setSaved(false)
            }}
          >
            {outcomes.map((item) => (
              <option key={item} value={item}>
                {item}
              </option>
            ))}
          </select>
        </div>

        <div className="ap-field">
          <label className="ap-label" htmlFor="visit-note">
            Notas
          </label>
          <textarea
            id="visit-note"
            className="ap-textarea"
            value={note}
            onChange={(event) => {
              setNote(event.target.value)
              setSaved(false)
            }}
            placeholder="Qué pasó en la visita"
          />
        </div>

        {error ? <p className="ap-error is-visible">{error}</p> : null}

        {saved ? (
          <div className="ap-offline" style={{ margin: '12px 0' }}>
            <Icon name="check" className="od-icon i-16" />
            <span>Visita guardada · {outcome}.</span>
          </div>
        ) : null}

        <button className="ap-btn ap-btn-primary ap-btn-block" type="submit" style={{ marginTop: 16 }} disabled={!customerId || saving}>
          {saving ? 'Guardando…' : 'Guardar visita'}
        </button>
      </form>
    </section>
  )
}
