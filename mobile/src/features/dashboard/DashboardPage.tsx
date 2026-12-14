import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth.tsx'
import { useGps } from '../../hooks/useGps.tsx'
import { usePortfolio } from '../../hooks/usePortfolio.tsx'
import { useTracking } from '../../hooks/useTracking.tsx'
import { initials } from '../../components/ui/initials.ts'
import { Icon } from '../../components/ui/Icon.tsx'
import { BreakCard } from '../../components/break/BreakCard.tsx'
import { fetchTodayRoute, type TodayRoute } from '../../services/fieldRoute.ts'
import { fetchSellerCoverageZones } from '../../services/coverageZones.ts'
import { getSupabase } from '../../services/supabase.ts'

function todayLabel() {
  return new Intl.DateTimeFormat('es-PE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date())
}

function greeting() {
  const h = new Date().getHours()
  if (h < 12) return 'Buenos días'
  if (h < 19) return 'Buenas tardes'
  return 'Buenas noches'
}

const STOP_LABEL: Record<string, string> = {
  pendiente: 'Pendiente',
  visitado: 'Visitado',
  omitido: 'Omitido',
  fallido: 'Fallido',
}

export function DashboardPage() {
  const { profile } = useAuth()
  const { customers } = usePortfolio()
  const gps = useGps()
  const tracking = useTracking()
  const first = profile?.name?.trim().split(/\s+/)[0] || 'Vendedor'
  const count = customers.length
  const [coverageLabel, setCoverageLabel] = useState<string | null>(null)
  const [route, setRoute] = useState<TodayRoute | null>(null)
  const [routeError, setRouteError] = useState<string | null>(null)

  useEffect(() => {
    const supabase = getSupabase()
    if (!supabase || !profile) return
    let alive = true
    void Promise.all([
      fetchTodayRoute(supabase, profile.id),
      fetchSellerCoverageZones(supabase, profile.id),
    ])
      .then(([next, zones]) => {
        if (!alive) return
        setRoute(next)
        setCoverageLabel(
          zones.length === 0
            ? null
            : zones.length === 1
              ? zones[0].name
              : `${zones.length} zonas de cobertura`,
        )
      })
      .catch((err) => {
        if (alive) setRouteError(err instanceof Error ? err.message : 'No se pudo leer la ruta.')
      })
    return () => {
      alive = false
    }
  }, [profile])

  const stops = route?.stops || []
  const visited = stops.filter((stop) => stop.status === 'visitado').length
  const progress = stops.length ? Math.round((visited / stops.length) * 100) : 0

  return (
    <section className="ap-screen">
      <header className="ap-head">
        <div className="ap-head-row">
          <div>
            <p className="ap-eyebrow">{todayLabel()}</p>
            <h1 className="ap-title">
              {greeting()}, {first}
            </h1>
            <p className="ap-sub">
              {route?.notes ||
                `${coverageLabel || 'Tu cartera'} · ${count} cliente${count === 1 ? '' : 's'}`}
            </p>
          </div>
          <Link className="ap-avatar-btn" to="/perfil" aria-label="Abrir perfil">
            {initials(profile?.name || 'V')}
          </Link>
        </div>
      </header>

      <BreakCard />

      <div className="ap-card ap-pad" style={{ marginBottom: 12 }}>
        <div className="ap-head-row" style={{ alignItems: 'center' }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <p className="ap-eyebrow">Seguimiento en jornada</p>
            <p className="ap-list-title" style={{ marginTop: 2 }}>
              Compartir ubicación
            </p>
            <p className="ap-list-sub">
              {tracking.paused
                ? 'En pausa durante tu receso. Se reanuda al terminarlo.'
                : tracking.enabled
                  ? tracking.background
                    ? `Activo también con la pantalla bloqueada · ${tracking.sentCount} punto${tracking.sentCount === 1 ? '' : 's'} enviados`
                    : gps.status === 'on'
                      ? `Activo mientras la app esté abierta · ${tracking.sentCount} enviados`
                      : `Activo · ${gps.label}`
                  : 'Apagado. Logística no ve tu recorrido hasta que lo actives.'}
              {tracking.enabled && tracking.pendingCount > 0
                ? `  · ${tracking.pendingCount} por subir`
                : ''}
            </p>
            {tracking.lastError ? (
              <p className="ap-error is-visible" style={{ marginTop: 6 }}>
                {tracking.lastError}
              </p>
            ) : null}
            <Link className="ap-linkbtn" to="/recorrido" style={{ marginTop: 6, display: 'inline-flex' }}>
              Ver mi recorrido de hoy <Icon name="chevronRight" className="od-icon i-14" />
            </Link>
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

      <div className="ap-hero">
        <div className="ap-hero-copy">
          <p className="ap-eyebrow">Cartera asignada</p>
          <p className="ap-hero-title">
            {count} cliente{count === 1 ? '' : 's'}
          </p>
          <p className="ap-hero-sub">
            {coverageLabel
              ? `Cobertura ${coverageLabel}. Los clientes son solo los asignados, no todos los del área.`
              : route
                ? `${visited} de ${stops.length} paradas de la ruta`
                : 'Tu cartera son establecimientos asignados. La zona de cobertura se ve en el mapa.'}
          </p>
        </div>
        <div className="ap-ring" role="img" aria-label={`${progress}% de la ruta`}>
          <svg viewBox="0 0 90 90" aria-hidden="true">
            <circle cx="45" cy="45" r="37" fill="none" stroke="var(--ap-hero-ring)" strokeWidth="8" />
            <circle
              cx="45"
              cy="45"
              r="37"
              fill="none"
              stroke="var(--ap-red-bright)"
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray="232.5"
              strokeDashoffset={String(232.5 - (232.5 * progress) / 100)}
              transform="rotate(-90 45 45)"
            />
          </svg>
          <div className="ap-ring-label">
            <strong>{progress}%</strong>
            <small>meta</small>
          </div>
        </div>
      </div>

      <div className="ap-statgrid" style={{ marginTop: 12 }}>
        <div className="ap-stat-card">
          <span className="ap-stat-label">Visitas hoy</span>
          <span className="ap-stat-value">
            {visited}<span style={{ fontSize: 15, fontWeight: 700, color: 'var(--ap-muted)' }}>/{stops.length}</span>
          </span>
          <span className="ap-stat-sub">{route ? 'De la ruta de hoy' : 'Sin ruta de hoy'}</span>
        </div>
        <Link className="ap-stat-card" to="/pedidos">
          <span className="ap-stat-label">Pedidos</span>
          <span className="ap-stat-value">Ver</span>
          <span className="ap-stat-sub">De tus establecimientos</span>
        </Link>
        <div className="ap-stat-card">
          <span className="ap-stat-label">Paradas</span>
          <span className="ap-stat-value">{stops.length}</span>
          <span className="ap-stat-sub">{route ? route.code : 'Sin ruta designada'}</span>
        </div>
        <div className="ap-stat-card">
          <span className="ap-stat-label">Cartera activa</span>
          <span className="ap-stat-value">{count}</span>
          <span className="ap-stat-sub">Asignados a ti</span>
        </div>
      </div>

      <div className="ap-sec-head">
        <p className="ap-sec-title">Accesos rápidos</p>
      </div>
      <div className="ap-quick">
        <Link to="/clientes/nuevo">
          <span className="ap-qicon">
            <Icon name="plus" className="od-icon i-18" />
          </span>
          Nuevo local
        </Link>
        <Link to={stops[0] ? `/clientes/${stops[0].customerId}` : '/clientes'}>
          <span className="ap-qicon">
            <Icon name="clipboard" className="od-icon i-18" />
          </span>
          Registrar visita
        </Link>
        <Link to="/pedidos">
          <span className="ap-qicon">
            <Icon name="bag" className="od-icon i-18" />
          </span>
          Nuevo pedido
        </Link>
        <Link to="/mapa">
          <span className="ap-qicon dark">
            <Icon name="map" className="od-icon i-18" />
          </span>
          Ver mapa
        </Link>
      </div>

      <div className="ap-sec-head">
        <p className="ap-sec-title">Ruta de hoy</p>
        <Link className="ap-linkbtn" to="/clientes">
          Ver todas <Icon name="chevronRight" className="od-icon i-14" />
        </Link>
      </div>

      {routeError ? <p className="ap-error is-visible">{routeError}</p> : null}
      {!route ? (
        <div className="ap-empty">
          <div className="ap-empty-icon">
            <Icon name="map" className="od-icon i-22" />
          </div>
          <p className="ap-empty-title">Sin ruta de hoy</p>
          <p className="ap-empty-text">
            Necesitas cartera asignada y un polígono de cobertura. Locales fuera del trazo no entran en la ruta de hoy.
          </p>
        </div>
      ) : stops.length === 0 ? (
        <div className="ap-empty">
          <div className="ap-empty-icon">
            <Icon name="map" className="od-icon i-22" />
          </div>
          <p className="ap-empty-title">
            {route.missingCoverage
              ? 'Sin cobertura geográfica'
              : route.portfolioCount === 0
                ? 'Sin locales en cartera'
                : route.excludedNoCoords === route.portfolioCount
                  ? 'Cartera sin GPS'
                  : 'Ningún local de cartera en el trazo'}
          </p>
          <p className="ap-empty-text">
            {route.notes ||
              'La ruta de hoy es cartera ∩ zona. Asigna locales en Cartera y dibuja un polígono que los cubra.'}
          </p>
        </div>
      ) : (
        <div className="ap-list">
          {route.excludedOutsideZone > 0 ? (
            <p className="ap-list-sub" style={{ marginBottom: 8 }}>
              {route.excludedOutsideZone} de tu cartera quedan fuera del trazo de hoy y no
              aparecen aquí.
            </p>
          ) : null}
          {stops.map((stop) => {
            const pin = customers.find((c) => c.id === stop.customerId)
            const mapTo =
              pin?.lat != null && pin?.lng != null
                ? `/mapa?cliente=${encodeURIComponent(stop.customerId)}`
                : `/clientes/${stop.customerId}`
            return (
              <Link key={stop.id} className="ap-listrow" to={mapTo}>
                <span className="ap-time">
                  <strong>{String(stop.sequence).padStart(2, '0')}</strong>
                  <small>PARADA</small>
                </span>
                <span className="ap-list-main ap-fill">
                  <span className="ap-list-title">{stop.name}</span>
                  <span className="ap-list-sub">
                    {stop.address || 'Sin dirección'}
                    {pin?.lat != null ? ' · ver en mapa' : ''}
                  </span>
                </span>
                <span className={`ap-status ${stop.status === 'visitado' ? 'ok' : stop.status === 'fallido' ? 'danger' : 'pending'}`}>
                  {STOP_LABEL[stop.status] || stop.status}
                </span>
                <span className="ap-chev">
                  <Icon name="chevronRight" className="od-icon i-18" />
                </span>
              </Link>
            )
          })}
        </div>
      )}
    </section>
  )
}
