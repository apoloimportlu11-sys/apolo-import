import { useEffect, useRef } from 'react'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import type { LatLng, RoutePath } from '../../services/routing.ts'

export type TourPin = {
  id: string
  sequence: number
  name: string
  lat: number
  lng: number
  status?: string
  done?: boolean
}

const DEFAULT_CENTER: L.LatLngExpression = [-12.0686, -75.2103]

type Props = {
  pins: TourPin[]
  path: RoutePath | null
  me?: LatLng | null
  selectedId?: string | null
  onSelect?: (id: string) => void
  heightClass?: string
}

export function RouteTourMap({
  pins,
  path,
  me,
  selectedId,
  onSelect,
  heightClass = 'ap-leaflet',
}: Props) {
  const mapNode = useRef<HTMLDivElement>(null)
  const mapRef = useRef<L.Map | null>(null)

  useEffect(() => {
    const node = mapNode.current
    if (!node) return
    const map = L.map(node, { zoomControl: true, attributionControl: false }).setView(
      DEFAULT_CENTER,
      13,
    )
    L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
      maxZoom: 19,
    }).addTo(map)
    mapRef.current = map
    const onResize = () => map.invalidateSize()
    window.addEventListener('resize', onResize)
    requestAnimationFrame(onResize)
    return () => {
      window.removeEventListener('resize', onResize)
      map.remove()
      mapRef.current = null
    }
  }, [])

  useEffect(() => {
    const map = mapRef.current
    if (!map) return
    const layer = L.layerGroup().addTo(map)
    const bounds = L.latLngBounds([])

    if (path?.points?.length) {
      const latlngs = path.points.map((p) => [p.lat, p.lng] as L.LatLngExpression)
      L.polyline(latlngs, {
        color: '#C90012',
        weight: 5,
        opacity: 0.9,
        lineJoin: 'round',
        lineCap: 'round',
      }).addTo(layer)
      for (const p of path.points) bounds.extend([p.lat, p.lng])
    } else if (pins.length >= 2) {
      // Guía visual si aún no hay OSRM
      const latlngs = pins.map((p) => [p.lat, p.lng] as L.LatLngExpression)
      L.polyline(latlngs, {
        color: '#C90012',
        weight: 3,
        opacity: 0.45,
        dashArray: '6 8',
      }).addTo(layer)
    }

    for (const pin of pins) {
      const selected = pin.id === selectedId
      const marker = L.marker([pin.lat, pin.lng], {
        icon: L.divIcon({
          className: '',
          html: `<span class="ap-leaflet-pin is-stop${pin.done ? ' is-done' : ''}${selected ? ' is-selected' : ''}">${pin.sequence}</span>`,
          iconSize: [32, 32],
          iconAnchor: [16, 16],
        }),
        zIndexOffset: selected ? 400 : pin.done ? 50 : 200,
      })
      marker.on('click', () => onSelect?.(pin.id))
      marker.addTo(layer)
      bounds.extend([pin.lat, pin.lng])
    }

    if (me) {
      L.marker([me.lat, me.lng], {
        icon: L.divIcon({
          className: '',
          html: '<span class="ap-leaflet-pin is-me"></span>',
          iconSize: [18, 18],
          iconAnchor: [9, 9],
        }),
        zIndexOffset: 600,
      }).addTo(layer)
      bounds.extend([me.lat, me.lng])
    }

    if (bounds.isValid()) {
      map.fitBounds(bounds, { padding: [28, 28], maxZoom: 15 })
    } else if (me) {
      map.setView([me.lat, me.lng], 14)
    }
    map.invalidateSize()
    return () => {
      layer.remove()
    }
  }, [pins, path, me, selectedId, onSelect])

  return (
    <div className="ap-map-card">
      <div ref={mapNode} className={heightClass} />
    </div>
  )
}
