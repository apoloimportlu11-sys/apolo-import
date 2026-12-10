import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import { fetchSellerPortfolio } from '../services/portfolio.ts'
import { getSupabase } from '../services/supabase.ts'
import type { SellerCustomer } from '../types/customer.ts'
import { useAuth } from './useAuth.tsx'

type PortfolioContextValue = {
  loading: boolean
  error: string | null
  customers: SellerCustomer[]
  refresh: () => Promise<void>
  findCustomer: (id: string | undefined) => SellerCustomer | undefined
}

const PortfolioContext = createContext<PortfolioContextValue | null>(null)

export function PortfolioProvider({ children }: { children: ReactNode }) {
  const { profile, session } = useAuth()
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [customers, setCustomers] = useState<SellerCustomer[]>([])

  const refresh = useCallback(async () => {
    const supabase = getSupabase()
    if (!supabase || !profile || !session) {
      setCustomers([])
      return
    }
    setLoading(true)
    setError(null)
    try {
      const rows = await fetchSellerPortfolio(supabase, profile.id)
      setCustomers(rows)
    } catch (err) {
      setCustomers([])
      setError(err instanceof Error ? err.message : 'No se pudo cargar la cartera')
    } finally {
      setLoading(false)
    }
  }, [profile, session])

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
