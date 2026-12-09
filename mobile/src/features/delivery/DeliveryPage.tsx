import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../../components/ui/Icon.tsx'
import { useAuth } from '../../hooks/useAuth.tsx'
import { getSupabase } from '../../services/supabase.ts'
import {
  fetchDriverTodayRoute,
  markStopStatus,
  type DriverRouteStop,
  type DriverTodayRoute,
} from '../../services/delivery.ts'

const STATUS_LABEL: Record<string, string> = {
  pendiente: 'Pendiente',
  en_camino: 'En camino',
  entregado: 'Entregado',
  parcial: 'Parcial',
  fallido: 'Fallido',
}

export function DeliveryPage() {
  const { profile } = useAuth()
  const [route, setRoute] = useState<DriverTodayRoute | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [busyId, setBusyId] = useState<string | null>(null)

  const load = useCallback(async () => {
    const supabase = getSupabase()
    if (!supabase || !profile?.id) {
      setLoading(false)
      setRoute(null)
      return
    }
    setLoading(true)
    try {
      const next = await fetchDriverTodayRoute(supabase, profile.id)
      setRoute(next)
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar el reparto')
      setRoute(null)
    } finally {
      setLoading(false)
    }
  }, [profile?.id])

  useEffect(() => {
    void load()
  }, [load])

  async function onMark(stop: DriverRouteStop, status: 'entregado' | 'parcial' | 'fallido') {
    const supabase = getSupabase()
    if (!supabase || !profile) return
    setBusyId(stop.id)
    try {
      await markStopStatus(supabase, {
        stopId: stop.id,
        status,
        actorId: profile.id,
      })
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo actualizar')
    } finally {
      setBusyId(null)
    }
  }

  return (
    <section className="ap-screen">
      <header className="ap-head">
        <div className="ap-head-row">
          <div>
            <p className="ap-eyebrow">Fase H · despacho</p>
            <h1 className="ap-title">Reparto</h1>
            <p className="ap-sub">
              {route
                ? `${route.code} · ${route.status}`
                : 'Tu ruta de entrega del día'}
            </p>
          </div>
          <button type="button" className="ap-iconbtn" aria-label="Actualizar" onClick={() => void load()}>
            <Icon name="sync" className="od-icon i-20" />
          </button>
        </div>
      </header>

      {loading ? (
        <div className="ap-empty">
          <p className="ap-empty-text">Cargando ruta…</p>
        </div>
      ) : error ? (
        <div className="ap-empty">
          <p className="ap-empty-title">No se pudo cargar</p>
          <p className="ap-empty-text">{error}</p>
        </div>
      ) : !route || route.stops.length === 0 ? (
        <div className="ap-empty">
          <div className="ap-empty-icon">
            <Icon name="bag" className="od-icon i-22" />
          </div>
          <p className="ap-empty-title">Sin ruta de reparto hoy</p>
          <p className="ap-empty-text">
            Cuando logística te asigne una ruta en `/logistica/reparto`, aparece aquí.
          </p>
          <Link className="ap-btn ap-btn-secondary" to="/" style={{ marginTop: 12 }}>
            Ir al inicio
          </Link>
        </div>
      ) : (
        <div className="ap-list">
          {route.stops.map((stop) => (
            <div key={stop.id} className="ap-listrow" style={{ cursor: 'default', flexWrap: 'wrap' }}>
              <span className="ap-time">
                <strong>{String(stop.sequence).padStart(2, '0')}</strong>
                <small>STOP</small>
              </span>
              <span className="ap-list-main" style={{ flex: 1, minWidth: 0 }}>
                <span className="ap-list-title">{stop.clientName}</span>
                <span className="ap-list-sub">
                  {stop.orderCode || 'Pedido'}
                  {stop.city ? ` · ${stop.city}` : ''}
                  {stop.phone ? ` · ${stop.phone}` : ''}
                </span>
              </span>
              <span
                className={`ap-status ${
                  stop.status === 'entregado'
                    ? 'ok'
                    : stop.status === 'fallido'
                      ? 'danger'
                      : 'pending'
                }`}
              >
                {STATUS_LABEL[stop.status] || stop.status}
              </span>
              {stop.status === 'pendiente' || stop.status === 'en_camino' ? (
                <div style={{ display: 'flex', gap: 6, width: '100%', marginTop: 8 }}>
                  <button
                    type="button"
                    className="ap-btn ap-btn-primary ap-btn-sm"
                    disabled={busyId === stop.id}
                    onClick={() => void onMark(stop, 'entregado')}
                  >
                    Entregado
                  </button>
                  <button
                    type="button"
                    className="ap-btn ap-btn-secondary ap-btn-sm"
                    disabled={busyId === stop.id}
                    onClick={() => void onMark(stop, 'parcial')}
                  >
                    Parcial
                  </button>
                  <button
                    type="button"
                    className="ap-btn ap-btn-secondary ap-btn-sm"
                    disabled={busyId === stop.id}
                    onClick={() => void onMark(stop, 'fallido')}
                  >
                    Fallido
                  </button>
                </div>
              ) : null}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
