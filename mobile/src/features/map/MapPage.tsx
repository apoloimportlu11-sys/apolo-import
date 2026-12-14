import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Icon } from '../../components/ui/Icon.tsx'
import { createBaseMap, type BaseMap } from '../../components/map/baseMap.ts'
import { formatClock, formatDurationMin } from '../../components/break/format.ts'
import { useAuth } from '../../hooks/useAuth.tsx'
import { useBreak } from '../../hooks/useBreak.tsx'
import { useGps } from '../../hooks/useGps.tsx'
import { usePortfolio } from '../../hooks/usePortfolio.tsx'
import { useTracking } from '../../hooks/useTracking.tsx'
import { fetchTodayRoute, type RouteStop } from '../../services/fieldRoute.ts'
import {
  fetchSellerCoverageZones,
  latLngsFromGeoJson,
  type SellerCoverageZone,
} from '../../services/coverageZones.ts'
import { getSupabase } from '../../services/supabase.ts'
import { fetchSellerVisits, type MobileVisit } from '../../services/visits.ts'
import {
  computeTrailStats,
  fetchTodayTrail,
  formatKm,
  type TrailPoint,
} from '../../services/trail.ts'

type MapPin = {
  id: string
  name: string
  address: string
  lat: number
  lng: number
  kind: 'parada' | 'cartera'
  sequence?: number
}

type LayerKey = 'zonas' | 'locales' | 'ruta' | 'recorrido' | 'visitas'

const LAYER_LABEL: Record<LayerKey, string> = {
  zonas: 'Cobertura',
  locales: 'Locales',
  ruta: 'Ruta de hoy',
  recorrido: 'Mi recorrido',
  visitas: 'Visitas',
}

const DEFAULT_CENTER: L.LatLngExpression = [-12.0686, -75.2103]
const TRAIL_REFRESH_MS = 30_000

function dot(color: string, label: string) {
  return L.divIcon({
    className: '',
    html: `<span style="display:grid;place-items:center;width:26px;height:26px;border-radius:50%;background:${color};color:#fff;font:700 11px system-ui;border:2px solid #fff;box-shadow:0 1px 4px rgba(0,0,0,.4)">${label}</span>`,
    iconSize: [26, 26],
    iconAnchor: [13, 13],
  })
}

export function MapPage() {
  const { profile } = useAuth()
  const gps = useGps()
  const tracking = useTracking()
  const brk = useBreak()
  const { customers } = usePortfolio()
  const [params] = useSearchParams()
  const focusCliente = params.get('cliente')
  const [stops, setStops] = useState<RouteStop[]>([])
  const [coverageZones, setCoverageZones] = useState<SellerCoverageZone[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(focusCliente)
  const [trail, setTrail] = useState<TrailPoint[]>([])
  const [visits, setVisits] = useState<MobileVisit[]>([])
  const [trailUpdatedAt, setTrailUpdatedAt] = useState<number | null>(null)
  const [layers, setLayers] = useState<Record<LayerKey, boolean>>({
    zonas: true,
    locales: true,
    ruta: true,
    recorrido: true,
    visitas: true,
  })

  const mapNode = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const baseRef = useRef<BaseMap | null>(null)
  const groupsRef = useRef<Record<LayerKey, L.LayerGroup> | null>(null)
  const meMarkerRef = useRef<L.Marker | null>(null)
  const meCircleRef = useRef<L.Circle | null>(null)
  const fitKeyRef = useRef('')
  const focusedIdRef = useRef<string | null>(null)
  const centeredOnMeRef = useRef(false)

  useEffect(() => {
    if (focusCliente) setSelectedId(focusCliente)
  }, [focusCliente])

  useEffect(() => {
    const supabase = getSupabase()
    if (!supabase || !profile?.id) return
    let active = true
    Promise.all([
      fetchTodayRoute(supabase, profile.id),
      fetchSellerCoverageZones(supabase, profile.id),
    ])
      .then(([route, zones]) => {
        if (!active) return
        setStops(route?.stops || [])
        setCoverageZones(zones)
      })
      .catch(() => {
        if (!active) return
        setStops([])
        setCoverageZones([])
      })
    return () => {
      active = false
    }
  }, [profile?.id])

  const loadTrail = useCallback(async () => {
    const supabase = getSupabase()
    if (!supabase || !profile?.id) return
    const [points, todayVisits] = await Promise.all([
      fetchTodayTrail(supabase, profile.id).catch(() => [] as TrailPoint[]),
      fetchSellerVisits(supabase, profile.id, { todayOnly: true, limit: 80 }).catch(
        () => [] as MobileVisit[],
      ),
    ])
    setTrail(points)
    setVisits([...todayVisits].sort((a, b) => a.visitedAt.localeCompare(b.visitedAt)))
    setTrailUpdatedAt(Date.now())
  }, [profile?.id])

  useEffect(() => {
    void loadTrail()
    const timer = window.setInterval(() => void loadTrail(), TRAIL_REFRESH_MS)
    const onFocus = () => void loadTrail()
    window.addEventListener('focus', onFocus)
    return () => {
      window.clearInterval(timer)
      window.removeEventListener('focus', onFocus)
    }
  }, [loadTrail])

  useEffect(() => {
    if (tracking.sentCount > 0) void loadTrail()
  }, [tracking.sentCount, loadTrail])

  const pins = useMemo(() => {
    // Solo cartera/ruta asignada — nunca todos los locales de la cobertura.
    const byId = new Map(customers.map((customer) => [customer.id, customer]))
    const listed: MapPin[] = []
    const seen = new Set<string>()
    for (const stop of stops) {
      const customer = byId.get(stop.customerId)
      if (customer?.lat == null || customer.lng == null) continue
      seen.add(stop.customerId)
      listed.push({
        id: stop.customerId,
        name: customer.tradeName,
        address: customer.address || stop.address,
        lat: customer.lat,
        lng: customer.lng,
        kind: 'parada',
        sequence: stop.sequence,
      })
    }
    for (const customer of customers) {
      if (seen.has(customer.id) || customer.lat == null || customer.lng == null) continue
      listed.push({
        id: customer.id,
        name: customer.tradeName,
        address: customer.address || customer.zone,
        lat: customer.lat,
        lng: customer.lng,
        kind: 'cartera',
      })
    }
    return listed
  }, [customers, stops])

  const missingStops = stops.filter((stop) => !pins.some((pin) => pin.id === stop.customerId))
  const selected =
    pins.find((pin) => pin.id === selectedId) ??
    (focusCliente ? pins.find((pin) => pin.id === focusCliente) : null) ??
    pins[0] ??
    null
  const coverageLabel =
    coverageZones.length === 0
      ? null
      : coverageZones.length === 1
        ? coverageZones[0].name
        : `${coverageZones.length} zonas`

  const stats = useMemo(() => computeTrailStats(trail), [trail])
  const visitPins = useMemo(
    () => visits.filter((v) => v.checkinLat != null && v.checkinLng != null),
    [visits],
  )
  const breakMinutes = useMemo(() => {
    const b = brk.active ?? brk.today
    if (!b) return null
    const start = new Date(b.startedAt).getTime()
    const end = b.endedAt ? new Date(b.endedAt).getTime() : new Date(b.plannedEndAt).getTime()
    return Math.max(0, Math.round((Math.min(end, Date.now()) - start) / 60000))
  }, [brk.active, brk.today])
  const activeMinutes = useMemo(() => {
    if (stats.firstAt == null || stats.lastAt == null) return 0
    const total = Math.round((stats.lastAt - stats.firstAt) / 60000)
    return Math.max(0, total - (breakMinutes ?? 0))
  }, [stats.firstAt, stats.lastAt, breakMinutes])
  const visitedStops = stops.filter((s) => s.status === 'visitado').length

  // Mapa base: se crea una sola vez, con un grupo de capas por tipo.
  useEffect(() => {
    const node = mapNode.current
    if (!node) return
    const base = createBaseMap(node, { center: DEFAULT_CENTER, zoom: 13 })
    baseRef.current = base
    mapRef.current = base.map
    groupsRef.current = {
      zonas: L.layerGroup(),
      locales: L.layerGroup(),
      ruta: L.layerGroup(),
      recorrido: L.layerGroup(),
      visitas: L.layerGroup(),
    }
    // Orden de apilado: cobertura abajo, tu recorrido y visitas arriba.
    groupsRef.current.zonas.addTo(base.map)
    groupsRef.current.ruta.addTo(base.map)
    groupsRef.current.recorrido.addTo(base.map)
    groupsRef.current.locales.addTo(base.map)
    groupsRef.current.visitas.addTo(base.map)
    return () => {
      base.destroy()
      baseRef.current = null
      mapRef.current = null
      groupsRef.current = null
      meMarkerRef.current = null
      meCircleRef.current = null
      fitKeyRef.current = ''
    }
  }, [])

  // Mostrar / ocultar capas según los botones.
  useEffect(() => {
    const map = mapRef.current
    const groups = groupsRef.current
    if (!map || !groups) return
    for (const key of Object.keys(groups) as LayerKey[]) {
      const group = groups[key]
      if (layers[key]) {
        if (!map.hasLayer(group)) group.addTo(map)
      } else if (map.hasLayer(group)) {
        map.removeLayer(group)
      }
    }
  }, [layers])

  // Zonas de cobertura.
  useEffect(() => {
    const group = groupsRef.current?.zonas
    if (!group) return
    group.clearLayers()
    for (const zone of coverageZones) {
      const pts = latLngsFromGeoJson(zone.geojson)
      if (pts.length < 3) continue
      L.polygon(
        pts.map((p) => [p.lat, p.lng] as L.LatLngExpression),
        {
          color: '#0B3A66',
          weight: 2,
          fillColor: '#0B3A66',
          fillOpacity: 0.12,
          interactive: false,
        },
      )
        .bindTooltip(`Cobertura · ${zone.name}`, { sticky: true })
        .addTo(group)
    }
  }, [coverageZones])

  // Locales de cartera + línea punteada de la ruta de hoy.
  useEffect(() => {
    const groups = groupsRef.current
    if (!groups) return
    groups.locales.clearLayers()
    groups.ruta.clearLayers()
    for (const pin of pins) {
      L.marker([pin.lat, pin.lng], {
        icon: L.divIcon({
          className: '',
          html: `<span class="ap-leaflet-pin${pin.kind === 'parada' ? ' is-stop' : ''}">${pin.sequence ?? ''}</span>`,
          iconSize: [32, 32],
          iconAnchor: [16, 16],
        }),
      })
        .on('click', () => setSelectedId(pin.id))
        .addTo(groups.locales)
    }
    const ordered = pins
      .filter((p) => p.kind === 'parada')
      .sort((a, b) => (a.sequence ?? 0) - (b.sequence ?? 0))
    if (ordered.length >= 2) {
      L.polyline(
        ordered.map((p) => [p.lat, p.lng] as L.LatLngTuple),
        { color: '#C90012', weight: 3, opacity: 0.6, dashArray: '6 8', interactive: false },
      ).addTo(groups.ruta)
    }
  }, [pins])

  // Tu recorrido de hoy.
  useEffect(() => {
    const group = groupsRef.current?.recorrido
    if (!group) return
    group.clearLayers()
    if (trail.length === 0) return
    const latlngs = trail.map((p) => [p.lat, p.lng] as L.LatLngTuple)
    L.polyline(latlngs, { color: '#E11D2E', weight: 5, opacity: 0.85, lineJoin: 'round' }).addTo(group)
    L.marker(latlngs[0], { icon: dot('#16A34A', 'I'), zIndexOffset: 300 })
      .bindPopup(`Inicio · ${formatClock(new Date(trail[0].at).toISOString())}`)
      .addTo(group)
    const last = trail[trail.length - 1]
    L.marker([last.lat, last.lng], { icon: dot('#171A20', 'F'), zIndexOffset: 300 })
      .bindPopup(`Último punto · ${formatClock(new Date(last.at).toISOString())}`)
      .addTo(group)
  }, [trail])

  // Check-ins de las visitas de hoy.
  useEffect(() => {
    const group = groupsRef.current?.visitas
    if (!group) return
    group.clearLayers()
    visitPins.forEach((visit, index) => {
      L.marker([visit.checkinLat as number, visit.checkinLng as number], {
        icon: dot('#2563EB', String(index + 1)),
        zIndexOffset: 400,
      })
        .bindPopup(`${visit.customerName} · ${formatClock(visit.visitedAt)}`)
        .addTo(group)
    })
  }, [visitPins])

  // Encuadre: solo cuando cambian zonas/locales y la persona aún no movió el mapa.
  useEffect(() => {
    const base = baseRef.current
    const map = mapRef.current
    if (!base || !map) return
    const bounds = L.latLngBounds([])
    for (const zone of coverageZones) {
      for (const pt of latLngsFromGeoJson(zone.geojson)) bounds.extend([pt.lat, pt.lng])
    }
    for (const pin of pins) bounds.extend([pin.lat, pin.lng])
    if (!bounds.isValid()) return
    const fitKey = `${coverageZones.map((z) => z.id).join(',')}|${pins.map((p) => p.id).join(',')}`
    if (fitKey === fitKeyRef.current) return
    fitKeyRef.current = fitKey
    if (base.hasUserMoved()) return
    if (pins.length === 1 && coverageZones.length === 0) {
      map.setView(bounds.getCenter(), 15)
    } else {
      map.fitBounds(bounds, { padding: [28, 28], maxZoom: 16 })
    }
  }, [pins, coverageZones])

  // Ir a un local solo cuando lo eliges (sin alejar el zoom que ya tienes).
  useEffect(() => {
    const map = mapRef.current
    if (!map || !selectedId || focusedIdRef.current === selectedId) return
    const focusPin = pins.find((p) => p.id === selectedId)
    if (!focusPin) return
    focusedIdRef.current = selectedId
    map.setView([focusPin.lat, focusPin.lng], Math.max(map.getZoom(), 16))
  }, [selectedId, pins])

  // Tu posición: mueve el punto y el círculo de precisión, jamás el zoom.
  useEffect(() => {
    const base = baseRef.current
    const map = mapRef.current
    if (!base || !map || !gps.position) return
    const ll: L.LatLngTuple = [gps.position.lat, gps.position.lng]
    const radius = Math.max(5, Math.min(gps.position.accuracy || 0, 200))
    if (meMarkerRef.current && meCircleRef.current) {
      meMarkerRef.current.setLatLng(ll)
      meCircleRef.current.setLatLng(ll).setRadius(radius)
    } else {
      meCircleRef.current = L.circle(ll, {
        radius,
        color: '#27549b',
        weight: 1,
        fillColor: '#27549b',
        fillOpacity: 0.12,
        interactive: false,
      }).addTo(map)
      meMarkerRef.current = L.marker(ll, {
        icon: L.divIcon({
          className: '',
          html: '<span class="ap-leaflet-pin is-me"></span>',
          iconSize: [18, 18],
          iconAnchor: [9, 9],
        }),
        zIndexOffset: 700,
        interactive: false,
      }).addTo(map)
    }
    if (
      !centeredOnMeRef.current &&
      pins.length === 0 &&
      coverageZones.length === 0 &&
      !base.hasUserMoved()
    ) {
      centeredOnMeRef.current = true
      map.setView(ll, 15)
    }
  }, [gps.position, pins.length, coverageZones.length])

  const toggleLayer = (key: LayerKey) => setLayers((prev) => ({ ...prev, [key]: !prev[key] }))

  const centerOnMe = () => {
    const map = mapRef.current
    if (!map || !gps.position) return
    map.setView([gps.position.lat, gps.position.lng], Math.max(map.getZoom(), 16))
  }

  const fitAll = () => {
    const map = mapRef.current
    if (!map) return
    const bounds = L.latLngBounds([])
    if (layers.zonas) {
      for (const zone of coverageZones) {
        for (const pt of latLngsFromGeoJson(zone.geojson)) bounds.extend([pt.lat, pt.lng])
      }
    }
    if (layers.locales) for (const pin of pins) bounds.extend([pin.lat, pin.lng])
    if (layers.recorrido) for (const p of trail) bounds.extend([p.lat, p.lng])
    if (layers.visitas) {
      for (const v of visitPins) bounds.extend([v.checkinLat as number, v.checkinLng as number])
    }
    if (gps.position) bounds.extend([gps.position.lat, gps.position.lng])
    if (bounds.isValid()) map.fitBounds(bounds, { padding: [28, 28], maxZoom: 17 })
  }

  const layerCount: Record<LayerKey, number> = {
    zonas: coverageZones.length,
    locales: pins.length,
    ruta: stops.length,
    recorrido: trail.length,
    visitas: visitPins.length,
  }

  return (
    <section className="ap-screen">
      <header className="ap-head">
        <div className="ap-head-row">
          <div>
            <p className="ap-eyebrow">Hoy</p>
            <h1 className="ap-title">Mapa</h1>
            <p className="ap-sub">
              {gps.status === 'on' ? 'Tu ubicación está en el mapa' : gps.label}
              {coverageLabel ? ` · cobertura ${coverageLabel}` : ''}
              {pins.length > 0 ? ` · ${pins.length} de tu cartera` : ''}
            </p>
          </div>
        </div>
      </header>

      <div className="ap-map-card">
        <div ref={mapNode} className="ap-leaflet" aria-label="Mapa de tu jornada" />
        <div
          style={{
            position: 'absolute',
            right: 10,
            bottom: 10,
            zIndex: 500,
            display: 'grid',
            gap: 8,
          }}
        >
          <button
            type="button"
            className="ap-iconbtn"
            aria-label="Centrar en mi ubicación"
            disabled={!gps.position}
            onClick={centerOnMe}
            style={{ background: 'var(--ap-surface)', boxShadow: 'var(--ap-shadow)' }}
          >
            <Icon name="navigation" className="od-icon i-18" />
          </button>
          <button
            type="button"
            className="ap-iconbtn"
            aria-label="Ver todo"
            onClick={fitAll}
            style={{ background: 'var(--ap-surface)', boxShadow: 'var(--ap-shadow)' }}
          >
            <Icon name="map" className="od-icon i-18" />
          </button>
        </div>
      </div>

      <div
        style={{ display: 'flex', gap: 8, overflowX: 'auto', padding: '10px 2px 4px' }}
        role="group"
        aria-label="Capas del mapa"
      >
        {(Object.keys(LAYER_LABEL) as LayerKey[]).map((key) => (
          <button
            key={key}
            type="button"
            className={`ap-filter${layers[key] ? ' is-active' : ''}`}
            aria-pressed={layers[key]}
            onClick={() => toggleLayer(key)}
          >
            {LAYER_LABEL[key]}
            {layerCount[key] > 0 ? ` · ${layerCount[key]}` : ''}
          </button>
        ))}
      </div>

      {coverageZones.length > 0 ? (
        <p className="ap-map-note">
          El área sombreada es tu cobertura ({coverageZones.map((z) => z.name).join(', ')}). Los pines
          son solo establecimientos asignados — no todos los locales del área.
        </p>
      ) : null}

      <div className="ap-card ap-pad" style={{ margin: '12px 0' }}>
        <div className="ap-head-row" style={{ alignItems: 'center' }}>
          <div style={{ minWidth: 0, flex: 1 }}>
            <p className="ap-eyebrow">Seguimiento en jornada</p>
            <p className="ap-list-title" style={{ marginTop: 2 }}>
              {tracking.paused
                ? 'En pausa (receso)'
                : tracking.enabled
                  ? 'Registrando tu recorrido'
                  : 'Compartir ubicación'}
            </p>
            <p className="ap-list-sub">
              {tracking.paused
                ? 'En pausa durante tu receso. Se reanuda al terminarlo.'
                : tracking.enabled
                  ? tracking.background
                    ? 'Sigue registrando con la pantalla bloqueada.'
                    : 'Solo registra con la app abierta (en el navegador).'
                  : 'Apagado. Logística no ve tu recorrido hasta que lo actives.'}
              {tracking.enabled && tracking.pendingCount > 0
                ? ` ${tracking.pendingCount} puntos por subir.`
                : ''}
              {trailUpdatedAt
                ? ` · actualizado ${formatClock(new Date(trailUpdatedAt).toISOString())}`
                : ''}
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
          <span className="ap-stat-label">Paradas</span>
          <span className="ap-stat-value">
            {visitedStops}
            <span style={{ fontSize: 15, fontWeight: 700, color: 'var(--ap-muted)' }}>/{stops.length}</span>
          </span>
          <span className="ap-stat-sub">{visits.length} visita{visits.length === 1 ? '' : 's'} hoy</span>
        </div>
        <div className="ap-stat-card">
          <span className="ap-stat-label">Receso</span>
          <span className="ap-stat-value" style={{ fontSize: 22 }}>
            {breakMinutes != null ? formatDurationMin(breakMinutes) : '—'}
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

      {selected ? (
        <article className="ap-map-sheet ap-map-sheet-static">
          <div className="ap-map-sheet-head">
            <div>
              <p className="ap-map-sheet-title">{selected.name}</p>
              <p className="ap-map-sheet-sub">{selected.address || 'Sin dirección'}</p>
            </div>
          </div>
          <div className="ap-map-actions" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <Link
              className="ap-btn ap-btn-primary ap-btn-sm"
              to={`/mapa/navegar?cliente=${encodeURIComponent(selected.id)}`}
            >
              <Icon name="navigation" className="od-icon i-16" /> Navegar
            </Link>
            <Link
              className="ap-btn ap-btn-primary ap-btn-sm"
              to={`/visitas/nueva?cliente=${encodeURIComponent(selected.id)}`}
            >
              <Icon name="check" className="od-icon i-16" /> Registrar
            </Link>
            <Link className="ap-btn ap-btn-secondary ap-btn-sm" to={`/clientes/${selected.id}`}>
              Ver ficha
            </Link>
            <a
              className="ap-btn ap-btn-secondary ap-btn-sm"
              href={`https://www.google.com/maps/dir/?api=1&destination=${selected.lat},${selected.lng}&travelmode=driving`}
              target="_blank"
              rel="noreferrer"
            >
              Google Maps
            </a>
          </div>
        </article>
      ) : (
        <div className="ap-offline">
          <Icon name="alert" className="od-icon i-16" />
          <span>
            {coverageZones.length > 0
              ? 'Ves tu zona de cobertura. Aún no hay locales de tu cartera con GPS.'
              : 'Tu GPS está en el mapa. Aún no hay locales de tu cartera con coordenadas.'}
          </span>
        </div>
      )}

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

      {missingStops.length > 0 ? (
        <div className="ap-list">
          <p className="ap-eyebrow">Paradas sin GPS</p>
          {missingStops.map((stop) => (
            <Link key={stop.id} className="ap-listrow" to={`/clientes/${stop.customerId}`}>
              <span className="ap-time">
                <strong>{stop.sequence}</strong>
                <small>STOP</small>
              </span>
              <span className="ap-list-main" style={{ flex: 1, minWidth: 0 }}>
                <span className="ap-list-title">{stop.name}</span>
                <span className="ap-list-sub">{stop.address || 'Sin coordenadas'}</span>
              </span>
            </Link>
          ))}
        </div>
      ) : null}
    </section>
  )
}
