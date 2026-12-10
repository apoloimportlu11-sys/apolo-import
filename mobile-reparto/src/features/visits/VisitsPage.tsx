import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Icon } from '../../components/ui/Icon.tsx'
import { useAuth } from '../../hooks/useAuth.tsx'
import { usePortfolio } from '../../hooks/usePortfolio.tsx'
import { fetchTodayRoute, type TodayRoute } from '../../services/fieldRoute.ts'
import { getSupabase } from '../../services/supabase.ts'
import {
  fetchSellerVisits,
  visitOutcomeLabel,
  type MobileVisit,
} from '../../services/visits.ts'

const STOP_LABEL: Record<string, string> = {
  pendiente: 'Pendiente',
  visitado: 'Visitado',
  omitido: 'Omitido',
  fallido: 'Fallido',
}

function formatWhen(iso: string) {
  try {
    return new Intl.DateTimeFormat('es-PE', {
      day: 'numeric',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
    }).format(new Date(iso))
  } catch {
    return '—'
  }
}

export function VisitsPage() {
  const history = useLocation().pathname === '/historial'
  const { profile } = useAuth()
  const { customers } = usePortfolio()
  const [route, setRoute] = useState<TodayRoute | null>(null)
  const [visits, setVisits] = useState<MobileVisit[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const supabase = getSupabase()
    if (!supabase || !profile?.id) {
      setLoading(false)
      setRoute(null)
      setVisits([])
      return
    }
    let alive = true
    setLoading(true)
    const load = history
      ? fetchSellerVisits(supabase, profile.id, { limit: 50 })
      : Promise.all([
          fetchTodayRoute(supabase, profile.id),
          fetchSellerVisits(supabase, profile.id, { todayOnly: true, limit: 20 }),
        ])

    void load
      .then((result) => {
        if (!alive) return
        if (history) {
          setVisits(result as MobileVisit[])
          setRoute(null)
        } else {
          const [nextRoute, todayVisits] = result as [TodayRoute | null, MobileVisit[]]
          setRoute(nextRoute)
          setVisits(todayVisits)
        }
        setError(null)
      })
      .catch((err) => {
        if (!alive) return
        setRoute(null)
        setVisits([])
        setError(err instanceof Error ? err.message : 'No se pudo cargar')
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
                ? 'Visitas sincronizadas con logística (check-in, checkout y evidencias).'
                : route
                  ? `${done} completadas · ${pending} pendientes de la ruta`
                  : customers.length > 0
                    ? `${customers.length} en cartera · puedes registrar visita libre`
                    : 'Necesitas cartera asignada o un alta propia.'}
            </p>
          </div>
          {!history ? (
            <Link
              className="ap-iconbtn red"
              to={
                stops[0]
                  ? `/visitas/nueva?cliente=${stops[0].customerId}`
                  : '/visitas/nueva'
              }
              aria-label="Registrar visita"
            >
              <Icon name="plus" className="od-icon i-20" />
            </Link>
          ) : null}
        </div>
      </header>

      {loading ? (
        <div className="ap-empty">
          <p className="ap-empty-text">Cargando…</p>
        </div>
      ) : error ? (
        <div className="ap-empty">
          <p className="ap-empty-title">No se pudo cargar</p>
          <p className="ap-empty-text">{error}</p>
        </div>
      ) : history ? (
        visits.length === 0 ? (
          <div className="ap-empty">
            <div className="ap-empty-icon">
              <Icon name="clock" className="od-icon i-22" />
            </div>
            <p className="ap-empty-title">Sin actividad aún</p>
            <p className="ap-empty-text">
              Cuando registres una visita, aparece aquí y en el hub de logística.
            </p>
            <Link className="ap-btn ap-btn-primary" to="/visitas/nueva" style={{ marginTop: 12 }}>
              Registrar visita
            </Link>
          </div>
        ) : (
          <div className="ap-list">
            {visits.map((visit) => (
              <div key={visit.id} className="ap-listrow" style={{ cursor: 'default' }}>
                <span className="ap-time">
                  <strong>{formatWhen(visit.visitedAt).split(',')[0] || '—'}</strong>
                  <small>VIS</small>
                </span>
                <span className="ap-list-main" style={{ flex: 1, minWidth: 0 }}>
                  <span className="ap-list-title">{visit.customerName}</span>
                  <span className="ap-list-sub">
                    {visitOutcomeLabel(visit.outcome)}
                    {visit.checkoutAt ? ' · checkout' : ''}
                    {visit.evidenceCount > 0
                      ? ` · ${visit.evidenceCount} foto${visit.evidenceCount === 1 ? '' : 's'}`
                      : ''}
                    {visit.validationStatus && visit.validationStatus !== 'pendiente'
                      ? ` · ${visit.validationStatus}`
                      : ''}
                  </span>
                </span>
                <Link className="ap-linkbtn" to={`/clientes/${visit.customerId}`}>
                  Ver
                </Link>
              </div>
            ))}
          </div>
        )
      ) : customers.length === 0 ? (
        <div className="ap-empty">
          <div className="ap-empty-icon">
            <Icon name="clipboard" className="od-icon i-22" />
          </div>
          <p className="ap-empty-title">Sin cartera asignada</p>
          <p className="ap-empty-text">
            La zona de cobertura no trae locales sola. Un admin te asigna cartera en
            Logística → Cartera, o registras un local nuevo en calle.
          </p>
          <Link className="ap-btn ap-btn-primary" to="/clientes/nuevo" style={{ marginTop: 12 }}>
            Nuevo establecimiento
          </Link>
        </div>
      ) : (
        <>
          {stops.length === 0 ? (
            <div className="ap-empty" style={{ marginBottom: 16 }}>
              <div className="ap-empty-icon">
                <Icon name="map" className="od-icon i-22" />
              </div>
              <p className="ap-empty-title">
                {route?.missingCoverage
                  ? 'Sin polígono de cobertura'
                  : route?.portfolioCount === 0
                    ? 'Sin locales en cartera'
                    : 'Nadie de tu cartera cae en el trazo de hoy'}
              </p>
              <p className="ap-empty-text">
                {route?.notes ||
                  `Tienes ${customers.length} en cartera. La ruta de hoy = cartera ∩ zona; el resto no se mezcla. Puedes registrar visita libre.`}
              </p>
              <Link className="ap-btn ap-btn-primary" to="/visitas/nueva" style={{ marginTop: 12 }}>
                Registrar visita
              </Link>
            </div>
          ) : (
            <div className="ap-list" style={{ marginBottom: 16 }}>
              {stops.map((stop) => {
                const pin = customers.find((c) => c.id === stop.customerId)
                const canNavigate = pin?.lat != null && pin?.lng != null
                return (
                  <div key={stop.id} className="ap-listrow" style={{ cursor: 'default', flexWrap: 'wrap' }}>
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
                    {canNavigate ? (
                      <Link
                        className="ap-linkbtn"
                        to={`/mapa/navegar?cliente=${encodeURIComponent(stop.customerId)}`}
                      >
                        Navegar
                      </Link>
                    ) : null}
                    {stop.status === 'pendiente' ? (
                      <Link
                        className="ap-linkbtn"
                        to={`/visitas/nueva?cliente=${stop.customerId}`}
                      >
                        Registrar
                      </Link>
                    ) : (
                      <Link className="ap-linkbtn" to={`/clientes/${stop.customerId}`}>
                        Ver
                      </Link>
                    )}
                  </div>
                )
              })}
            </div>
          )}

          {visits.length > 0 ? (
            <>
              <p className="ap-eyebrow" style={{ margin: '8px 2px' }}>
                Registradas hoy · {visits.length}
              </p>
              <div className="ap-list">
                {visits.map((visit) => (
                  <div key={visit.id} className="ap-listrow" style={{ cursor: 'default' }}>
                    <span className="ap-list-main" style={{ flex: 1, minWidth: 0 }}>
                      <span className="ap-list-title">{visit.customerName}</span>
                      <span className="ap-list-sub">
                        {formatWhen(visit.visitedAt)} · {visitOutcomeLabel(visit.outcome)}
                        {visit.checkoutAt ? ' · checkout' : ''}
                      </span>
                    </span>
                  </div>
                ))}
              </div>
            </>
          ) : null}
        </>
      )}
    </section>
  )
}
