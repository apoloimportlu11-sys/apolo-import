import { useEffect, useMemo, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Icon } from '../../components/ui/Icon.tsx'
import { useAuth } from '../../hooks/useAuth.tsx'
import { useGps } from '../../hooks/useGps.tsx'
import { usePortfolio } from '../../hooks/usePortfolio.tsx'
import { fetchTodayRoute, type RouteStop } from '../../services/fieldRoute.ts'
import { getSupabase } from '../../services/supabase.ts'

type MapPin = {
  id: string
  name: string
  address: string
  lat: number
  lng: number
  kind: 'parada' | 'cartera'
  sequence?: number
}

export function MapPage() {
  const { profile } = useAuth()
  const gps = useGps()
  const { customers } = usePortfolio()
  const [stops, setStops] = useState<RouteStop[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const mapNode = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)

  useEffect(() => {
    const supabase = getSupabase()
    if (!supabase || !profile?.id) return
    let active = true
    fetchTodayRoute(supabase, profile.id)
      .then((route) => {
        if (active) setStops(route?.stops || [])
      })
      .catch(() => {
        if (active) setStops([])
      })
    return () => {
      active = false
    }
  }, [profile?.id])

  const pins = useMemo(() => {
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
  const selected = pins.find((pin) => pin.id === selectedId) ?? pins[0] ?? null

  useEffect(() => {
    const node = mapNode.current
    if (!node) return
    const map = L.map(node, { zoomControl: true }).setView([-12.0464, -77.0428], 12)
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      attribution: '&copy; OpenStreetMap',
      maxZoom: 19,
    }).addTo(map)
    mapRef.current = map
    return () => {
      map.remove()
      mapRef.current = null
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const layer = L.layerGroup().addTo(map)
    const bounds = L.latLngBounds([])
    for (const pin of pins) {
      const marker = L.marker([pin.lat, pin.lng], {
        icon: L.divIcon({
          className: '',
          html: `<span class="ap-leaflet-pin${pin.kind === 'parada' ? ' is-stop' : ''}">${pin.sequence ?? ''}</span>`,
          iconSize: [32, 32],
          iconAnchor: [16, 16],
        }),
      })
      marker.on('click', () => setSelectedId(pin.id))
      marker.addTo(layer)
      bounds.extend([pin.lat, pin.lng])
    }
    if (gps.position) {
      L.marker([gps.position.lat, gps.position.lng], {
        icon: L.divIcon({
          className: '',
          html: '<span class="ap-leaflet-pin is-me"></span>',
          iconSize: [18, 18],
          iconAnchor: [9, 9],
        }),
        zIndexOffset: 500,
      }).addTo(layer)
      bounds.extend([gps.position.lat, gps.position.lng])
    }
    if (pins.length === 0 && gps.position) map.setView([gps.position.lat, gps.position.lng], 15)
    else if (pins.length === 1) map.setView(bounds.getCenter(), 15)
    else if (bounds.isValid()) map.fitBounds(bounds, { padding: [28, 28], maxZoom: 16 })
    map.invalidateSize()
    return () => {
      layer.remove()
    }
  }, [pins, gps.position])

  return (
    <section className="ap-screen">
      <header className="ap-head">
        <div className="ap-head-row">
          <div>
            <p className="ap-eyebrow">Ruta de hoy</p>
            <h1 className="ap-title">Mapa</h1>
            <p className="ap-sub">
              {gps.status === 'on'
                ? 'Tu ubicación está en el mapa'
                : gps.label}
              {pins.length > 0 ? ` · ${pins.length} locales` : ''}
            </p>
          </div>
        </div>
      </header>

      <div className="ap-map-card">
        <div ref={mapNode} className="ap-leaflet" />
      </div>

      {selected ? (
        <article className="ap-map-sheet ap-map-sheet-static">
          <div className="ap-map-sheet-head">
            <div>
              <p className="ap-map-sheet-title">{selected.name}</p>
              <p className="ap-map-sheet-sub">{selected.address || 'Sin dirección'}</p>
            </div>
          </div>
          <div className="ap-map-actions">
            <a
              className="ap-btn ap-btn-primary ap-btn-sm"
              href={`https://www.google.com/maps/dir/?api=1&destination=${selected.lat},${selected.lng}`}
              target="_blank"
              rel="noreferrer"
            >
              <Icon name="navigation" className="od-icon i-16" /> Navegar
            </a>
            <Link className="ap-btn ap-btn-secondary ap-btn-sm" to={`/clientes/${selected.id}`}>
              Ver ficha
            </Link>
          </div>
        </article>
      ) : (
        <div className="ap-offline">
          <Icon name="alert" className="od-icon i-16" />
          <span>Tu GPS está en el mapa. Los locales de la zona todavía no tienen coordenadas propias.</span>
        </div>
      )}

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
