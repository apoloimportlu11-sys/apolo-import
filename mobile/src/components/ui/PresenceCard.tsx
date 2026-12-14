import { PRESENCE_RADIUS_METERS } from '../../services/geo.ts'

type Props = {
  hasLocal: boolean
  hasPosition: boolean
  gpsLabel: string
  ok: boolean
  unverifiable: boolean
  distanceMeters: number | null
  accuracy: number | null
  message: string | null
  refreshing: boolean
  onRefresh: () => void
  /** Texto de la acción: «visita», «pedido»… */
  action: string
  /** Si true, la falta de GPS del local deja la ${action} marcada para revisión del admin. */
  flagsReview?: boolean
}

/** Estado de presencia GPS: debes estar a ≤ 25 m del local para registrar. */
export function PresenceCard(props: Props) {
  const {
    hasLocal,
    hasPosition,
    gpsLabel,
    ok,
    unverifiable,
    distanceMeters,
    accuracy,
    message,
    refreshing,
    onRefresh,
    action,
    flagsReview = true,
  } = props

  const color = !hasLocal ? undefined : ok ? '#059669' : 'var(--ap-red)'

  return (
    <div className="ap-card ap-pad" style={{ marginBottom: 14 }}>
      <div className="ap-head-row" style={{ alignItems: 'center' }}>
        <div style={{ minWidth: 0, flex: 1 }}>
          <p className="ap-eyebrow">Presencia GPS · máx. {PRESENCE_RADIUS_METERS} m</p>
          <p className="ap-list-title" style={{ marginTop: 2, color }}>
            {!hasLocal
              ? 'Elige un establecimiento'
              : unverifiable
                ? 'Local sin GPS registrado'
                : !hasPosition
                  ? gpsLabel || 'Obteniendo GPS…'
                  : ok
                    ? `En el local · ~${distanceMeters} m`
                    : `Fuera del radio · ~${distanceMeters ?? '—'} m`}
          </p>
          <p className="ap-list-sub" style={{ marginTop: 4 }}>
            {unverifiable
              ? flagsReview
                ? `No hay ubicación del local con qué comparar. La ${action} se guarda como «sin verificación» y el administrador la revisa.`
                : `No hay ubicación del local con qué comparar, así que se puede registrar la ${action}.`
              : ok
                ? `Puedes registrar la ${action}.${accuracy != null ? ` Precisión del GPS ±${Math.round(accuracy)} m.` : ''}`
                : message || `Debes estar a ${PRESENCE_RADIUS_METERS} m o menos del local para registrar la ${action}.`}
          </p>
        </div>
        {hasLocal ? (
          <button
            type="button"
            className="ap-btn ap-btn-secondary ap-btn-sm"
            disabled={refreshing}
            onClick={onRefresh}
          >
            {refreshing ? 'Buscando…' : 'Actualizar GPS'}
          </button>
        ) : null}
      </div>
    </div>
  )
}
