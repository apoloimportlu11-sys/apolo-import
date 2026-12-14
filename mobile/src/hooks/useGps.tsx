import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'

export type GpsFix = { lat: number; lng: number; accuracy: number }
export type GpsStatus = 'searching' | 'on' | 'denied' | 'off'

/** 	argetAccuracy: espera (hasta 	imeoutMs) a que el GPS baje de ese error en metros. */
export type RefreshOptions = { targetAccuracy?: number; timeoutMs?: number }

type GpsValue = {
  status: GpsStatus
  position: GpsFix | null
  label: string
  /** Pide una lectura nueva y precisa del GPS ahora mismo. */
  refreshNow: (options?: RefreshOptions) => Promise<GpsFix | null>
}

const GpsContext = createContext<GpsValue>({
  status: 'searching',
  position: null,
  label: 'Buscando GPS',
  refreshNow: async () => null,
})

function labelFor(status: GpsStatus) {
  if (status === 'on') return 'GPS conectado'
  if (status === 'denied') return 'GPS sin permiso'
  if (status === 'off') return 'GPS apagado'
  return 'Buscando GPS'
}

export function GpsProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<GpsStatus>('searching')
  const [position, setPosition] = useState<GpsFix | null>(null)

  useEffect(() => {
    if (!navigator.geolocation) {
      setStatus('off')
      return
    }
    const watch = navigator.geolocation.watchPosition(
      (pos) => {
        setPosition({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        })
        setStatus('on')
      },
      (err) => setStatus(err.code === 1 ? 'denied' : 'off'),
      { enableHighAccuracy: true, timeout: 20000, maximumAge: 5000 },
    )
    return () => navigator.geolocation.clearWatch(watch)
  }, [])

  const refreshNow = useCallback(
    (options?: RefreshOptions) =>
      new Promise<GpsFix | null>((resolve) => {
        if (!navigator.geolocation) {
          resolve(null)
          return
        }
        const target = options?.targetAccuracy ?? 0
        const toFix = (pos: GeolocationPosition): GpsFix => ({
          lat: pos.coords.latitude,
          lng: pos.coords.longitude,
          accuracy: pos.coords.accuracy,
        })
        const accept = (fix: GpsFix) => {
          setPosition(fix)
          setStatus('on')
        }

        if (target <= 0) {
          navigator.geolocation.getCurrentPosition(
            (pos) => {
              const fix = toFix(pos)
              accept(fix)
              resolve(fix)
            },
            (err) => {
              if (err.code === 1) setStatus('denied')
              resolve(null)
            },
            { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
          )
          return
        }

        // Con precisión objetivo: sigue escuchando y se queda con la mejor lectura.
        let best: GpsFix | null = null
        let done = false
        const finish = () => {
          if (done) return
          done = true
          navigator.geolocation.clearWatch(watchId)
          window.clearTimeout(timer)
          resolve(best)
        }
        const watchId = navigator.geolocation.watchPosition(
          (pos) => {
            const fix = toFix(pos)
            if (!best || fix.accuracy < best.accuracy) {
              best = fix
              accept(fix)
            }
            if (fix.accuracy <= target) finish()
          },
          (err) => {
            if (err.code === 1) setStatus('denied')
            finish()
          },
          { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 },
        )
        const timer = window.setTimeout(finish, options?.timeoutMs ?? 12000)
      }),
    [],
  )
  const value = useMemo<GpsValue>(
    () => ({ status, position, label: labelFor(status), refreshNow }),
    [status, position, refreshNow],
  )

  return <GpsContext.Provider value={value}>{children}</GpsContext.Provider>
}

export function useGps() {
  return useContext(GpsContext)
}
