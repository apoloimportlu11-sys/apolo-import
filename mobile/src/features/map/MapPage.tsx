import { useEffect, useMemo, useRef, useState } from 'react'
import { Link, useSearchParams } from 'react-router-dom'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { Icon } from '../../components/ui/Icon.tsx'
import { createBaseMap, type BaseMap } from '../../components/map/baseMap.ts'
import { useAuth } from '../../hooks/useAuth.tsx'
import { useGps } from '../../hooks/useGps.tsx'
import { usePortfolio } from '../../hooks/usePortfolio.tsx'
import { fetchTodayRoute, type RouteStop } from '../../services/fieldRoute.ts'
import {
  fetchSellerCoverageZones,
  latLngsFromGeoJson,
  type SellerCoverageZone,
} from '../../services/coverageZones.ts'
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

const DEFAULT_CENTER: L.LatLngExpression = [-12.0686, -75.2103]

export function MapPage() {
  const { profile } = useAuth()
  const gps = useGps()
  const { customers } = usePortfolio()
  const [params] = useSearchParams()
  const focusCliente = params.get('cliente')
  const [stops, setStops] = useState<RouteStop[]>([])
  const [coverageZones, setCoverageZones] = useState<SellerCoverageZone[]>([])
  const [selectedId, setSelectedId] = useState<string | null>(focusCliente)
  const mapNode = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)
  const baseRef = useRef<BaseMap | null>(null)
  const layerRef = useRef<L.LayerGroup | null>(null)
  const meMarkerRef = useRef<L.Marker | null>(null)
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

  // Mapa base: se crea una sola vez.
  useEffect(() => {
    const node = mapNode.current
    if (!node) return
    const base = createBaseMap(node, { center: DEFAULT_CENTER, zoom: 13 })
    baseRef.current = base
    mapRef.current = base.map
    layerRef.current = L.layerGroup().addTo(base.map)
    return () => {
      base.destroy()
      baseRef.current = null
      mapRef.current = null
      layerRef.current = null
      meMarkerRef.current = null
      fitKeyRef.current = ''
    }
  }, [])

  // Zonas y pines: se redibujan, pero el encuadre solo se ajusta cuando cambian los datos
  // y la persona todavía no movió el mapa. Un GPS nuevo ya no toca el zoom.
  useEffect(() => {
    const base = baseRef.current
    const map = mapRef.current
    const layer = layerRef.current
    if (!base || !map || !layer) return
    layer.clearLayers()
    const bounds = L.latLngBounds([])

    for (const zone of coverageZones) {
      const pts = latLngsFromGeoJson(zone.geojson)
      if (pts.length < 3) continue
      const poly = L.polygon(
        pts.map((p) => [p.lat, p.lng] as L.LatLngExpression),
        {
          color: '#0B3A66',
          weight: 2,
          fillColor: '#0B3A66',
          fillOpacity: 0.12,
          interactive: false,
        },
      )
      poly.bindTooltip(`Cobertura · ${zone.name}`, { sticky: true })
      poly.addTo(layer)
      for (const pt of pts) bounds.extend([pt.lat, pt.lng])
    }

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

    const fitKey = `${coverageZones.map((z) => z.id).join(',')}|${pins.map((p) => p.id).join(',')}`
    if (bounds.isValid() && fitKey !== fitKeyRef.current && !base.hasUserMoved()) {
      if (pins.length === 1 && coverageZones.length === 0) {
        map.setView(bounds.getCenter(), 15)
      } else {
        map.fitBounds(bounds, { padding: [28, 28], maxZoom: 16 })
      }
      fitKeyRef.current = fitKey
    } else if (bounds.isValid()) {
      fitKeyRef.current = fitKey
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

  // Tu posición: solo mueve el punto azul, jamás el zoom.
  useEffect(() => {
    const base = baseRef.current
    const map = mapRef.current
    const layer = layerRef.current
    if (!base || !map || !layer || !gps.position) return
    const ll: L.LatLngTuple = [gps.position.lat, gps.position.lng]
    if (meMarkerRef.current) {
      meMarkerRef.current.setLatLng(ll)
    } else {
      meMarkerRef.current = L.marker(ll, {
        icon: L.divIcon({
          className: '',
          html: '<span class="ap-leaflet-pin is-me"></span>',
          iconSize: [18, 18],
          iconAnchor: [9, 9],
        }),
        zIndexOffset: 500,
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
  return (
    <section className="ap-screen">
      <header className="ap-head">
        <div className="ap-head-row">
          <div>
            <p className="ap-eyebrow">Ruta de hoy</p>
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
        <div ref={mapNode} className="ap-leaflet" />
      </div>

      {coverageZones.length > 0 ? (
        <p className="ap-map-note">
          El área sombreada es tu cobertura geográfica. Los pines son solo
          establecimientos asignados — no todos los locales del área.
        </p>
      ) : null}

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
