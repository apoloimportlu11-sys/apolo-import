import type { SupabaseClient } from '@supabase/supabase-js'

export type GpsPingSource = 'foreground' | 'background' | 'manual'

export type GpsPingInput = {
  userId: string
  lat: number
  lng: number
  accuracyM?: number | null
  recordedAt?: string
  source?: GpsPingSource
  batteryPct?: number | null
}

const TRACKING_KEY = 'apolo-vendedor-tracking'

export function readTrackingOptIn(): boolean {
  try {
    return localStorage.getItem(TRACKING_KEY) === '1'
  } catch {
    return false
  }
}

export function writeTrackingOptIn(enabled: boolean) {
  try {
    localStorage.setItem(TRACKING_KEY, enabled ? '1' : '0')
  } catch {
    // ignore quota / private mode
  }
}

function haversineMeters(
  a: { lat: number; lng: number },
  b: { lat: number; lng: number },
): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180
  const R = 6371000
  const dLat = toRad(b.lat - a.lat)
  const dLng = toRad(b.lng - a.lng)
  const lat1 = toRad(a.lat)
  const lat2 = toRad(b.lat)
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** Emite si pasaron ≥ minIntervalMs o se movió ≥ minMoveMeters. */
export function shouldEmitPing(input: {
  last?: { lat: number; lng: number; at: number } | null
  next: { lat: number; lng: number; at: number }
  minIntervalMs?: number
  minMoveMeters?: number
}): boolean {
  const minIntervalMs = input.minIntervalMs ?? 45_000
  const minMoveMeters = input.minMoveMeters ?? 35
  if (!input.last) return true
  if (input.next.at - input.last.at >= minIntervalMs) return true
  return haversineMeters(input.last, input.next) >= minMoveMeters
}

export async function insertGpsPing(
  supabase: SupabaseClient,
  input: GpsPingInput,
) {
  const { error } = await supabase.from('gps_pings').insert({
    user_id: input.userId,
    lat: input.lat,
    lng: input.lng,
    accuracy_m: input.accuracyM ?? null,
    recorded_at: input.recordedAt || new Date().toISOString(),
    source: input.source || 'foreground',
    battery_pct: input.batteryPct ?? null,
  })
  if (error) {
    if (/schema cache|PGRST205|does not exist|Could not find the table/i.test(error.message)) {
      return { ok: false as const, skipped: true as const, error }
    }
    return { ok: false as const, skipped: false as const, error }
  }
  return { ok: true as const, skipped: false as const, error: null }
}
