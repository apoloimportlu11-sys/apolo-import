import { useCallback, useEffect, useState } from 'react'
import { useAuth } from './useAuth.tsx'
import { getSupabase } from '../services/supabase.ts'
import { fetchDriverTodayRoute, type DriverTodayRoute } from '../services/delivery.ts'

export function useDriverRoute() {
  const { profile } = useAuth()
  const [route, setRoute] = useState<DriverTodayRoute | null>(null)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const reload = useCallback(async () => {
    const supabase = getSupabase()
    if (!supabase || !profile?.id) {
      setLoading(false)
      setRoute(null)
      return
    }
    setLoading(true)
    try {
      setRoute(await fetchDriverTodayRoute(supabase, profile.id))
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar la ruta')
      setRoute(null)
    } finally {
      setLoading(false)
    }
  }, [profile?.id])

  useEffect(() => {
    void reload()
  }, [reload])

  return { route, loading, error, reload }
}
