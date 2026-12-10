import type { SupabaseClient } from '@supabase/supabase-js'

export type CoverageGeoJson = {
  type: 'Polygon'
  coordinates: number[][][]
}

export type SellerCoverageZone = {
  id: string
  name: string
  description: string | null
  geojson: CoverageGeoJson
}

export function latLngsFromGeoJson(
  geojson: CoverageGeoJson | null | undefined,
): Array<{ lat: number; lng: number }> {
  const ring = geojson?.coordinates?.[0]
  if (!Array.isArray(ring) || ring.length < 3) return []
  const pts = ring.map((pair) => ({
    lng: Number(pair[0]),
    lat: Number(pair[1]),
  }))
  if (pts.length >= 2) {
    const a = pts[0]
    const b = pts[pts.length - 1]
    if (a.lat === b.lat && a.lng === b.lng) pts.pop()
  }
  return pts.filter((p) => Number.isFinite(p.lat) && Number.isFinite(p.lng))
}

/** Ray casting: punto (lng, lat) dentro del anillo exterior del polígono. */
export function pointInPolygon(
  lng: number,
  lat: number,
  geojson: CoverageGeoJson | null | undefined,
): boolean {
  const ring = geojson?.coordinates?.[0]
  if (!Array.isArray(ring) || ring.length < 3) return false
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return false

  let inside = false
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = Number(ring[i][0])
    const yi = Number(ring[i][1])
    const xj = Number(ring[j][0])
    const yj = Number(ring[j][1])
    if (!Number.isFinite(xi) || !Number.isFinite(yi) || !Number.isFinite(xj) || !Number.isFinite(yj)) {
      continue
    }
    const intersect =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi + Number.EPSILON) + xi
    if (intersect) inside = !inside
  }
  return inside
}

export function pointInAnyCoverageZone(
  lng: number,
  lat: number,
  zones: Array<{ geojson: CoverageGeoJson }>,
): boolean {
  return zones.some((zone) => pointInPolygon(lng, lat, zone.geojson))
}

/**
 * Zonas de cobertura asignadas al vendedor.
 * Independiente de la cartera: ver el polígono no abre locales de la zona.
 */
export async function fetchSellerCoverageZones(
  supabase: SupabaseClient,
  sellerUserId: string,
): Promise<SellerCoverageZone[]> {
  const { data: assignments, error: assignError } = await supabase
    .from('coverage_zone_assignments')
    .select('zone_id')
    .eq('user_id', sellerUserId)

  if (assignError) {
    if (/schema cache|PGRST205|does not exist|Could not find the table/i.test(assignError.message)) {
      return []
    }
    throw assignError
  }

  const zoneIds = [...new Set((assignments || []).map((row) => String(row.zone_id)).filter(Boolean))]
  if (zoneIds.length === 0) return []

  const { data: zones, error: zonesError } = await supabase
    .from('coverage_zones')
    .select('id,name,description,geojson,is_active')
    .in('id', zoneIds)
    .eq('is_active', true)
    .order('name')

  if (zonesError) {
    if (/schema cache|PGRST205|does not exist|Could not find the table/i.test(zonesError.message)) {
      return []
    }
    throw zonesError
  }

  return ((zones || []) as Array<{
    id: string
    name: string
    description: string | null
    geojson: CoverageGeoJson
    is_active: boolean
  }>).map((zone) => ({
    id: zone.id,
    name: zone.name,
    description: zone.description,
    geojson: zone.geojson,
  }))
}
