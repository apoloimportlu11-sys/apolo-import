import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react'
import type { Session, User } from '@supabase/supabase-js'
import { getSupabase, supabaseConfigStatus } from '../services/supabase.ts'

export type StaffProfile = {
  id: string
  name: string
  email: string
  role: string
  isActive: boolean
}

type AuthContextValue = {
  loading: boolean
  configured: boolean
  session: Session | null
  user: User | null
  profile: StaffProfile | null
  error: string | null
  signIn: (email: string, password: string) => Promise<void>
  signOut: () => Promise<void>
  refreshProfile: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

async function loadProfile(userId: string, email: string | undefined): Promise<StaffProfile | null> {
  const supabase = getSupabase()
  if (!supabase) return null

  const { data, error } = await supabase
    .from('users')
    .select('id,name,email,role,is_active')
    .eq('id', userId)
    .maybeSingle()

  if (error) throw error
  if (!data) return null

  return {
    id: String(data.id),
    name: String(data.name || email || 'Vendedor'),
    email: String(data.email || email || ''),
    role: String(data.role || ''),
    isActive: data.is_active !== false,
  }
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const configured = supabaseConfigStatus().configured
  const [loading, setLoading] = useState(true)
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<StaffProfile | null>(null)
  const [error, setError] = useState<string | null>(null)

  const refreshProfile = useCallback(async () => {
    const supabase = getSupabase()
    if (!supabase) {
      setProfile(null)
      return
    }
    const {
      data: { session: current },
    } = await supabase.auth.getSession()
    if (!current?.user) {
      setProfile(null)
      return
    }
    const next = await loadProfile(current.user.id, current.user.email)
    setProfile(next)
  }, [])

  useEffect(() => {
    const supabase = getSupabase()
    if (!supabase) {
      setLoading(false)
      return
    }

    let mounted = true
    supabase.auth.getSession().then(async ({ data }) => {
      if (!mounted) return
      setSession(data.session)
      try {
        if (data.session?.user) {
          setProfile(await loadProfile(data.session.user.id, data.session.user.email))
        } else {
          setProfile(null)
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'No se pudo leer el perfil')
        setProfile(null)
      } finally {
        if (mounted) setLoading(false)
      }
    })

    const { data: sub } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
      if (!nextSession?.user) {
        setProfile(null)
        return
      }
      void loadProfile(nextSession.user.id, nextSession.user.email)
        .then(setProfile)
        .catch((err) => {
          setError(err instanceof Error ? err.message : 'No se pudo leer el perfil')
          setProfile(null)
        })
    })

    return () => {
      mounted = false
      sub.subscription.unsubscribe()
    }
  }, [])

  const signIn = useCallback(async (email: string, password: string) => {
    const supabase = getSupabase()
    if (!supabase) throw new Error('Configura mobile/.env con la URL y la clave anónima de Supabase')
    setError(null)
    const { data, error: signError } = await supabase.auth.signInWithPassword({
      email: email.trim().toLowerCase(),
      password,
    })
    if (signError) throw signError
    if (!data.user) throw new Error('No se obtuvo sesión')

    const next = await loadProfile(data.user.id, data.user.email)
    if (!next || !next.isActive) {
      await supabase.auth.signOut()
      throw new Error('Tu cuenta no está activa en Apolo')
    }
    if (next.role !== 'vendor' && next.role !== 'supervisor' && next.role !== 'admin') {
      await supabase.auth.signOut()
      throw new Error('Esta app es solo para vendedor, supervisor o admin')
    }
    setSession(data.session)
    setProfile(next)
  }, [])

  const signOut = useCallback(async () => {
    const supabase = getSupabase()
    if (!supabase) return
    await supabase.auth.signOut()
    setSession(null)
    setProfile(null)
  }, [])

  const value = useMemo(
    () => ({
      loading,
      configured,
      session,
      user: session?.user ?? null,
      profile,
      error,
      signIn,
      signOut,
      refreshProfile,
    }),
    [loading, configured, session, profile, error, signIn, signOut, refreshProfile],
  )

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>
}

export function useAuth() {
  const value = useContext(AuthContext)
  if (!value) throw new Error('useAuth debe usarse dentro de AuthProvider')
  return value
}
