import type { SupabaseClient } from '@supabase/supabase-js'
import { haversineMeters } from './geo.ts'
import { listQueuedPings } from './pingQueue.ts'

export type TrailPoint = {
  id: string
  lat: number
  lng: number
  /** Marca de tiempo (ms). */
  at: number
  accuracy: number | null
}

export type TrailStats = {
  distanceMeters: number
  firstAt: number | null
  lastAt: number | null
  points: number
}

function dayStartIso() {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d.toISOString()
}

/**
 * Recorrido de hoy: puntos ya subidos + los que siguen en el teléfono sin subir
 * (así el vendedor ve su avance aunque no haya señal).
 */
export async function fetchTodayTrail(supabase: SupabaseClient, userId: string): Promise<TrailPoint[]> {
  const since = dayStartIso()
  const byId = new Map<string, TrailPoint>()

  const { data } = await supabase
    .from('gps_pings')
    .select('id,lat,lng,accuracy_m,recorded_at')
    .eq('user_id', userId)
    .gte('recorded_at', since)
    .order('recorded_at', { ascending: true })
    .limit(5000)
    .then((res) => res, () => ({ data: null }))

  for (const row of (data || []) as Array<{
    id: string
    lat: number
    lng: number
    accuracy_m: number | null
    recorded_at: string
  }>) {
    byId.set(String(row.id), {
      id: String(row.id),
      lat: Number(row.lat),
      lng: Number(row.lng),
      at: new Date(row.recorded_at).getTime(),
      accuracy: row.accuracy_m == null ? null : Number(row.accuracy_m),
    })
  }

  const sinceMs = new Date(since).getTime()
  for (const row of await listQueuedPings(5000)) {
    if (row.user_id !== userId) continue
    const at = new Date(row.recorded_at).getTime()
    if (at < sinceMs) continue
    byId.set(row.id, {
      id: row.id,
      lat: row.lat,
      lng: row.lng,
      at,
      accuracy: row.accuracy_m,
    })
  }

  return cleanTrail([...byId.values()].sort((a, b) => a.at - b.at))
}

/** Quita el garabato del GPS parado: baja precisión, saltos imposibles y temblor. */
export function cleanTrail(points: TrailPoint[]): TrailPoint[] {
  const kept: TrailPoint[] = []
  let anchor: TrailPoint | null = null
  for (const p of points) {
    const acc = p.accuracy ?? 0
    if (acc > 50) continue
    if (!anchor) {
      kept.push(p)
      anchor = p
      continue
    }
    const dist = haversineMeters(anchor, p)
    const seconds = Math.max(1, (p.at - anchor.at) / 1000)
    if (dist > 100 && dist / seconds > 45) continue
    if (dist < Math.max(25, 1.5 * Math.max(acc, anchor.accuracy ?? 0))) continue
    kept.push(p)
    anchor = p
  }
  return kept
}
/** Distancia recorrida: ignora el "temblor" del GPS parado y saltos imposibles. */
export function computeTrailStats(points: TrailPoint[]): TrailStats {
  let distance = 0
  for (let i = 1; i < points.length; i += 1) {
    const a = points[i - 1]
    const b = points[i]
    const meters = haversineMeters(a, b)
    if (!Number.isFinite(meters) || meters < 8) continue
    const seconds = Math.max(1, (b.at - a.at) / 1000)
    if (meters / seconds > 42) continue // > 150 km/h: punto erróneo
    distance += meters
  }
  return {
    distanceMeters: distance,
    firstAt: points[0]?.at ?? null,
    lastAt: points.length ? points[points.length - 1].at : null,
    points: points.length,
  }
}

export function formatKm(meters: number) {
  if (meters < 1000) return `${Math.round(meters)} m`
  return `${(meters / 1000).toFixed(meters < 10000 ? 2 : 1)} km`
}
