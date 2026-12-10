export type LatLng = { lat: number; lng: number }

export type RoutePath = {
  points: LatLng[]
  distanceMeters: number
  durationSeconds: number
  /** true si es solo línea recta (OSRM falló o sin red). */
  approximate: boolean
}

function haversineMeters(a: LatLng, b: LatLng) {
  const R = 6371000
  const toRad = (d: number) => (d * Math.PI) / 180
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const lat1 = toRad(a.lat)
  const lat2 = toRad(b.lat)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}

function straightFallback(from: LatLng, to: LatLng): RoutePath {
  const distanceMeters = haversineMeters(from, to)
  // ~30 km/h urbano como estimación grosera
  const durationSeconds = Math.max(60, Math.round((distanceMeters / 8300) * 3600))
  return {
    points: [from, to],
    distanceMeters,
    durationSeconds,
    approximate: true,
  }
}

/**
 * Recorrido conducción desde → hacia vía OSRM (OSM).
 * Sin API key. Si falla, cae a línea recta.
 */
type OsrmRouteJson = {
  code?: string
  routes?: Array<{
    distance: number
    duration: number
    geometry?: { coordinates?: number[][] }
  }>
}

function pickShortestRoute(json: OsrmRouteJson, fallbackFrom: LatLng, fallbackTo: LatLng): RoutePath {
  const candidates = (json.routes || []).filter(
    (r) =>
      Array.isArray(r.geometry?.coordinates) &&
      (r.geometry!.coordinates as number[][]).length >= 2,
  )
  if (json.code !== 'Ok' || !candidates.length) {
    return straightFallback(fallbackFrom, fallbackTo)
  }
  const route = candidates.reduce((best, cur) =>
    Number(cur.distance) < Number(best.distance) ? cur : best,
  )
  const coords = route.geometry!.coordinates as number[][]
  return {
    points: coords.map((pair) => ({ lng: Number(pair[0]), lat: Number(pair[1]) })),
    distanceMeters: Number(route.distance) || haversineMeters(fallbackFrom, fallbackTo),
    durationSeconds: Number(route.duration) || 0,
    approximate: false,
  }
}

export async function fetchDrivingRoute(
  from: LatLng,
  to: LatLng,
  signal?: AbortSignal,
): Promise<RoutePath> {
  if (!Number.isFinite(from.lat) || !Number.isFinite(from.lng) || !Number.isFinite(to.lat) || !Number.isFinite(to.lng)) {
    throw new Error('Coordenadas inválidas para la ruta.')
  }

  // alternatives=true → elegimos la de menor distancia (ruta más corta).
  const url =
    `https://router.project-osrm.org/route/v1/driving/` +
    `${from.lng},${from.lat};${to.lng},${to.lat}` +
    `?overview=full&geometries=geojson&alternatives=true&steps=false`

  try {
    const res = await fetch(url, { signal })
    if (!res.ok) return straightFallback(from, to)
    const json = (await res.json()) as OsrmRouteJson
    return pickShortestRoute(json, from, to)
  } catch {
    return straightFallback(from, to)
  }
}

/**
 * Trazado de tour en orden (tu GPS + paradas). Mantiene la secuencia del repartidor.
 * Si hay muchos puntos, une tramos de a pares.
 */
export async function fetchDrivingTour(
  waypoints: LatLng[],
  signal?: AbortSignal,
): Promise<RoutePath | null> {
  const pts = waypoints.filter(
    (p) => Number.isFinite(p.lat) && Number.isFinite(p.lng),
  )
  if (pts.length < 2) return null

  if (pts.length === 2) {
    return fetchDrivingRoute(pts[0], pts[1], signal)
  }

  // OSRM público: un solo request con todos los waypoints (orden fijo).
  if (pts.length <= 12) {
    const path = pts.map((p) => `${p.lng},${p.lat}`).join(';')
    const url =
      `https://router.project-osrm.org/route/v1/driving/${path}` +
      `?overview=full&geometries=geojson&steps=false`
    try {
      const res = await fetch(url, { signal })
      if (res.ok) {
        const json = (await res.json()) as OsrmRouteJson
        const route = json.routes?.[0]
        const coords = route?.geometry?.coordinates
        if (json.code === 'Ok' && Array.isArray(coords) && coords.length >= 2) {
          return {
            points: coords.map((pair) => ({
              lng: Number(pair[0]),
              lat: Number(pair[1]),
            })),
            distanceMeters: Number(route?.distance) || 0,
            durationSeconds: Number(route?.duration) || 0,
            approximate: false,
          }
        }
      }
    } catch {
      /* fallback a tramos */
    }
  }

  const points: LatLng[] = []
  let distanceMeters = 0
  let durationSeconds = 0
  let approximate = false
  for (let i = 0; i < pts.length - 1; i += 1) {
    if (signal?.aborted) break
    const leg = await fetchDrivingRoute(pts[i], pts[i + 1], signal)
    if (!points.length) points.push(...leg.points)
    else points.push(...leg.points.slice(1))
    distanceMeters += leg.distanceMeters
    durationSeconds += leg.durationSeconds
    approximate = approximate || leg.approximate
  }
  return { points, distanceMeters, durationSeconds, approximate }
}

export function formatDistance(meters: number) {
  if (!Number.isFinite(meters)) return '—'
  if (meters < 1000) return `${Math.round(meters)} m`
  return `${(meters / 1000).toFixed(meters < 10000 ? 1 : 0)} km`
}

export function formatDuration(seconds: number) {
  if (!Number.isFinite(seconds) || seconds <= 0) return '—'
  const mins = Math.round(seconds / 60)
  if (mins < 60) return `${mins} min`
  const h = Math.floor(mins / 60)
  const m = mins % 60
  return m ? `${h} h ${m} min` : `${h} h`
}

export function googleMapsDirUrl(to: LatLng, from?: LatLng | null) {
  const dest = `${to.lat},${to.lng}`
  if (from) {
    return `https://www.google.com/maps/dir/?api=1&origin=${from.lat},${from.lng}&destination=${dest}&travelmode=driving`
  }
  return `https://www.google.com/maps/dir/?api=1&destination=${dest}&travelmode=driving`
}
