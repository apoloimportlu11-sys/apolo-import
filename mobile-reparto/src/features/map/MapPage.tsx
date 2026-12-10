import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../../components/ui/Icon.tsx'
import { RouteTourMap, type TourPin } from '../../components/map/RouteTourMap.tsx'
import { useAuth } from '../../hooks/useAuth.tsx'
import { useGps } from '../../hooks/useGps.tsx'
import { fetchDriverTodayRoute, type DriverRouteStop } from '../../services/delivery.ts'
import {
  fetchDrivingTour,
  formatDistance,
  formatDuration,
  type RoutePath,
} from '../../services/routing.ts'
import { getSupabase } from '../../services/supabase.ts'

function isOpenStop(status: string) {
  return status === 'pendiente' || status === 'en_camino'
}

export function MapPage() {
  const { profile } = useAuth()
  const gps = useGps()
  const [stops, setStops] = useState<DriverRouteStop[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [tourPath, setTourPath] = useState<RoutePath | null>(null)
  const [tourLoading, setTourLoading] = useState(false)

  const load = useCallback(() => {
    const supabase = getSupabase()
    if (!supabase || !profile?.id) return
    let active = true
    fetchDriverTodayRoute(supabase, profile.id)
      .then((route) => {
        if (!active) return
        const next = route?.stops || []
        setStops(next)
        const firstOpen = next.find((s) => isOpenStop(s.status) && s.lat != null)
        setSelectedId(firstOpen?.id || next.find((s) => s.lat != null)?.id || null)
      })
      .catch(() => {
        if (!active) return
        setStops([])
      })
    return () => {
      active = false
    }
  }, [profile?.id])

  useEffect(() => load(), [load])

  const geoStops = useMemo(
    () => stops.filter((s) => s.lat != null && s.lng != null),
    [stops],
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

  const selected = pins.find((p) => p.id === selectedId) || pins[0] || null
  const selectedStop = stops.find((s) => s.id === selected?.id) || null
  const missingStops = stops.filter((s) => s.lat == null || s.lng == null)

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

  return (
    <section className="ap-screen">
      <header className="ap-head">
        <div className="ap-head-row">
          <div>
            <p className="ap-eyebrow">Reparto</p>
            <h1 className="ap-title ap-title-sm">Mapa de ruta</h1>
            <p className="ap-sub">
              {gps.status === 'on' ? 'Tu ubicación en el mapa' : gps.label}
              {tourPath
                ? ` · ${formatDistance(tourPath.distanceMeters)} · ~${formatDuration(tourPath.durationSeconds)}`
                : pins.length
                  ? ` · ${pins.length} paradas`
                  : ''}
            </p>
          </div>
        </div>
      </header>

      {pins.length > 0 ? (
        <RouteTourMap
          pins={pins}
          path={tourPath}
          me={gps.position}
          selectedId={selected?.id || null}
          onSelect={setSelectedId}
        />
      ) : (
        <div className="ap-offline">
          <Icon name="alert" className="od-icon i-16" />
          <span>Sin paradas con coordenadas en tu ruta de hoy.</span>
        </div>
      )}

      <p className="ap-map-note">
        {tourLoading
          ? 'Calculando trazado…'
          : tourPath
            ? tourPath.approximate
              ? 'Línea estimada entre paradas.'
              : 'Recorrido de conducción en el orden de tus paradas.'
            : 'Activa GPS para trazar desde dónde estás.'}
      </p>

      {selected && selectedStop ? (
        <article className="ap-map-sheet ap-map-sheet-static">
          <div className="ap-map-sheet-head">
            <div>
              <p className="ap-map-sheet-title">
                #{selected.sequence} · {selected.name}
              </p>
              <p className="ap-map-sheet-sub">
                {[selectedStop.address, selectedStop.city].filter(Boolean).join(' · ') ||
                  selectedStop.orderCode ||
                  'Parada'}
              </p>
            </div>
          </div>
          <div className="ap-map-actions" style={{ gridTemplateColumns: '1fr 1fr' }}>
            <Link
              className="ap-btn ap-btn-primary ap-btn-sm"
              to={`/mapa/navegar?lat=${selected.lat}&lng=${selected.lng}&label=${encodeURIComponent(selected.name)}`}
            >
              <Icon name="navigation" className="od-icon i-16" /> Navegar
            </Link>
            <Link className="ap-btn ap-btn-primary ap-btn-sm" to={`/parada/${selected.id}`}>
              <Icon name="check" className="od-icon i-16" /> Abrir parada
            </Link>
            <a
              className="ap-btn ap-btn-secondary ap-btn-sm"
              href={`https://www.google.com/maps/dir/?api=1&destination=${selected.lat},${selected.lng}&travelmode=driving`}
              target="_blank"
              rel="noreferrer"
              style={{ gridColumn: '1 / -1' }}
            >
              Abrir en Google Maps
            </a>
          </div>
        </article>
      ) : null}

      {missingStops.length > 0 ? (
        <div className="ap-list" style={{ marginTop: 12 }}>
          <p className="ap-eyebrow">Paradas sin GPS</p>
          {missingStops.map((stop) => (
            <Link key={stop.id} className="ap-listrow" to={`/parada/${stop.id}`}>
              <span className="ap-time">
                <strong>{stop.sequence}</strong>
                <small>STOP</small>
              </span>
              <span className="ap-list-main" style={{ flex: 1, minWidth: 0 }}>
                <span className="ap-list-title">{stop.clientName}</span>
                <span className="ap-list-sub">{stop.city || 'Sin coordenadas'}</span>
              </span>
            </Link>
          ))}
        </div>
      ) : null}
    </section>
  )
}
