import { useCallback, useMemo, useState } from 'react'
import { useGps, type GpsFix } from './useGps.tsx'
import { PRESENCE_RADIUS_METERS, haversineMeters } from '../services/geo.ts'

export type PresenceCheck = {
  /** Puede registrar (dentro del radio, o el local no tiene coordenadas con qué comparar). */
  ok: boolean
  /** El local no tiene GPS: no se puede verificar y queda marcado «sin verificación». */
  unverifiable: boolean
  distanceMeters: number | null
  accuracy: number | null
  message: string | null
  /** Lectura de GPS usada para la verificación (para guardarla como check-in). */
  fix: { lat: number; lng: number } | null
}

type LocalPoint = { lat: number | null; lng: number | null } | null | undefined

function evaluate(fix: GpsFix | null, local: LocalPoint): PresenceCheck {
  if (local?.lat == null || local?.lng == null) {
    return { ok: true, unverifiable: true, distanceMeters: null, accuracy: fix?.accuracy ?? null, message: null, fix: fix ? { lat: fix.lat, lng: fix.lng } : null }
  }
  if (!fix) {
    return {
      ok: false,
      unverifiable: false,
      distanceMeters: null,
      accuracy: null,
      message: 'Activa el GPS para verificar que estás en el local.',
      fix: null,
    }
  }
  const raw = haversineMeters(fix, { lat: local.lat, lng: local.lng })
  if (!Number.isFinite(raw)) {
    return {
      ok: false,
      unverifiable: false,
      distanceMeters: null,
      accuracy: fix.accuracy,
      message: 'No se pudo calcular la distancia al local.',
      fix: null,
    }
  }
  const distance = Math.round(raw)
  if (distance <= PRESENCE_RADIUS_METERS) {
    return {
      ok: true,
      unverifiable: false,
      distanceMeters: distance,
      accuracy: fix.accuracy,
      message: null,
      fix: { lat: fix.lat, lng: fix.lng },
    }
  }
  const weak = fix.accuracy > PRESENCE_RADIUS_METERS
  return {
    ok: false,
    unverifiable: false,
    distanceMeters: distance,
    accuracy: fix.accuracy,
    message: weak
      ? `Estás a ~${distance} m del local (máx. ${PRESENCE_RADIUS_METERS} m) y tu GPS tiene ±${Math.round(fix.accuracy)} m. Sal a cielo abierto, toca «Actualizar GPS» o acércate.`
      : `Estás a ~${distance} m del local. Debes estar a ${PRESENCE_RADIUS_METERS} m o menos para registrar.`,
    fix: { lat: fix.lat, lng: fix.lng },
  }
}

/**
 * Presencia en el local: el vendedor debe estar a ≤ 25 m.
 * `verifyNow()` pide una lectura fresca y precisa justo antes de guardar.
 */
export function usePresence(local: LocalPoint) {
  const gps = useGps()
  const [refreshing, setRefreshing] = useState(false)
  const lat = local?.lat ?? null
  const lng = local?.lng ?? null

  const current = useMemo(
    () => evaluate(gps.position, { lat, lng }),
    [gps.position, lat, lng],
  )

  const refresh = useCallback(async () => {
    setRefreshing(true)
    try {
      return await gps.refreshNow({ targetAccuracy: PRESENCE_RADIUS_METERS })
    } finally {
      setRefreshing(false)
    }
  }, [gps])

  const verifyNow = useCallback(async () => {
    setRefreshing(true)
    try {
      const fix = (await gps.refreshNow({ targetAccuracy: PRESENCE_RADIUS_METERS })) ?? gps.position
      return evaluate(fix, { lat, lng })
    } finally {
      setRefreshing(false)
    }
  }, [gps, lat, lng])

  return { ...current, refreshing, refresh, verifyNow, gpsLabel: gps.label, hasPosition: Boolean(gps.position) }
}
