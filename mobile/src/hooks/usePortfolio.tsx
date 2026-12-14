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
import { fetchSellerPortfolio } from '../services/portfolio.ts'
import { getSupabase } from '../services/supabase.ts'
import type { SellerCustomer } from '../types/customer.ts'
import { useAuth } from './useAuth.tsx'

type PortfolioContextValue = {
  /** Solo true en la primera carga (sin datos todavía). Nunca en refrescos en segundo plano. */
  loading: boolean
  error: string | null
  customers: SellerCustomer[]
  refresh: () => Promise<void>
  findCustomer: (id: string | undefined) => SellerCustomer | undefined
}

const PortfolioContext = createContext<PortfolioContextValue | null>(null)

export function PortfolioProvider({ children }: { children: ReactNode }) {
  const { profile, session } = useAuth()
  // Primitivos: el token se renueva al volver a la app y no debe recargar la cartera.
  const profileId = profile?.id ?? null
  const hasSession = Boolean(session)
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [customers, setCustomers] = useState<SellerCustomer[]>([])
  const loadedForRef = useRef<string | null>(null)

  const refresh = useCallback(async () => {
    const supabase = getSupabase()
    if (!supabase || !profileId || !hasSession) {
      loadedForRef.current = null
      setCustomers([])
      return
    }
    // Carga inicial = bloqueante. Refrescos posteriores = silenciosos.
    const initial = loadedForRef.current !== profileId
    if (initial) setLoading(true)
    setError(null)
    try {
      const rows = await fetchSellerPortfolio(supabase, profileId)
      loadedForRef.current = profileId
      setCustomers(rows)
    } catch (err) {
      if (initial) setCustomers([])
      setError(err instanceof Error ? err.message : 'No se pudo cargar la cartera')
    } finally {
      if (initial) setLoading(false)
    }
  }, [profileId, hasSession])

  useEffect(() => {
    void refresh()
  }, [refresh])

  const value = useMemo(
    () => ({
      loading,
      error,
      customers,
      refresh,
      findCustomer: (id: string | undefined) =>
        id ? customers.find((customer) => customer.id === id) : undefined,
    }),
    [loading, error, customers, refresh],
  )

  return <PortfolioContext.Provider value={value}>{children}</PortfolioContext.Provider>
}

export function usePortfolio() {
  const value = useContext(PortfolioContext)
  if (!value) throw new Error('usePortfolio debe usarse dentro de PortfolioProvider')
  return value
}
