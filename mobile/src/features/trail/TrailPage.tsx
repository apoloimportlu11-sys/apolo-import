import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Icon } from '../../components/ui/Icon.tsx'
import { createBaseMap, type BaseMap } from '../../components/map/baseMap.ts'
import { formatClock, formatDurationMin } from '../../components/break/format.ts'
import { useAuth } from '../../hooks/useAuth.tsx'
import { useBreak } from '../../hooks/useBreak.tsx'
import { useTracking } from '../../hooks/useTracking.tsx'
import { getSupabase } from '../../services/supabase.ts'
import { fetchSellerVisits, type MobileVisit } from '../../services/visits.ts'
import {
  computeTrailStats,
  fetchTodayTrail,
  formatKm,
  type TrailPoint,
} from '../../services/trail.ts'

const DEFAULT_CENTER: L.LatLngExpression = [-12.0686, -75.2103]
const REFRESH_MS = 30_000

function dot(color: string, label: string) {
  return L.divIcon({
    className: 'ap-leaflet-pin',
    html: `<span style="display:grid;place-items:center;width:26px;height:26px;border-radius:50%;background:${color};color:#fff;font:700 11px system-ui;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4)">${label}</span>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
  })
}

export function TrailPage() {
  const { profile } = useAuth()
  const tracking = useTracking()
  const brk = useBreak()
  const [points, setPoints] = useState<TrailPoint[]>([])
  const [visits, setVisits] = useState<MobileVisit[]>([])
  const [loading, setLoading] = useState(true)
  const [updatedAt, setUpdatedAt] = useState<number | null>(null)
  const mapNode = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const layerRef = useRef<L.LayerGroup | null>(null)
  const fittedRef = useRef(false)
  const baseRef = useRef<BaseMap | null>(null)

  const load = useCallback(async () => {
    const supabase = getSupabase()
    if (!supabase || !profile?.id) return
    try {
      const [trail, todayVisits] = await Promise.all([
        fetchTodayTrail(supabase, profile.id),
        fetchSellerVisits(supabase, profile.id, { todayOnly: true, limit: 80 }).catch(() => []),
      ])
      setPoints(trail)
      setVisits([...todayVisits].sort((a, b) => a.visitedAt.localeCompare(b.visitedAt)))
      setUpdatedAt(Date.now())
    } finally {
      setLoading(false)
    }
  }, [profile?.id])

  useEffect(() => {
    void load()
    const timer = window.setInterval(() => void load(), REFRESH_MS)
    const onFocus = () => void load()
    window.addEventListener('focus', onFocus)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', onFocus)
    }
  }, [load])

  // Recargar cuando se sube un lote nuevo.
  useEffect(() => {
    if (tracking.sentCount > 0) void load()
  }, [tracking.sentCount, load])

  const stats = useMemo(() => computeTrailStats(points), [points])
  const visitPins = useMemo(
    () => visits.filter((v) => v.checkinLat != null && v.checkinLng != null),
    [visits],
  )

  const breakWindow = useMemo(() => {
    const b = brk.active ?? brk.today
    if (!b) return null
    const start = new Date(b.startedAt).getTime()
    const end = b.endedAt ? new Date(b.endedAt).getTime() : Date.now()
    return { start, end, minutes: Math.max(0, Math.round((end - start) / 60000)) }
  }, [brk.active, brk.today])

  const activeMinutes = useMemo(() => {
    if (stats.firstAt == null || stats.lastAt == null) return 0
    const total = Math.round((stats.lastAt - stats.firstAt) / 60000)
    return Math.max(0, total - (breakWindow?.minutes ?? 0))
  }, [stats.firstAt, stats.lastAt, breakWindow])

  useEffect(() => {
    const node = mapNode.current
    if (!node) return
    const base = createBaseMap(node, { center: DEFAULT_CENTER, zoom: 13 })
    layerRef.current = L.layerGroup().addTo(base.map)
    mapRef.current = base.map
    baseRef.current = base
    return () => {
      base.destroy()
      mapRef.current = null
      layerRef.current = null
      baseRef.current = null
    }  }, [])

  useEffect(() => {
    const map = mapRef.current
    const layer = layerRef.current
    if (!map || !layer) return
    layer.clearLayers()
    const bounds = L.latLngBounds([])

    if (points.length > 0) {
      const latlngs = points.map((p) => [p.lat, p.lng] as L.LatLngTuple)
      L.polyline(latlngs, { color: '#E11D2E', weight: 5, opacity: 0.85 }).addTo(layer)
      latlngs.forEach((ll) => bounds.extend(ll))
      L.marker(latlngs[0], { icon: dot('#16A34A', 'I') })
        .bindPopup(`Inicio · ${formatClock(new Date(points[0].at).toISOString())}`)
        .addTo(layer)
      const last = points[points.length - 1]
      L.marker([last.lat, last.lng], { icon: dot('#171A20', 'Tú') })
        .bindPopup(`Última posición · ${formatClock(new Date(last.at).toISOString())}`)
        .addTo(layer)
    }

    visitPins.forEach((visit, index) => {
      const ll: L.LatLngTuple = [visit.checkinLat as number, visit.checkinLng as number]
      bounds.extend(ll)
      L.marker(ll, { icon: dot('#2563EB', String(index + 1)) })
        .bindPopup(`${visit.customerName} · ${formatClock(visit.visitedAt)}`)
        .addTo(layer)
    })

    if (!fittedRef.current && bounds.isValid() && !baseRef.current?.hasUserMoved()) {
      map.fitBounds(bounds, { padding: [30, 30], maxZoom: 17 })
      fittedRef.current = true
    }
  }, [points, visitPins])

  const empty = !loading && points.length === 0

  return (
    <section className="ap-screen">
      <header className="ap-head">
        <div className="ap-head-row">
          <div>
            <p className="ap-eyebrow">Hoy</p>
            <h1 className="ap-title">Mi recorrido</h1>
            <p className="ap-sub">
              {updatedAt
                ? `Actualizado ${formatClock(new Date(updatedAt).toISOString())}`
                : 'Cargando…'}
            </p>
          </div>
          <Link className="ap-iconbtn" to="/" aria-label="Volver al inicio">
            <Icon name="home" className="od-icon i-18" />
          </Link>
        </div>
      </header>

      <div className="ap-card ap-pad" style={{ marginBottom: 12 }}>
        <div className="ap-head-row" style={{ alignItems: 'center' }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <p className="ap-eyebrow">Registro de ubicación</p>
            <p className="ap-list-title" style={{ marginTop: 2 }}>
              {tracking.paused ? 'En pausa (receso)' : tracking.enabled ? 'Registrando' : 'Apagado'}
            </p>
            <p className="ap-list-sub">
              {tracking.enabled
                ? tracking.background
                  ? 'Sigue registrando con la pantalla bloqueada.'
                  : 'Solo registra con la app abierta (en el navegador).'
                : 'Actívalo para que tu recorrido se dibuje y logística lo vea.'}
              {tracking.pendingCount > 0 ? ` ${tracking.pendingCount} puntos por subir.` : ''}
            </p>
            {tracking.lastError ? (
              <p className="ap-error is-visible" style={{ marginTop: 6 }}>
                {tracking.lastError}
              </p>
            ) : null}
            {tracking.lastError && tracking.background ? (
              <button
                type="button"
                className="ap-linkbtn"
                style={{ marginTop: 4 }}
                onClick={() => tracking.openSettings()}
              >
                Abrir ajustes de ubicación
              </button>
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

      <div className="ap-statgrid" style={{ marginBottom: 12 }}>
        <div className="ap-stat-card">
          <span className="ap-stat-label">Distancia</span>
          <span className="ap-stat-value">{formatKm(stats.distanceMeters)}</span>
          <span className="ap-stat-sub">Recorrida hoy</span>
        </div>
        <div className="ap-stat-card">
          <span className="ap-stat-label">En ruta</span>
          <span className="ap-stat-value" style={{ fontSize: 22 }}>
            {formatDurationMin(activeMinutes)}
          </span>
          <span className="ap-stat-sub">
            {stats.firstAt ? `Desde ${formatClock(new Date(stats.firstAt).toISOString())}` : 'Sin datos'}
          </span>
        </div>
        <div className="ap-stat-card">
          <span className="ap-stat-label">Visitas</span>
          <span className="ap-stat-value">{visits.length}</span>
          <span className="ap-stat-sub">{visitPins.length} con ubicación</span>
        </div>
        <div className="ap-stat-card">
          <span className="ap-stat-label">Receso</span>
          <span className="ap-stat-value" style={{ fontSize: 22 }}>
            {breakWindow ? formatDurationMin(breakWindow.minutes) : '—'}
          </span>
          <span className="ap-stat-sub">
            {brk.active
              ? 'En curso'
              : brk.today
                ? `${formatClock(brk.today.startedAt)}${brk.today.endedAt ? ` – ${formatClock(brk.today.endedAt)}` : ''}`
                : 'No tomado'}
          </span>
        </div>
      </div>

      <div className="ap-map-card">
        <div ref={mapNode} className="ap-leaflet" aria-label="Mapa de tu recorrido de hoy" />
        {empty ? (
          <p className="ap-list-sub" style={{ padding: 12 }}>
            Todavía no hay puntos hoy.{' '}
            {tracking.enabled
              ? 'Empieza a moverte: se dibujará cada ~35 m.'
              : 'Activa el registro de ubicación para dibujar tu recorrido.'}
          </p>
        ) : null}
      </div>

      {visits.length > 0 ? (
        <>
          <div className="ap-sec-head">
            <p className="ap-sec-title">Visitas de hoy</p>
          </div>
          <div className="ap-list">
            {visits.map((visit, index) => (
              <Link key={visit.id} className="ap-listrow" to={`/clientes/${visit.customerId}`}>
                <span className="ap-time">
                  <strong>{String(index + 1).padStart(2, '0')}</strong>
                  <small>{formatClock(visit.visitedAt)}</small>
                </span>
                <span className="ap-list-main ap-fill">
                  <span className="ap-list-title">{visit.customerName}</span>
                  <span className="ap-list-sub">
                    {visit.checkinLat == null ? 'Sin ubicación de check-in' : 'Con check-in GPS'}
                  </span>
                </span>
                <span className="ap-chev">
                  <Icon name="chevronRight" className="od-icon i-18" />
                </span>
              </Link>
            ))}
          </div>
        </>
      ) : null}
    </section>
  )
}
