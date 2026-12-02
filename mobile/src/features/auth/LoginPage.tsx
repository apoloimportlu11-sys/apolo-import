import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { Button } from '../../components/ui/Button.tsx'
import { FictionMark } from '../../components/ui/Panel.tsx'
import { useAuth } from '../../hooks/useAuth.tsx'
import { LoadingState } from '../../components/feedback/Status.tsx'

export function LoginPage() {
  const { loading, configured, session, profile, signIn } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (loading) {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-md items-center px-4">
        <LoadingState label="Revisando sesión" />
      </div>
    )
  }

  if (session && profile) {
    return <Navigate to="/" replace />
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault()
    setSubmitting(true)
    setError(null)
    try {
      await signIn(email, password)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar sesión')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="min-h-dvh bg-bg text-ink">
      <div className="mx-auto flex min-h-dvh w-full max-w-md flex-col">
        <header className="bg-graphite text-white" style={{ paddingTop: 'env(safe-area-inset-top)' }}>
          <div className="flex items-stretch">
            <span className="w-1.5 bg-primary" aria-hidden="true" />
            <div className="flex flex-1 items-end justify-between gap-3 px-4 py-4">
              <div>
                <p className="text-xl font-semibold tracking-tight">Apolo</p>
                <p className="text-sm text-white/80">Vendedor</p>
              </div>
              <FictionMark onDark />
            </div>
          </div>
        </header>

        <form className="flex flex-1 flex-col gap-4 px-4 py-6" onSubmit={onSubmit}>
          <div>
            <h1 className="text-2xl font-semibold tracking-tight">Entrar</h1>
            <p className="mt-1 text-sm text-muted">
              Usa la cuenta del vendedor del piloto. Verás solo tu cartera asignada.
            </p>
          </div>

          {!configured ? (
            <p className="border border-primary bg-surface px-3 py-3 text-sm" role="alert">
              Falta configurar `mobile/.env` con `VITE_SUPABASE_URL` y `VITE_SUPABASE_ANON_KEY`.
            </p>
          ) : null}

          <label className="flex flex-col gap-1 text-sm">
            Correo
            <input
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(event) => setEmail(event.target.value)}
              className="min-h-11 border border-line bg-bg px-3 text-base text-ink"
            />
          </label>

          <label className="flex flex-col gap-1 text-sm">
            Contraseña
            <input
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(event) => setPassword(event.target.value)}
              className="min-h-11 border border-line bg-bg px-3 text-base text-ink"
            />
          </label>

          {error ? (
            <p className="border border-primary bg-surface px-3 py-3 text-sm text-primary" role="alert">
              {error}
            </p>
          ) : null}

          <Button type="submit" disabled={submitting || !configured}>
            {submitting ? 'Entrando…' : 'Entrar'}
          </Button>
        </form>
      </div>
    </div>
  )
}
