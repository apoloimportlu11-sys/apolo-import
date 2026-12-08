import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Icon } from '../../components/ui/Icon.tsx'
import { useAuth } from '../../hooks/useAuth.tsx'
import { usePortfolio } from '../../hooks/usePortfolio.tsx'
import { fetchTodayRoute, type TodayRoute } from '../../services/fieldRoute.ts'
import { getSupabase } from '../../services/supabase.ts'

const STOP_LABEL: Record<string, string> = {
  pendiente: 'Pendiente',
  visitado: 'Visitado',
  omitido: 'Omitido',
  fallido: 'Fallido',
}

export function VisitsPage() {
  const history = useLocation().pathname === '/historial'
  const { profile } = useAuth()
  const { customers } = usePortfolio()
  const [route, setRoute] = useState<TodayRoute | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const supabase = getSupabase()
    if (!supabase || !profile?.id || history) {
      setLoading(false)
      setRoute(null)
      return
    }
    let alive = true
    setLoading(true)
    void fetchTodayRoute(supabase, profile.id)
      .then((next) => {
        if (!alive) return
        setRoute(next)
        setError(null)
      })
      .catch((err) => {
        if (!alive) return
        setRoute(null)
        setError(err instanceof Error ? err.message : 'No se pudo cargar la ruta')
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [profile?.id, history])

  const stops = route?.stops || []
  const pending = stops.filter((s) => s.status === 'pendiente').length
  const done = stops.filter((s) => s.status === 'visitado').length

  return (
    <section className="ap-screen">
      <header className="ap-head">
        <div className="ap-head-row">
          <div>
            <p className="ap-eyebrow">
              {history
                ? 'Historial del vendedor'
                : new Intl.DateTimeFormat('es-PE', {
                    weekday: 'long',
                    day: 'numeric',
                    month: 'long',
                  }).format(new Date())}
            </p>
            <h1 className="ap-title">{history ? 'Actividad' : 'Visitas'}</h1>
            <p className="ap-sub">
              {history
                ? 'Los movimientos reales aparecerán cuando haya sincronización.'
                : route
                  ? `${done} completadas · ${pending} pendientes de la ruta asignada`
                  : 'Solo aparecen paradas que el admin te asigne en la ruta de hoy.'}
            </p>
          </div>
          {!history && stops[0] ? (
            <Link
              className="ap-iconbtn red"
              to={`/visitas/nueva?cliente=${stops[0].customerId}`}
              aria-label="Registrar visita"
            >
              <Icon name="plus" className="od-icon i-20" />
            </Link>
          ) : null}
        </div>
      </header>

      {history ? (
        <div className="ap-empty">
          <div className="ap-empty-icon">
            <Icon name="clock" className="od-icon i-22" />
          </div>
          <p className="ap-empty-title">Sin actividad aún</p>
          <p className="ap-empty-text">
            Cuando guardes visitas con sync, el historial saldrá aquí.
          </p>
        </div>
      ) : loading ? (
        <div className="ap-empty">
          <p className="ap-empty-text">Cargando ruta de hoy…</p>
        </div>
      ) : error ? (
        <div className="ap-empty">
          <p className="ap-empty-title">No se pudo leer la ruta</p>
          <p className="ap-empty-text">{error}</p>
        </div>
      ) : customers.length === 0 ? (
        <div className="ap-empty">
          <div className="ap-empty-icon">
            <Icon name="clipboard" className="od-icon i-22" />
          </div>
          <p className="ap-empty-title">Sin cartera asignada</p>
          <p className="ap-empty-text">
            Cuando un admin te asigne establecimientos, podrás registrar visitas.
          </p>
        </div>
      ) : stops.length === 0 ? (
        <div className="ap-empty">
          <div className="ap-empty-icon">
            <Icon name="map" className="od-icon i-22" />
          </div>
          <p className="ap-empty-title">Sin visitas de hoy</p>
          <p className="ap-empty-text">
            Tienes {customers.length} cliente{customers.length === 1 ? '' : 's'} en cartera, pero
            aún no hay ruta/paradas asignadas para hoy. El admin las designa en Logística →
            Rutas.
          </p>
        </div>
      ) : (
        <div className="ap-list">
          {stops.map((stop) => (
            <div key={stop.id} className="ap-listrow" style={{ cursor: 'default' }}>
              <span className="ap-time">
                <strong>{String(stop.sequence).padStart(2, '0')}</strong>
                <small>STOP</small>
              </span>
              <span className="ap-list-main" style={{ flex: 1, minWidth: 0 }}>
                <span className="ap-list-title">{stop.name}</span>
                <span className="ap-list-sub">{stop.address || 'Sin dirección'}</span>
              </span>
              <span
                className={`ap-status ${
                  stop.status === 'visitado'
                    ? 'ok'
                    : stop.status === 'fallido'
                      ? 'danger'
                      : 'pending'
                }`}
              >
                {STOP_LABEL[stop.status] || stop.status}
              </span>
              {stop.status === 'pendiente' ? (
                <Link className="ap-linkbtn" to={`/visitas/nueva?cliente=${stop.customerId}`}>
                  Registrar
                </Link>
              ) : (
                <Link className="ap-linkbtn" to={`/clientes/${stop.customerId}`}>
                  Ver
                </Link>
              )}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
