import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react'

export type GpsFix = { lat: number; lng: number; accuracy: number }
export type GpsStatus = 'searching' | 'on' | 'denied' | 'off'

type GpsValue = {
  status: GpsStatus
  position: GpsFix | null
  label: string
}

const GpsContext = createContext<GpsValue>({
  status: 'searching',
  position: null,
  label: 'Buscando GPS',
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

  const value = useMemo<GpsValue>(
    () => ({ status, position, label: labelFor(status) }),
    [status, position],
  )

  return <GpsContext.Provider value={value}>{children}</GpsContext.Provider>
}

export function useGps() {
  return useContext(GpsContext)
}
