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
import type { Session, User } from '@supabase/supabase-js'
import { getSupabase, supabaseConfigStatus } from '../services/supabase.ts'

export type StaffProfile = {
  id: string
  name: string
  email: string
  role: string
  isActive: boolean
  phone: string
  employeeCode: string
  jobTitle: string
  documentId: string
  photoUrl: string
  hireDate: string | null
}

type AuthContextValue = {
  loading: boolean
  configured: boolean
  session: Session | null
  user: User | null
  profile: StaffProfile | null
  error: string | null
  signIn: (username: string, accessKey: string) => Promise<void>
  signOut: () => Promise<void>
  refreshProfile: () => Promise<void>
}

const AuthContext = createContext<AuthContextValue | null>(null)

async function loadProfile(userId: string, email: string | undefined): Promise<StaffProfile | null> {
  const supabase = getSupabase()
  if (!supabase) return null

  const { data, error } = await supabase
    .from('users')
    .select('id,name,email,role,is_active,phone,employee_code,job_title,document_id,photo_url,hire_date')
    .eq('id', userId)
    .maybeSingle()

  if (error) throw error
  if (!data) return null

  const text = (value: unknown) => (typeof value === 'string' ? value.trim() : '')

  return {
    id: String(data.id),
    name: String(data.name || email || 'Vendedor'),
    email: String(data.email || email || ''),
    role: String(data.role || ''),
    isActive: data.is_active !== false,
    phone: text(data.phone),
    employeeCode: text(data.employee_code),
    jobTitle: text(data.job_title),
    documentId: text(data.document_id),
    photoUrl: text(data.photo_url),
    hireDate: data.hire_date ? String(data.hire_date) : null,
  }
}

function sameProfile(a: StaffProfile, b: StaffProfile) {
  return (Object.keys(a) as Array<keyof StaffProfile>).every((key) => a[key] === b[key])
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const configured = supabaseConfigStatus().configured
  const [loading, setLoading] = useState(true)
  const [session, setSession] = useState<Session | null>(null)
  const [profile, setProfile] = useState<StaffProfile | null>(null)
  const [error, setError] = useState<string | null>(null)
  const profileIdRef = useRef<string | null>(null)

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
    profileIdRef.current = next?.id ?? null
    setProfile((prev) => (prev && next && sameProfile(prev, next) ? prev : next))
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
          const loaded = await loadProfile(data.session.user.id, data.session.user.email)
          profileIdRef.current = loaded?.id ?? null
          setProfile(loaded)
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

    const { data: sub } = supabase.auth.onAuthStateChange((event, nextSession) => {
      if (!nextSession?.user) {
        profileIdRef.current = null
        setSession(null)
        setProfile(null)
        return
      }
      const userId = nextSession.user.id
      // Al volver a la app Supabase vuelve a emitir SIGNED_IN / TOKEN_REFRESHED
      // del mismo usuario. Se actualiza el token pero NO se recrea el perfil
      // (eso desmontaba los formularios y se perdían los datos).
      setSession((prev) => {
        if (
          prev &&
          prev.user.id === userId &&
          prev.access_token === nextSession.access_token
        ) {
          return prev
        }
        return nextSession
      })
      const sameUser = profileIdRef.current === userId
      if (sameUser && event !== 'USER_UPDATED') return
      void loadProfile(userId, nextSession.user.email)
        .then((next) => {
          if (!mounted) return
          if (next) profileIdRef.current = next.id
          setProfile((prev) => (prev && next && sameProfile(prev, next) ? prev : next))
        })
        .catch((err) => {
          setError(err instanceof Error ? err.message : 'No se pudo leer el perfil')
          // Sin red no se cierra la sesión: se conserva el perfil que ya había.
          if (!sameUser) setProfile(null)
        })
    })

    return () => {
      mounted = false
      sub.subscription.unsubscribe()
    }
  }, [])

  const signIn = useCallback(async (username: string, accessKey: string) => {
    const supabase = getSupabase()
    if (!supabase) throw new Error('Configura mobile/.env con la URL y la clave anónima de Supabase')
    setError(null)
    const code = username.trim().toUpperCase()
    if (!code || code.includes('@')) {
      throw new Error('Entra con el usuario que te dio el administrador, por ejemplo LUISFERCUNPAC753.')
    }
    const authEmail = `${code.toLowerCase()}@personal.apolo.invalid`
    const { data, error: signError } = await supabase.auth.signInWithPassword({
      email: authEmail,
      password: accessKey.trim(),
    })
    if (signError) {
      const detail = signError.message || ''
      if (/invalid login|invalid credentials|email/i.test(detail)) {
        throw new Error('Usuario o clave incorrectos.')
      }
      throw new Error('No se pudo entrar. Revisa el usuario y la clave.')
    }
    if (!data.user) throw new Error('No se obtuvo sesión')

    const next = await loadProfile(data.user.id, data.user.email)
    if (!next || !next.isActive) {
      await supabase.auth.signOut()
      throw new Error('Tu cuenta no está activa en Apolo')
    }
    if (!['vendor', 'supervisor', 'admin', 'repartidor'].includes(next.role)) {
      await supabase.auth.signOut()
      throw new Error('Esta app es solo para el personal de campo')
    }
    profileIdRef.current = next.id
    setSession(data.session)
    setProfile(next)
  }, [])

  const signOut = useCallback(async () => {
    const supabase = getSupabase()
    if (!supabase) return
    await supabase.auth.signOut()
    profileIdRef.current = null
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
