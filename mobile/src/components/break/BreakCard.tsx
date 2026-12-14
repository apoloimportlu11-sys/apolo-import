import { useState } from 'react'
import { useBreak } from '../../hooks/useBreak.tsx'
import { BREAK_MINUTES } from '../../services/breaks.ts'
import { formatClock, formatCountdown, formatDurationMin } from './format.ts'

/** Tarjeta de inicio: receso de almuerzo (1 hora, una vez al día). */
export function BreakCard() {
  const brk = useBreak()
  const [confirming, setConfirming] = useState(false)

  if (!brk.ready && !brk.active && !brk.today) return null

  const overdue = brk.active ? brk.remainingMs < 0 : false

  if (brk.active) {
    return (
      <div
        className="ap-card ap-pad"
        style={{
          marginBottom: 12,
          borderColor: overdue ? 'var(--ap-red)' : undefined,
        }}
      >
        <p className="ap-eyebrow">Receso de almuerzo</p>
        <p className="ap-list-title" style={{ marginTop: 2, fontSize: 30, fontVariantNumeric: 'tabular-nums' }}>
          {overdue ? `+${formatCountdown(-brk.remainingMs)}` : formatCountdown(brk.remainingMs)}
        </p>
        <p className="ap-list-sub">
          {overdue
            ? 'Se acabó la hora. Logística ve que sigues en receso: termínalo para volver a la ruta.'
            : `En receso desde las ${formatClock(brk.active.startedAt)}. Termina a las ${formatClock(brk.active.plannedEndAt)}. Logística ya fue avisada y tu ubicación está en pausa.`}
        </p>
        {brk.error ? <p className="ap-error is-visible">{brk.error}</p> : null}
        <button
          type="button"
          className="ap-btn ap-btn-primary ap-btn-block"
          style={{ marginTop: 10 }}
          disabled={brk.busy}
          onClick={() => void brk.end()}
        >
          {brk.busy ? 'Un momento…' : 'Terminar receso y volver a la ruta'}
        </button>
      </div>
    )
  }

  if (brk.today && brk.today.endedAt) {
    const minutes = Math.round(
      (new Date(brk.today.endedAt).getTime() - new Date(brk.today.startedAt).getTime()) / 60000,
    )
    return (
      <div className="ap-card ap-pad" style={{ marginBottom: 12 }}>
        <p className="ap-eyebrow">Receso de almuerzo</p>
        <p className="ap-list-title" style={{ marginTop: 2 }}>
          Almuerzo de hoy listo
        </p>
        <p className="ap-list-sub">
          {formatClock(brk.today.startedAt)} – {formatClock(brk.today.endedAt)} ·{' '}
          {formatDurationMin(minutes)}
          {minutes > BREAK_MINUTES ? ` (excediste ${minutes - BREAK_MINUTES} min)` : ''}
          {brk.pendingSync ? ' · avisando a logística cuando haya señal' : ''}
        </p>
      </div>
    )
  }

  if (brk.schemaMissing) {
    return (
      <div className="ap-card ap-pad" style={{ marginBottom: 12 }}>
        <p className="ap-eyebrow">Receso de almuerzo</p>
        <p className="ap-list-sub">
          Todavía no está activado en el servidor (falta ejecutar 026_staff_breaks.sql).
        </p>
      </div>
    )
  }

  return (
    <div className="ap-card ap-pad" style={{ marginBottom: 12 }}>
      <div className="ap-head-row" style={{ alignItems: 'center' }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          <p className="ap-eyebrow">Receso de almuerzo</p>
          <p className="ap-list-title" style={{ marginTop: 2 }}>
            {BREAK_MINUTES} minutos
          </p>
          <p className="ap-list-sub">
            {confirming
              ? 'Logística verá que entraste en receso y tu ubicación se pausa. ¿Empezar ahora?'
              : 'Una vez al día. Al iniciar, avisamos a logística y la cuenta regresiva empieza.'}
          </p>
        </div>
        {confirming ? null : (
          <button
            type="button"
            className="ap-btn ap-btn-secondary ap-btn-sm"
            onClick={() => setConfirming(true)}
          >
            Iniciar
          </button>
        )}
      </div>
      {brk.error ? <p className="ap-error is-visible">{brk.error}</p> : null}
      {confirming ? (
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginTop: 10 }}>
          <button
            type="button"
            className="ap-btn ap-btn-secondary"
            disabled={brk.busy}
            onClick={() => setConfirming(false)}
          >
            Cancelar
          </button>
          <button
            type="button"
            className="ap-btn ap-btn-primary"
            disabled={brk.busy}
            onClick={() =>
              void brk.start().then((ok) => {
                if (ok) setConfirming(false)
              })
            }
          >
            {brk.busy ? 'Avisando…' : 'Empezar receso'}
          </button>
        </div>
      ) : null}
    </div>
  )
}
