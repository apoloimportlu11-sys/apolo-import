export type ReverseGeocodeResult = {
  /** Calle + número, lista para el campo Dirección. */
  address: string
  zone: string
  city: string
  /** Texto completo devuelto por el servicio (se guarda como referencia). */
  displayName: string
}

type NominatimAddress = Record<string, string | undefined>

const cache = new Map<string, ReverseGeocodeResult | null>()
const TIMEOUT_MS = 10000

function cacheKey(lat: number, lng: number) {
  return `${lat.toFixed(4)},${lng.toFixed(4)}`
}

function pick(address: NominatimAddress, keys: string[]) {
  for (const key of keys) {
    const value = address[key]?.trim()
    if (value) return value
  }
  return ''
}

/**
 * Dirección a partir de coordenadas (OpenStreetMap Nominatim, sin llave).
 * Un solo intento y con timeout; si falla devuelve null y el alta sigue con el GPS.
 */
export async function reverseGeocode(
  lat: number,
  lng: number,
  signal?: AbortSignal,
): Promise<ReverseGeocodeResult | null> {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return null
  const key = cacheKey(lat, lng)
  if (cache.has(key)) return cache.get(key) ?? null

  const controller = new AbortController()
  const timer = window.setTimeout(() => controller.abort(), TIMEOUT_MS)
  const onAbort = () => controller.abort()
  signal?.addEventListener('abort', onAbort)

  try {
    const url = new URL('https://nominatim.openstreetmap.org/reverse')
    url.searchParams.set('format', 'jsonv2')
    url.searchParams.set('lat', String(lat))
    url.searchParams.set('lon', String(lng))
    url.searchParams.set('zoom', '18')
    url.searchParams.set('addressdetails', '1')
    url.searchParams.set('accept-language', 'es')
    const response = await fetch(url.toString(), {
      headers: { Accept: 'application/json' },
      signal: controller.signal,
    })
    if (!response.ok) return null
    const json = (await response.json()) as {
      display_name?: string
      address?: NominatimAddress
    }
    const parts = json.address ?? {}
    const road = pick(parts, ['road', 'pedestrian', 'footway', 'path', 'residential'])
    const number = pick(parts, ['house_number'])
    const displayName = (json.display_name ?? '').trim()

    const street = [road, number].filter(Boolean).join(' ')
    const address = street || displayName.split(',').slice(0, 2).join(',').trim()
    const result: ReverseGeocodeResult = {
      address,
      zone: pick(parts, ['suburb', 'neighbourhood', 'quarter', 'city_district', 'borough']),
      city: pick(parts, ['city', 'town', 'village', 'municipality', 'county']),
      displayName,
    }
    if (!result.address && !result.zone && !result.city) return null
    cache.set(key, result)
    return result
  } catch {
    return null
  } finally {
    window.clearTimeout(timer)
    signal?.removeEventListener('abort', onAbort)
  }
}
