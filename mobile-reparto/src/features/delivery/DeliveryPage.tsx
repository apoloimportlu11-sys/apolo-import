import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../../components/ui/Icon.tsx'
import { RouteTourMap, type TourPin } from '../../components/map/RouteTourMap.tsx'
import { useAuth } from '../../hooks/useAuth.tsx'
import { useGps } from '../../hooks/useGps.tsx'
import { useTracking } from '../../hooks/useTracking.tsx'
import { getSupabase } from '../../services/supabase.ts'
import {
  fetchDriverTodayRoute,
  formatRouteDay,
  isRouteDateToday,
  ROUTE_STATUS_LABEL,
  routeKpis,
  routeNeedsPickup,
  routeNeedsVehicle,
  type DriverRouteStop,
  type DriverTodayRoute,
} from '../../services/delivery.ts'
import {
  fetchDrivingTour,
  formatDistance,
  formatDuration,
  type RoutePath,
} from '../../services/routing.ts'

const STATUS_LABEL: Record<string, string> = {
  pendiente: 'Pendiente',
  en_camino: 'En camino',
  entregado: 'Entregado',
  parcial: 'Parcial',
  fallido: 'Rebote',
}

function statusClass(status: string) {
  if (status === 'entregado' || status === 'parcial') return 'ok'
  if (status === 'fallido') return 'danger'
  return 'pending'
}

function isOpenStop(status: string) {
  return status === 'pendiente' || status === 'en_camino'
}

function navHref(stop: DriverRouteStop) {
  if (stop.lat == null || stop.lng == null) return null
  return `/mapa/navegar?lat=${stop.lat}&lng=${stop.lng}&label=${encodeURIComponent(stop.clientName)}`
}

export function DeliveryPage() {
  const { profile } = useAuth()
  const gps = useGps()
  const tracking = useTracking()
  const [route, setRoute] = useState<DriverTodayRoute | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [tourPath, setTourPath] = useState<RoutePath | null>(null)
  const [tourLoading, setTourLoading] = useState(false)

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

  const kpis = useMemo(() => routeKpis(route?.stops || []), [route])

  const geoStops = useMemo(
    () => (route?.stops || []).filter((s) => s.lat != null && s.lng != null),
    [route],
  )

  const pins: TourPin[] = useMemo(
    () =>
      geoStops.map((stop) => ({
        id: stop.id,
        sequence: stop.sequence,
        name: stop.clientName,
        lat: stop.lat as number,
        lng: stop.lng as number,
        status: stop.status,
        done: !isOpenStop(stop.status),
      })),
    [geoStops],
  )

  const nextStop = useMemo(() => {
    const open = (route?.stops || []).find((s) => isOpenStop(s.status))
    return open || null
  }, [route])

  useEffect(() => {
    if (geoStops.length < 1) {
      setTourPath(null)
      return
    }
    const waypoints = [
      ...(gps.position ? [gps.position] : []),
      ...geoStops.map((s) => ({ lat: s.lat as number, lng: s.lng as number })),
    ]
    if (waypoints.length < 2) {
      setTourPath(null)
      return
    }
    const ac = new AbortController()
    setTourLoading(true)
    void fetchDrivingTour(waypoints, ac.signal)
      .then((path) => {
        if (!ac.signal.aborted) setTourPath(path)
      })
      .catch(() => {
        if (!ac.signal.aborted) setTourPath(null)
      })
      .finally(() => {
        if (!ac.signal.aborted) setTourLoading(false)
      })
    return () => ac.abort()
  }, [geoStops, gps.position?.lat, gps.position?.lng])

  const nextNav = nextStop ? navHref(nextStop) : null
  const shiftBlocked = Boolean(route && (routeNeedsPickup(route) || routeNeedsVehicle(route)))
  const carriedOver = Boolean(route && !isRouteDateToday(route.routeDate))

  return (
    <section className="ap-screen">
      <header className="ap-head">
        <div className="ap-head-row">
          <div>
            <p className="ap-eyebrow">Reparto</p>
            <h1 className="ap-title ap-title-sm">{carriedOver ? 'Ruta abierta' : 'Ruta de hoy'}</h1>
            <p className="ap-sub">
              {route
                ? `${route.code} · ${ROUTE_STATUS_LABEL[route.status] || route.status}${carriedOver ? ` · ${formatRouteDay(route.routeDate)}` : ''}`
                : 'Pedidos asignados desde logística'}
              {tourPath && tourPath.distanceMeters > 0
                ? ` · ${formatDistance(tourPath.distanceMeters)} · ~${formatDuration(tourPath.durationSeconds)}`
                : ''}
            </p>
          </div>
          <button type="button" className="ap-iconbtn" aria-label="Actualizar" onClick={() => void load()}>
            <Icon name="sync" className="od-icon i-20" />
          </button>
        </div>
      </header>

      <div className="ap-panel ap-panel-pad" style={{ marginBottom: 12 }}>
        <div className="ap-head-row" style={{ alignItems: 'center' }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <p className="ap-eyebrow" style={{ margin: 0 }}>
              Seguimiento
            </p>
            <p className="ap-list-title" style={{ marginTop: 2 }}>
              Compartir ubicación
            </p>
            <p className="ap-list-sub">
              {tracking.enabled
                ? gps.status === 'on'
                  ? `Activo · logística te ve en azul · ${tracking.sentCount} pts`
                  : `Activo · ${gps.label}`
                : 'Apagado. Actívalo para aparecer en el mapa de logística.'}
            </p>
            {tracking.lastError ? (
              <p className="ap-error is-visible" style={{ marginTop: 6 }}>
                {tracking.lastError}
              </p>
            ) : null}
          </div>
          <button
            type="button"
            className={`ap-btn ${tracking.enabled ? 'ap-btn-primary' : 'ap-btn-secondary'} ap-btn-sm`}
            onClick={() => tracking.setEnabled(!tracking.enabled)}
          >
            {tracking.enabled ? 'Detener' : 'Activar'}
          </button>
        </div>
      </div>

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
          <p className="ap-empty-title">Sin ruta de reparto</p>
          <p className="ap-empty-text">
            Cuando logística te asigne una ruta, aparece aquí. Si dejaste una abierta, también se muestra.
          </p>
        </div>
      ) : (
        <>
          {carriedOver && route ? (
            <div className="ap-offline" style={{ marginBottom: 12 }}>
              <Icon name="alert" className="od-icon i-16" />
              <span>Esta ruta es del {formatRouteDay(route.routeDate)} y sigue abierta.</span>
            </div>
          ) : null}
          {routeNeedsPickup(route) ? (
            <Link className="ap-btn ap-btn-primary ap-btn-block" to="/recojo" style={{ marginBottom: 12 }}>
              Recojo en agencia pendiente
            </Link>
          ) : routeNeedsVehicle(route) ? (
            <Link className="ap-btn ap-btn-primary ap-btn-block" to="/transporte" style={{ marginBottom: 12 }}>
              Falta placa y foto del transporte
            </Link>
          ) : null}
          <div className="ap-kpi-row">
            <div className="ap-kpi-chip">
              <strong>{kpis.pending}</strong>
              <span>Pendientes</span>
            </div>
            <div className="ap-kpi-chip">
              <strong>{kpis.delivered}</strong>
              <span>Entregas</span>
            </div>
            <div className="ap-kpi-chip">
              <strong>{kpis.bounced}</strong>
              <span>Rebotes</span>
            </div>
          </div>

          {pins.length > 0 ? (
            <>
              <RouteTourMap
                pins={pins}
                path={tourPath}
                me={gps.position}
                selectedId={nextStop?.id || null}
                heightClass="ap-leaflet-mini"
              />
              <p className="ap-map-note">
                {tourLoading
                  ? 'Calculando trazado de la ruta…'
                  : tourPath
                    ? tourPath.approximate
                      ? 'Trazado estimado (sin red de calles).'
                      : 'Trazado de conducción: tú → paradas en orden.'
                    : 'Paradas en el mapa. Activa GPS para trazar desde tu ubicación.'}
              </p>
            </>
          ) : (
            <div className="ap-offline" style={{ marginBottom: 12 }}>
              <Icon name="alert" className="od-icon i-16" />
              <span>Las paradas aún no tienen GPS. Pide a logística que cargue la ubicación (botón GPS).</span>
            </div>
          )}

          {nextStop ? (
            <div className="ap-next-card is-hero">
              <div className="ap-next-card-top">
                <div>
                  <p className="ap-eyebrow" style={{ margin: 0 }}>
                    Siguiente · stop {String(nextStop.sequence).padStart(2, '0')}
                  </p>
                  <p className="ap-list-title" style={{ marginTop: 4 }}>
                    {nextStop.clientName}
                  </p>
                  <p className="ap-list-sub">
                    {nextStop.orderCode || 'Pedido'}
                    {nextStop.city ? ` · ${nextStop.city}` : ''}
                    {nextStop.lines.length
                      ? ` · ${nextStop.lines.reduce((n, l) => n + l.quantity, 0)} u`
                      : ''}
                  </p>
                </div>
                <span className={`ap-status ${statusClass(nextStop.status)}`}>
                  {STATUS_LABEL[nextStop.status] || nextStop.status}
                </span>
              </div>
              <div className="ap-next-actions">
                {nextNav ? (
                  <Link className="ap-btn ap-btn-primary ap-btn-sm" to={nextNav}>
                    <Icon name="navigation" className="od-icon i-16" /> Navegar
                  </Link>
                ) : (
                  <span className="ap-btn ap-btn-secondary ap-btn-sm" style={{ opacity: 0.5 }}>
                    Sin GPS
                  </span>
                )}
                {shiftBlocked ? null : (
                  <Link className="ap-btn ap-btn-secondary ap-btn-sm" to={`/parada/${nextStop.id}`}>
                    <Icon name="check" className="od-icon i-16" /> Entregar
                  </Link>
                )}
              </div>
            </div>
          ) : (
            <div className="ap-next-card">
              <p className="ap-list-title">
                {route.status === 'cerrada' ? 'Ruta cerrada' : 'Paradas completadas'}
              </p>
              <p className="ap-list-sub">
                {route.status === 'cerrada'
                  ? 'No quedan paradas pendientes.'
                  : 'Revisa el informe y cierra la jornada.'}
              </p>
              {route.status === 'cerrada' ? null : (
                <Link className="ap-btn ap-btn-primary ap-btn-sm" to="/jornada" style={{ marginTop: 10 }}>
                  Ir al informe
                </Link>
              )}
            </div>
          )}

          {route.notes ? (
            <p className="ap-sub" style={{ marginBottom: 10 }}>
              Nota: {route.notes}
            </p>
          ) : null}

          <div className="ap-list">
            {route.stops.map((stop) => {
              const href = navHref(stop)
              return (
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
                      {stop.lat == null ? ' · sin GPS' : ''}
                    </span>
                  </span>
                  <span className={`ap-status ${statusClass(stop.status)}`}>
                    {STATUS_LABEL[stop.status] || stop.status}
                  </span>
                  <div className="ap-listrow-actions">
                    {href ? (
                      <Link className="ap-btn ap-btn-secondary ap-btn-sm" to={href} style={{ flex: 1 }}>
                        Navegar
                      </Link>
                    ) : null}
                    {shiftBlocked ? null : (
                      <Link
                        className="ap-btn ap-btn-primary ap-btn-sm"
                        to={`/parada/${stop.id}`}
                        style={{ flex: 1 }}
                      >
                        Abrir
                      </Link>
                    )}
                  </div>
                </div>
              )
            })}
          </div>

          <Link className="ap-btn ap-btn-secondary ap-btn-block" to="/mapa" style={{ marginTop: 12 }}>
            <Icon name="map" className="od-icon i-16" /> Ver mapa completo
          </Link>
        </>
      )}
    </section>
  )
}
