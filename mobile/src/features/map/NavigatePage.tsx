import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Icon } from '../../components/ui/Icon.tsx'
import { createBaseMap, type BaseMap } from '../../components/map/baseMap.ts'
import { haversineMeters } from '../../services/geo.ts'
import { useGps } from '../../hooks/useGps.tsx'
import { usePortfolio } from '../../hooks/usePortfolio.tsx'
import {
  fetchDrivingRoute,
  formatDistance,
  formatDuration,
  googleMapsDirUrl,
  type RoutePath,
} from '../../services/routing.ts'

const DEFAULT_CENTER: L.LatLngExpression = [-12.0686, -75.2103]

export function NavigatePage() {
  const [params] = useSearchParams()
  const navigate = useNavigate()
  const gps = useGps()
  const { customers } = usePortfolio()
  const customerId = params.get('cliente') || ''
  const customer = useMemo(
    () => customers.find((c) => c.id === customerId) || null,
    [customers, customerId],
  )

  const mapNode = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const routeLayerRef = useRef<L.LayerGroup | null>(null)
  const baseRef = useRef<BaseMap | null>(null)
  const meMarkerRef = useRef<L.Marker | null>(null)
  const fittedKeyRef = useRef('')
  const abortRef = useRef<AbortController | null>(null)
  const routeOriginRef = useRef<{ lat: number; lng: number; destKey: string } | null>(null)

  const [path, setPath] = useState<RoutePath | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const dest =
    customer?.lat != null && customer?.lng != null
      ? { lat: customer.lat, lng: customer.lng }
      : null

  useEffect(() => {
    const node = mapNode.current
    if (!node) return
    const base = createBaseMap(node, { center: DEFAULT_CENTER, zoom: 14 })
    baseRef.current = base
    mapRef.current = base.map
    routeLayerRef.current = L.layerGroup().addTo(base.map)
    return () => {
      base.destroy()
      baseRef.current = null
      mapRef.current = null
      routeLayerRef.current = null
      meMarkerRef.current = null
      fittedKeyRef.current = ''
    }
  }, [])

  const destKey = dest ? `${dest.lat},${dest.lng}` : ''
  const gpsLat = gps.position?.lat
  const gpsLng = gps.position?.lng

  // La ruta solo se recalcula si cambia el destino o te alejaste >60 m del punto de partida
  // anterior (antes se recalculaba con cada lectura del GPS y el mapa se reiniciaba).
  useEffect(() => {
    if (!dest) {
      setLoading(false)
      setError(customer ? 'Este local no tiene GPS.' : 'Falta el local de destino.')
      setPath(null)
      return
    }
    if (gpsLat == null || gpsLng == null) {
      setLoading(true)
      setError(null)
      return
    }
    const origin = { lat: gpsLat, lng: gpsLng }
    const last = routeOriginRef.current
    if (last && last.destKey === destKey && haversineMeters(last, origin) < 60) return

    routeOriginRef.current = { ...origin, destKey }
    abortRef.current?.abort()
    const ac = new AbortController()
    abortRef.current = ac
    setLoading(true)
    setError(null)
    void fetchDrivingRoute(origin, dest, ac.signal)
      .then((next) => {
        if (ac.signal.aborted) return
        setPath(next)
        setLoading(false)
      })
      .catch((err) => {
        if (ac.signal.aborted) return
        routeOriginRef.current = null
        setError(err instanceof Error ? err.message : 'No se pudo calcular la ruta.')
        setPath(null)
        setLoading(false)
      })
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [destKey, gpsLat, gpsLng, customer])

  useEffect(() => () => abortRef.current?.abort(), [])

  // Destino y línea de ruta. Solo se encuadra la primera vez que llega la ruta de ese destino.
  useEffect(() => {
    const base = baseRef.current
    const map = mapRef.current
    const layer = routeLayerRef.current
    if (!base || !map || !layer) return
    layer.clearLayers()
    const bounds = L.latLngBounds([])

    if (dest) {
      L.marker([dest.lat, dest.lng], {
        icon: L.divIcon({
          className: '',
          html: '<span class="ap-leaflet-pin is-stop">★</span>',
          iconSize: [32, 32],
          iconAnchor: [16, 16],
        }),
        zIndexOffset: 500,
      }).addTo(layer)
      bounds.extend([dest.lat, dest.lng])
    }

    if (path?.points?.length) {
      const latlngs = path.points.map((p) => [p.lat, p.lng] as L.LatLngExpression)
      L.polyline(latlngs, {
        color: '#C90012',
        weight: 5,
        opacity: 0.92,
        lineJoin: 'round',
        lineCap: 'round',
      }).addTo(layer)
      for (const p of path.points) bounds.extend([p.lat, p.lng])
    }
    if (gpsLat != null && gpsLng != null) bounds.extend([gpsLat, gpsLng])

    const key = `${destKey}|${path ? 'ruta' : 'sin'}`
    if (bounds.isValid() && fittedKeyRef.current !== key && !base.hasUserMoved()) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 17 })
      fittedKeyRef.current = key
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path, destKey])

  // Tu posición: solo mueve el punto, no el zoom.
  useEffect(() => {
    const map = mapRef.current
    if (!map || gpsLat == null || gpsLng == null) return
    const ll: L.LatLngTuple = [gpsLat, gpsLng]
    if (meMarkerRef.current) {
      meMarkerRef.current.setLatLng(ll)
      return
    }
    meMarkerRef.current = L.marker(ll, {
      icon: L.divIcon({
        className: '',
        html: '<span class="ap-leaflet-pin is-me"></span>',
        iconSize: [18, 18],
        iconAnchor: [9, 9],
      }),
      zIndexOffset: 600,
      interactive: false,
    }).addTo(map)
  }, [gpsLat, gpsLng])
  const mapsUrl = dest ? googleMapsDirUrl(dest, gps.position) : null

  return (
    <section className="ap-screen">
      <header className="ap-head">
        <div className="ap-head-row">
          <div style={{ minWidth: 0, flex: 1 }}>
            <p className="ap-eyebrow">Navegación in-app</p>
            <h1 className="ap-title" style={{ fontSize: 22 }}>
              {customer?.tradeName || 'Destino'}
            </h1>
            <p className="ap-sub">
              {loading
                ? gps.position
                  ? 'Buscando la ruta más corta…'
                  : 'Esperando tu GPS…'
                : path
                  ? `Más corta · ${formatDistance(path.distanceMeters)} · ~${formatDuration(path.durationSeconds)}${
                      path.approximate ? ' (estimado)' : ''
                    }`
                  : gps.label}
            </p>
          </div>
          <button
            type="button"
            className="ap-iconbtn"
            aria-label="Volver"
            onClick={() => navigate(-1)}
          >
            <Icon name="chevronLeft" className="od-icon i-20" />
          </button>
        </div>
      </header>

      <div className="ap-map-card ap-map-card-nav">
        <div ref={mapNode} className="ap-leaflet ap-leaflet-nav" />
      </div>

      {error ? <p className="ap-error is-visible">{error}</p> : null}

      {path?.approximate && !error ? (
        <p className="ap-map-note">
          No hubo red de calles disponible; se muestra línea recta hasta el local.
        </p>
      ) : (
        <p className="ap-map-note">
          Recorrido dentro de la app. Tu posición se actualiza con el GPS.
        </p>
      )}

      <article className="ap-map-sheet ap-map-sheet-static">
        <div className="ap-map-sheet-head">
          <div>
            <p className="ap-map-sheet-title">{customer?.tradeName || 'Parada'}</p>
            <p className="ap-map-sheet-sub">
              {customer?.address || customer?.zone || 'Sin dirección'}
            </p>
          </div>
        </div>
        <div className="ap-map-meta">
          <span>
            <Icon name="navigation" className="od-icon i-14" />
            Distancia {path ? formatDistance(path.distanceMeters) : '—'}
          </span>
          <span>
            <Icon name="clock" className="od-icon i-14" />
            Tiempo ~{path ? formatDuration(path.durationSeconds) : '—'}
          </span>
        </div>
        <p className="ap-map-sheet-sub" style={{ marginTop: 8 }}>
          {path?.approximate
            ? 'Estimación en línea recta (sin red de calles).'
            : 'Ruta más corta entre alternativas OSRM · conducción.'}
        </p>
        <div className="ap-map-actions" style={{ gridTemplateColumns: '1fr' }}>
          {customerId ? (
            <Link
              className="ap-btn ap-btn-primary ap-btn-sm"
              to={`/visitas/nueva?cliente=${encodeURIComponent(customerId)}`}
            >
              Registrar visita
            </Link>
          ) : null}
          {mapsUrl ? (
            <a
              className="ap-btn ap-btn-secondary ap-btn-sm"
              href={mapsUrl}
              target="_blank"
              rel="noreferrer"
            >
              Abrir en Google Maps
            </a>
          ) : null}
          <Link className="ap-btn ap-btn-secondary ap-btn-sm" to="/mapa">
            Volver al mapa
          </Link>
        </div>
      </article>
    </section>
  )
}
