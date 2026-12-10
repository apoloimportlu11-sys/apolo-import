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
import { useGps } from './useGps.tsx'
import { getSupabase } from '../services/supabase.ts'
import {
  insertGpsPing,
  readTrackingOptIn,
  shouldEmitPing,
  writeTrackingOptIn,
} from '../services/gpsPings.ts'

type TrackingValue = {
  enabled: boolean
  setEnabled: (next: boolean) => void
  lastSentAt: number | null
  lastError: string | null
  sentCount: number
}

const TrackingContext = createContext<TrackingValue | null>(null)

export function TrackingProvider({ children }: { children: ReactNode }) {
  const { profile } = useAuth()
  const gps = useGps()
  const [enabled, setEnabledState] = useState(() => readTrackingOptIn())
  const [lastSentAt, setLastSentAt] = useState<number | null>(null)
  const [lastError, setLastError] = useState<string | null>(null)
  const [sentCount, setSentCount] = useState(0)
  const lastEmitRef = useRef<{ lat: number; lng: number; at: number } | null>(null)
  const inflightRef = useRef(false)

  const setEnabled = useCallback((next: boolean) => {
    writeTrackingOptIn(next)
    setEnabledState(next)
    if (!next) setLastError(null)
  }, [])

  useEffect(() => {
    if (!enabled || !profile?.id || gps.status !== 'on' || !gps.position) return
    const supabase = getSupabase()
    if (!supabase) return

    const now = Date.now()
    const next = {
      lat: gps.position.lat,
      lng: gps.position.lng,
      at: now,
    }
    if (
      !shouldEmitPing({
        last: lastEmitRef.current,
        next,
      })
    ) {
      return
    }
    if (inflightRef.current) return
    inflightRef.current = true

    void insertGpsPing(supabase, {
      userId: profile.id,
      lat: next.lat,
      lng: next.lng,
      accuracyM: gps.position.accuracy,
      source: 'foreground',
    })
      .then((result) => {
        if (result.ok) {
          lastEmitRef.current = next
          setLastSentAt(next.at)
          setSentCount((n) => n + 1)
          setLastError(null)
          return
        }
        if (result.skipped) {
          setLastError('GPS aún no disponible en el servidor')
          return
        }
        setLastError(result.error?.message || 'No se pudo enviar la ubicación')
      })
      .finally(() => {
        inflightRef.current = false
      })
  }, [enabled, profile?.id, gps.status, gps.position])

  const value = useMemo<TrackingValue>(
    () => ({
      enabled,
      setEnabled,
      lastSentAt,
      lastError,
      sentCount,
    }),
    [enabled, setEnabled, lastSentAt, lastError, sentCount],
  )

  return (
    <TrackingContext.Provider value={value}>{children}</TrackingContext.Provider>
  )
}

export function useTracking() {
  const ctx = useContext(TrackingContext)
  if (!ctx) {
    throw new Error('useTracking debe usarse dentro de TrackingProvider')
  }
  return ctx
}
