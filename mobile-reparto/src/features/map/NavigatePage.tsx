import { useEffect, useRef, useState } from 'react'
import { Link, useNavigate, useSearchParams } from 'react-router-dom'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Icon } from '../../components/ui/Icon.tsx'
import { useGps } from '../../hooks/useGps.tsx'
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
  const label = params.get('label') || 'Destino'
  const lat = Number(params.get('lat'))
  const lng = Number(params.get('lng'))
  const dest =
    Number.isFinite(lat) && Number.isFinite(lng) ? { lat, lng } : null

  const mapNode = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const routeLayerRef = useRef<L.LayerGroup | null>(null)

  const [path, setPath] = useState<RoutePath | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  useEffect(() => {
    const node = mapNode.current
    if (!node) return
    const map = L.map(node, { zoomControl: true }).setView(DEFAULT_CENTER, 14)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map)
    mapRef.current = map
    routeLayerRef.current = L.layerGroup().addTo(map)
    const onResize = () => map.invalidateSize()
    window.addEventListener('resize', onResize)
    requestAnimationFrame(onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      map.remove()
      mapRef.current = null
      routeLayerRef.current = null
    }
  }, [])

  useEffect(() => {
    if (!dest) {
      setLoading(false)
      setError('Faltan coordenadas de destino.')
      setPath(null)
      return
    }
    if (!gps.position) {
      setLoading(true)
      setError(null)
      return
    }

    const ac = new AbortController()
    setLoading(true)
    setError(null)
    void fetchDrivingRoute(gps.position, dest, ac.signal)
      .then((next) => {
        setPath(next)
        setLoading(false)
      })
      .catch((err) => {
        if (ac.signal.aborted) return
        setError(err instanceof Error ? err.message : 'No se pudo calcular la ruta.')
        setPath(null)
        setLoading(false)
      })
    return () => ac.abort()
  }, [dest?.lat, dest?.lng, gps.position?.lat, gps.position?.lng])

  useEffect(() => {
    const map = mapRef.current
    const layer = routeLayerRef.current
    if (!map || !layer) return
    layer.clearLayers()
    const bounds = L.latLngBounds([])

    if (gps.position) {
      L.marker([gps.position.lat, gps.position.lng], {
        icon: L.divIcon({
          className: '',
          html: '<span class="ap-leaflet-pin is-me"></span>',
          iconSize: [18, 18],
          iconAnchor: [9, 9],
        }),
        zIndexOffset: 600,
      }).addTo(layer)
      bounds.extend([gps.position.lat, gps.position.lng])
    }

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

    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 17 })
    }
    map.invalidateSize()
  }, [path, gps.position, dest])

  const mapsUrl = dest ? googleMapsDirUrl(dest, gps.position) : null

  return (
    <section className="ap-screen">
      <header className="ap-head">
        <div className="ap-head-row">
          <div style={{ minWidth: 0, flex: 1 }}>
            <p className="ap-eyebrow">Navegación</p>
            <h1 className="ap-title" style={{ fontSize: 22 }}>
              {label}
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

      <article className="ap-map-sheet ap-map-sheet-static">
        <div className="ap-map-sheet-head">
          <div>
            <p className="ap-map-sheet-title">{label}</p>
            <p className="ap-map-sheet-sub">
              Distancia {path ? formatDistance(path.distanceMeters) : '—'} · Tiempo ~
              {path ? formatDuration(path.durationSeconds) : '—'}
            </p>
          </div>
        </div>
        <div className="ap-map-actions" style={{ gridTemplateColumns: '1fr' }}>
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
