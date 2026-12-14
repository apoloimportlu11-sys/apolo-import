export type LatLng = { lat: number; lng: number }

/** Radio de presencia: el vendedor debe estar a ≤ 25 m del local (mismo umbral que la web). */
export const PRESENCE_RADIUS_METERS = 25

export const SIN_VERIFICACION_TAG = '[sin_verificacion]'

export function haversineMeters(a: LatLng, b: LatLng): number {
  if (
    !Number.isFinite(a.lat) ||
    !Number.isFinite(a.lng) ||
    !Number.isFinite(b.lat) ||
    !Number.isFinite(b.lng)
  ) {
    return Number.NaN
  }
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

export function distanceToLocalMeters(
  from: LatLng | null | undefined,
  local: { lat: number | null; lng: number | null } | null | undefined,
): number | null {
  if (!from || local?.lat == null || local?.lng == null) return null
  const meters = haversineMeters(from, { lat: local.lat, lng: local.lng })
  return Number.isFinite(meters) ? Math.round(meters) : null
}

export function withSinVerificacionNote(notes: string, enabled: boolean) {
  const clean = notes.replace(SIN_VERIFICACION_TAG, '').trim()
  if (!enabled) return clean
  return clean ? `${SIN_VERIFICACION_TAG} ${clean}` : SIN_VERIFICACION_TAG
}
