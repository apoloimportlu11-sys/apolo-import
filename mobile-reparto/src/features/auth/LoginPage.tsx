import { useState, type FormEvent } from 'react'
import { Navigate } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth.tsx'
import { LoadingState } from '../../components/feedback/Status.tsx'

export function LoginPage() {
  const { loading, configured, session, profile, signIn } = useAuth()
  const [username, setUsername] = useState('')
  const [accessKey, setAccessKey] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState<string | null>(null)

  if (loading) {
    return (
      <div className="ap-app" style={{ justifyContent: 'center', padding: '0 20px' }}>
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
      await signIn(username, accessKey)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo iniciar sesión')
    } finally {
      setSubmitting(false)
    }
  }

  return (
    <div className="ap-app" style={{ padding: '24px 20px', overflowY: 'auto' }}>
      <div style={{ marginTop: 'auto', marginBottom: 24, maxWidth: 420, width: '100%', marginInline: 'auto' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 20 }}>
          <span
            aria-hidden="true"
            style={{
              width: 18,
              height: 18,
              background: 'var(--ap-red)',
              clipPath: 'polygon(50% 0, 100% 100%, 0 100%)',
            }}
          />
          <div>
            <p style={{ margin: 0, fontFamily: 'var(--ap-font-display)', fontWeight: 800, letterSpacing: '0.04em' }}>
              APOLO
            </p>
            <p className="ap-sub" style={{ margin: 0 }}>
              Logística · Repartidor
            </p>
          </div>
        </div>
        <h1 className="ap-title">Entrar</h1>
        <p className="ap-sub">App de reparto. Entra con el usuario y la clave que te dio el administrador.</p>
      </div>

      <form className="ap-stack-12" onSubmit={onSubmit} style={{ marginBottom: 'auto', maxWidth: 420, width: '100%', marginInline: 'auto' }}>
        {!configured ? (
          <div className="ap-offline" style={{ margin: 0 }}>
            Falta configurar mobile-reparto/.env con VITE_SUPABASE_URL y VITE_SUPABASE_ANON_KEY.
          </div>
        ) : null}

        <div className="ap-field">
          <label className="ap-label" htmlFor="login-usuario">
            Usuario
          </label>
          <input
            id="login-usuario"
            className="ap-input"
            name="username"
            type="text"
            inputMode="text"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            autoComplete="off"
            placeholder="LUISFERCUNPAC753"
            required
            value={username}
            onChange={(event) => setUsername(event.target.value.toUpperCase())}
          />
        </div>
        <div className="ap-field">
          <label className="ap-label" htmlFor="login-clave">
            Clave
          </label>
          <input
            id="login-clave"
            className="ap-input"
            name="access-key"
            type="text"
            inputMode="text"
            autoCapitalize="characters"
            autoCorrect="off"
            spellCheck={false}
            autoComplete="off"
            placeholder="482913L"
            required
            value={accessKey}
            onChange={(event) => setAccessKey(event.target.value.toUpperCase())}
          />
        </div>

        {error ? (
          <p className="ap-error is-visible" role="alert">
            {error}
          </p>
        ) : null}

        <button className="ap-btn ap-btn-primary ap-btn-block" type="submit" disabled={submitting || !configured}>
          {submitting ? 'Entrando…' : 'Entrar'}
        </button>
      </form>
    </div>
  )
}
