import { useMemo, useState } from 'react'
import { useAuth } from '../../hooks/useAuth.tsx'
import { getSupabase } from '../../services/supabase.ts'
import {
  confirmPickup,
  sumStopLines,
  type DriverTodayRoute,
} from '../../services/delivery.ts'

type Draft = {
  key: string
  name: string
  unit: string | null
  expected: number
  received: string
  note: string
}

export function PickupStep({
  route,
  onDone,
}: {
  route: DriverTodayRoute
  onDone: () => void
}) {
  const { profile } = useAuth()
  const expected = useMemo(
    () =>
      sumStopLines(
        route.stops,
        route.stops.map((s) => s.status),
      ),
    [route.stops],
  )
  const [rows, setRows] = useState<Draft[]>(() =>
    expected.map((line) => ({
      key: line.key,
      name: line.name,
      unit: line.unit,
      expected: line.quantity,
      received: String(line.quantity),
      note: '',
    })),
  )
  const [notes, setNotes] = useState('')
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)

  function update(key: string, patch: Partial<Draft>) {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)))
  }

  async function onConfirm() {
    if (!profile?.id) return
    const parsed = rows.map((row) => {
      const received = Number(row.received)
      return { ...row, receivedQty: Number.isFinite(received) ? Math.round(received) : NaN }
    })
    for (const row of parsed) {
      if (!Number.isInteger(row.receivedQty) || row.receivedQty < 0) {
        setError(`Cantidad inválida en ${row.name}`)
        return
      }
      if (row.receivedQty !== row.expected && !row.note.trim()) {
        setError(`Anota por qué ${row.name} no coincide con lo esperado`)
        return
      }
    }
    const supabase = getSupabase()
    if (!supabase) return
    setSaving(true)
    setError(null)
    try {
      await confirmPickup(supabase, {
        routeId: route.id,
        notes: notes.trim() || null,
        lines: parsed.map((row) => ({
          productName: row.name,
          presentationLabel: row.unit,
          expectedQty: row.expected,
          receivedQty: row.receivedQty,
          note: row.note.trim() || null,
        })),
      })
      onDone()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo guardar el recojo')
    } finally {
      setSaving(false)
    }
  }

  return (
    <div className="ap-form-card">
      <h2 className="ap-form-card-title">Recojo en agencia</h2>
      <p className="ap-sub" style={{ marginTop: 0 }}>
        Confirma lo que te entregan antes de salir. Si falta o sobra, cambia la cantidad y deja una nota.
      </p>

      {rows.length === 0 ? (
        <p className="ap-sub">Esta ruta no trae líneas de producto. Puedes confirmar el recojo igual.</p>
      ) : (
        <ul className="ap-list" style={{ marginBottom: 14 }}>
          {rows.map((row) => {
            const received = Number(row.received)
            const mismatch = Number.isFinite(received) && Math.round(received) !== row.expected
            return (
              <li key={row.key} className="ap-listrow" style={{ flexWrap: 'wrap', cursor: 'default' }}>
                <span className="ap-list-main" style={{ flex: '1 1 160px' }}>
                  <span className="ap-list-title">{row.name}</span>
                  <span className="ap-list-sub">
                    Esperado: {row.expected}
                    {row.unit ? ` · ${row.unit}` : ''}
                  </span>
                </span>
                <label className="ap-field" style={{ margin: 0, flex: '0 0 96px' }}>
                  <span className="ap-label">Recibí</span>
                  <input
                    className="ap-input"
                    inputMode="numeric"
                    value={row.received}
                    onChange={(e) => update(row.key, { received: e.target.value })}
                  />
                </label>
                {mismatch ? (
                  <label className="ap-field" style={{ margin: 0, flex: '1 1 100%' }}>
                    <span className="ap-label">
                      Nota <span aria-hidden="true">*</span>
                    </span>
                    <input
                      className="ap-input"
                      value={row.note}
                      onChange={(e) => update(row.key, { note: e.target.value })}
                      placeholder="Faltó, sobró o venía dañado"
                    />
                  </label>
                ) : null}
              </li>
            )
          })}
        </ul>
      )}

      <label className="ap-field">
        <span className="ap-label">Observación general</span>
        <textarea
          className="ap-textarea"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Opcional"
          rows={3}
        />
      </label>

      {error ? (
        <p className="ap-error is-visible" role="alert">
          {error}
        </p>
      ) : null}

      <button
        type="button"
        className="ap-btn ap-btn-primary ap-btn-block"
        disabled={saving}
        onClick={() => void onConfirm()}
      >
        {saving ? 'Guardando…' : 'Productos verificados'}
      </button>
    </div>
  )
}
