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
import {
  BreakSchemaMissingError,
  endStaffBreak,
  fetchBreakState,
  isNetworkError,
  startStaffBreak,
  type StaffBreak,
} from '../services/breaks.ts'
import { cancelBreakEndNotification, scheduleBreakEndNotification } from '../services/notifications.ts'
import { getSupabase } from '../services/supabase.ts'
import { useAuth } from './useAuth.tsx'
import { useGps } from './useGps.tsx'

type BreakValue = {
  /** Receso en curso (null si no está en receso). */
  active: StaffBreak | null
  /** Receso de almuerzo de hoy (en curso o ya terminado). */
  today: StaffBreak | null
  onBreak: boolean
  ready: boolean
  busy: boolean
  error: string | null
  schemaMissing: boolean
  /** Milisegundos que faltan para cumplir la hora (negativo = excedido). */
  remainingMs: number
  /** Se terminó localmente pero falta avisar al servidor (sin señal). */
  pendingSync: boolean
  start: () => Promise<boolean>
  end: () => Promise<boolean>
  refresh: () => Promise<void>
}

const BreakContext = createContext<BreakValue | null>(null)

const cacheKey = (userId: string) => `apolo-break:${userId}`
const pendingKey = (userId: string) => `apolo-break-pending-end:${userId}`

function readCache(userId: string): { active: StaffBreak | null; today: StaffBreak | null } {
  try {
    const raw = localStorage.getItem(cacheKey(userId))
    if (!raw) return { active: null, today: null }
    const parsed = JSON.parse(raw) as { active: StaffBreak | null; today: StaffBreak | null }
    return { active: parsed.active ?? null, today: parsed.today ?? null }
  } catch {
    return { active: null, today: null }
  }
}

function writeCache(userId: string, active: StaffBreak | null, today: StaffBreak | null) {
  try {
    localStorage.setItem(cacheKey(userId), JSON.stringify({ active, today }))
  } catch {
    /* sin storage */
  }
}

export function BreakProvider({ children }: { children: ReactNode }) {
  const { profile } = useAuth()
  const gps = useGps()
  const userId = profile?.id ?? null
  const [active, setActive] = useState<StaffBreak | null>(null)
  const [today, setToday] = useState<StaffBreak | null>(null)
  const [ready, setReady] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [schemaMissing, setSchemaMissing] = useState(false)
  const [pendingSync, setPendingSync] = useState(false)
  const [now, setNow] = useState(() => Date.now())
  const gpsRef = useRef(gps.position)
  gpsRef.current = gps.position
  const syncing = useRef(false)

  const apply = useCallback(
    (nextActive: StaffBreak | null, nextToday: StaffBreak | null) => {
      setActive(nextActive)
      setToday(nextToday)
      if (userId) writeCache(userId, nextActive, nextToday)
    },
    [userId],
  )

  /** Reintenta avisar el fin del receso si se terminó sin señal. */
  const flushPendingEnd = useCallback(async () => {
    const supabase = getSupabase()
    if (!supabase || !userId || syncing.current) return
    if (localStorage.getItem(pendingKey(userId)) !== '1') return
    syncing.current = true
    try {
      await endStaffBreak(supabase)
      localStorage.removeItem(pendingKey(userId))
      setPendingSync(false)
    } catch (err) {
      // "No tienes un receso activo" = el servidor ya lo cerró.
      if (!isNetworkError(err) && !(err instanceof BreakSchemaMissingError)) {
        localStorage.removeItem(pendingKey(userId))
        setPendingSync(false)
      }
    } finally {
      syncing.current = false
    }
  }, [userId])

  const refresh = useCallback(async () => {
    const supabase = getSupabase()
    if (!supabase || !userId) return
    await flushPendingEnd()
    if (localStorage.getItem(pendingKey(userId)) === '1') return // aún sin señal: se respeta lo local
    try {
      const state = await fetchBreakState(supabase, userId)
      apply(state.active, state.today)
      setSchemaMissing(false)
      setError(null)
    } catch (err) {
      if (err instanceof BreakSchemaMissingError) {
        setSchemaMissing(true)
      }
      // Sin red: se queda con lo último conocido (cache local).
    } finally {
      setReady(true)
    }
  }, [apply, flushPendingEnd, userId])

  // Carga inicial: primero la copia local (instantánea), luego el servidor.
  useEffect(() => {
    if (!userId) {
      setActive(null)
      setToday(null)
      setReady(false)
      return
    }
    const cached = readCache(userId)
    setActive(cached.active)
    setToday(cached.today)
    setPendingSync(localStorage.getItem(pendingKey(userId)) === '1')
    void refresh()
  }, [userId, refresh])

  // Al volver a la app, al recuperar red y cada minuto.
  useEffect(() => {
    if (!userId) return
    const onVisible = () => {
      if (document.visibilityState === 'visible') void refresh()
    }
    const onOnline = () => void refresh()
    document.addEventListener('visibilitychange', onVisible)
    window.addEventListener('online', onOnline)
    window.addEventListener('focus', onOnline)
    const timer = window.setInterval(() => void refresh(), 60_000)
    return () => {
      document.removeEventListener('visibilitychange', onVisible)
      window.removeEventListener('online', onOnline)
      window.removeEventListener('focus', onOnline)
      window.clearInterval(timer)
    }
  }, [userId, refresh])

  // Cuenta regresiva en pantalla.
  useEffect(() => {
    if (!active) return
    setNow(Date.now())
    const timer = window.setInterval(() => setNow(Date.now()), 1000)
    return () => window.clearInterval(timer)
  }, [active])

  // Aviso del teléfono a la hora exacta del fin.
  useEffect(() => {
    if (active) void scheduleBreakEndNotification(new Date(active.plannedEndAt))
    else void cancelBreakEndNotification()
  }, [active])

  const start = useCallback(async () => {
    const supabase = getSupabase()
    if (!supabase || !userId || busy) return false
    setBusy(true)
    setError(null)
    try {
      const position = gpsRef.current
      const created = await startStaffBreak(supabase, position ? { lat: position.lat, lng: position.lng } : null)
      localStorage.removeItem(pendingKey(userId))
      setPendingSync(false)
      apply(created, created)
      return true
    } catch (err) {
      if (err instanceof BreakSchemaMissingError) setSchemaMissing(true)
      setError(
        isNetworkError(err)
          ? 'Necesitas conexión para iniciar el receso: logística recibe el aviso en el momento.'
          : err instanceof Error
            ? err.message
            : 'No se pudo iniciar el receso.',
      )
      return false
    } finally {
      setBusy(false)
    }
  }, [apply, busy, userId])

  const end = useCallback(async () => {
    const supabase = getSupabase()
    if (!supabase || !userId || busy || !active) return false
    setBusy(true)
    setError(null)
    try {
      const ended = await endStaffBreak(supabase)
      localStorage.removeItem(pendingKey(userId))
      setPendingSync(false)
      apply(null, ended.counts ? ended : null)
      return true
    } catch (err) {
      if (isNetworkError(err)) {
        // Sin señal: el vendedor retoma el trabajo y se avisa al servidor cuando vuelva la red.
        const localEnd: StaffBreak = { ...active, endedAt: new Date().toISOString() }
        localStorage.setItem(pendingKey(userId), '1')
        setPendingSync(true)
        apply(null, localEnd)
        return true
      }
      setError(err instanceof Error ? err.message : 'No se pudo terminar el receso.')
      return false
    } finally {
      setBusy(false)
    }
  }, [active, apply, busy, userId])

  const value = useMemo<BreakValue>(
    () => ({
      active,
      today,
      onBreak: Boolean(active),
      ready,
      busy,
      error,
      schemaMissing,
      remainingMs: active ? new Date(active.plannedEndAt).getTime() - now : 0,
      pendingSync,
      start,
      end,
      refresh,
    }),
    [active, today, ready, busy, error, schemaMissing, now, pendingSync, start, end, refresh],
  )

  return <BreakContext.Provider value={value}>{children}</BreakContext.Provider>
}

export function useBreak() {
  const value = useContext(BreakContext)
  if (!value) throw new Error('useBreak debe usarse dentro de BreakProvider')
  return value
}
