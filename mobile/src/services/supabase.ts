import { createClient, type SupabaseClient } from '@supabase/supabase-js'

export type SupabaseConfigStatus = {
  configured: boolean
  message: string
}

let client: SupabaseClient | null | undefined

export function supabaseConfigStatus(): SupabaseConfigStatus {
  const url = import.meta.env.VITE_SUPABASE_URL?.trim()
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()
  if (!url || !key) {
    return {
      configured: false,
      message: 'Falta VITE_SUPABASE_URL o VITE_SUPABASE_ANON_KEY en mobile/.env',
    }
  }
  return {
    configured: true,
    message: 'Conectado al proyecto Supabase con la clave anónima.',
  }
}

export function getSupabase(): SupabaseClient | null {
  if (client !== undefined) return client
  const url = import.meta.env.VITE_SUPABASE_URL?.trim()
  const key = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()
  if (!url || !key) {
    client = null
    return client
  }
  client = createClient(url, key, {
    auth: {
      persistSession: true,
      autoRefreshToken: true,
      detectSessionInUrl: false,
      storageKey: 'apolo-vendedor-auth',
    },
  })
  return client
}

/** @deprecated Usar getSupabase() */
export function createMobileSupabase(): SupabaseClient | null {
  return getSupabase()
}
