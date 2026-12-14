import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react'
import { useAuth } from './useAuth.tsx'
import { useBreak } from './useBreak.tsx'
import { useGps } from './useGps.tsx'
import { getSupabase } from '../services/supabase.ts'
import { readTrackingOptIn, writeTrackingOptIn } from '../services/gpsPings.ts'
import { haversineMeters as distanceMeters } from '../services/geo.ts'
import {
  backgroundTrackingAvailable,
  openLocationSettings,
  startBackgroundTracking,
  type BackgroundFix,
} from '../services/backgroundTracking.ts'
import { countQueuedPings, enqueuePing, flushPingQueue } from '../services/pingQueue.ts'

type TrackingValue = {
  enabled: boolean
  setEnabled: (next: boolean) => void
  /** true mientras el vendedor está en receso: no se envía su ubicación. */
  paused: boolean
  /** true si sigue enviando con la pantalla bloqueada (APK). */
  background: boolean
  lastSentAt: number | null
  lastError: string | null
  sentCount: number
  /** Puntos guardados en el teléfono que aún no se subieron. */
  pendingCount: number
  openSettings: () => void
}

const TrackingContext = createContext<TrackingValue | null>(null)

const FLUSH_EVERY_MS = 45_000

export function TrackingProvider({ children }: { children: ReactNode }) {
  const { profile } = useAuth()
  const gps = useGps()
  const { onBreak } = useBreak()
  const userId = profile?.id ?? null
  const [enabled, setEnabledState] = useState(() => readTrackingOptIn())
  const [lastSentAt, setLastSentAt] = useState<number | null>(null)
  const [lastError, setLastError] = useState<string | null>(null)
  const [sentCount, setSentCount] = useState(0)
  const [pendingCount, setPendingCount] = useState(0)
  const lastEmitRef = useRef<{ lat: number; lng: number; at: number; accuracy: number } | null>(null)
  const native = backgroundTrackingAvailable()
  const active = enabled && Boolean(userId) && !onBreak

  const setEnabled = useCallback((next: boolean) => {
    writeTrackingOptIn(next)
    setEnabledState(next)
    if (!next) setLastError(null)
  }, [])

  const flush = useCallback(async () => {
    const supabase = getSupabase()
    if (!supabase || !userId) return
    const result = await flushPingQueue(supabase)
    setPendingCount(result.remaining)
    if (result.sent > 0) {
      setSentCount((n) => n + result.sent)
      setLastSentAt(Date.now())
      setLastError(null)
    }
    if (result.schemaMissing) setLastError('GPS aún no disponible en el servidor')
    else if (result.error) setLastError(result.error)
  }, [userId])

  /**
   * Guarda el punto en el teléfono y lo sube. Filtra el "temblor" del GPS:
   * parado en un sitio, el GPS salta unos metros y dibujaría un garabato.
   * Solo se acepta un punto nuevo si te moviste más que el error del GPS.
   */
  const handleFix = useCallback(
    async (fix: { lat: number; lng: number; accuracy: number; time: number }, source: 'foreground' | 'background') => {
      if (!userId) return
      if (!Number.isFinite(fix.lat) || !Number.isFinite(fix.lng)) return
      if (fix.lat === 0 && fix.lng === 0) return
      const accuracy = Number.isFinite(fix.accuracy) ? fix.accuracy : 999
      if (accuracy > 50) return // señal mala: mejor no dibujar nada
      const anchor = lastEmitRef.current
      if (anchor) {
        const dist = distanceMeters(anchor, fix)
        const seconds = Math.max(1, (fix.time - anchor.at) / 1000)
        if (dist > 100 && dist / seconds > 45) return // salto imposible
        const noise = Math.max(25, 1.5 * Math.max(accuracy, anchor.accuracy))
        if (dist < noise) return // quieto: el latido repite el punto de anclaje
      }
      lastEmitRef.current = { lat: fix.lat, lng: fix.lng, at: fix.time, accuracy }
      await enqueuePing({
        user_id: userId,
        lat: fix.lat,
        lng: fix.lng,
        accuracy_m: accuracy,
        recorded_at: new Date(fix.time).toISOString(),
        source,
      })
      setPendingCount(await countQueuedPings())
      void flush()
    },
    [flush, userId],
  )

  /** Latido: estando quieto repite el MISMO punto (no uno nuevo con ruido). */
  const heartbeat = useCallback(async () => {
    const anchor = lastEmitRef.current
    if (!anchor || !userId) return
    anchor.at = Date.now()
    await enqueuePing({
      user_id: userId,
      lat: anchor.lat,
      lng: anchor.lng,
      accuracy_m: anchor.accuracy,
      recorded_at: new Date(anchor.at).toISOString(),
      source: 'background',
    })
    setPendingCount(await countQueuedPings())
    void flush()
  }, [flush, userId])
  // Celular (APK): servicio nativo que sigue con la pantalla bloqueada.
  useEffect(() => {
    if (!native || !active) return
    let stop: (() => Promise<void>) | null = null
    let cancelled = false
    // El servicio solo avisa si te mueves ≥ 25 m. Parado en un cliente, se repite el último
    // punto cada 4 min para que logística siga viendo la señal "en vivo".
    const beat = window.setInterval(() => void heartbeat(), 4 * 60_000)
    void startBackgroundTracking(
      (fix: BackgroundFix) => {
        void handleFix(fix, 'background')
      },
      (_kind, message) => setLastError(message),
    )
      .then((stopper) => {
        if (cancelled) void stopper()
        else stop = stopper
      })
      .catch((err) => {
        if (!cancelled) setLastError(err instanceof Error ? err.message : 'No se pudo iniciar el GPS.')
      })
    return () => {
      cancelled = true
      window.clearInterval(beat)
      lastEmitRef.current = null
      void stop?.()
    }
  }, [native, active, handleFix, heartbeat])

  // Navegador: solo con la app abierta.
  useEffect(() => {
    if (native || !active || gps.status !== 'on' || !gps.position) return
    void handleFix(
      { lat: gps.position.lat, lng: gps.position.lng, accuracy: gps.position.accuracy, time: Date.now() },
      'foreground',
    )
  }, [native, active, gps.status, gps.position, handleFix])

  // Subir pendientes: al volver la red, al abrir la app y cada ~45 s.
  useEffect(() => {
    if (!enabled || !userId) return
    const run = () => void flush()
    run()
    window.addEventListener('online', run)
    window.addEventListener('focus', run)
    const onVisible = () => {
      if (document.visibilityState === 'visible') run()
    }
    document.addEventListener('visibilitychange', onVisible)
    const timer = window.setInterval(run, FLUSH_EVERY_MS)
    return () => {
      window.removeEventListener('online', run)
      window.removeEventListener('focus', run)
      document.removeEventListener('visibilitychange', onVisible)
      window.clearInterval(timer)
    }
  }, [enabled, userId, flush])

  const value = useMemo<TrackingValue>(
    () => ({
      enabled,
      setEnabled,
      paused: enabled && onBreak,
      background: native,
      lastSentAt,
      lastError,
      sentCount,
      pendingCount,
      openSettings: openLocationSettings,
    }),
    [enabled, setEnabled, onBreak, native, lastSentAt, lastError, sentCount, pendingCount],
  )

  return <TrackingContext.Provider value={value}>{children}</TrackingContext.Provider>
}

export function useTracking() {
  const ctx = useContext(TrackingContext)
  if (!ctx) {
    throw new Error('useTracking debe usarse dentro de TrackingProvider')
  }
  return ctx
}
