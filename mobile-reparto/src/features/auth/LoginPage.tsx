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
    <div className="ap-app">
      <div className="ap-login">
        <div className="ap-login-brand">
          <div className="ap-login-mark" aria-hidden="true">
            <span />
          </div>
          <div className="ap-login-brand-copy">
            <strong>APOLO</strong>
            <span>Reparto · campo</span>
          </div>
        </div>

        <div className="ap-login-panel">
          <h1 className="ap-title">Entrar</h1>
          <p className="ap-sub">
            Usa el usuario y la clave que te dio logística. No necesitas correo.
          </p>

          <form className="ap-login-form" onSubmit={onSubmit}>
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
                autoComplete="username"
                placeholder="REPPILOTO001"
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
                autoComplete="current-password"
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

            <button
              className="ap-btn ap-btn-primary ap-btn-block"
              type="submit"
              disabled={submitting || !configured}
            >
              {submitting ? 'Entrando…' : 'Entrar a mi ruta'}
            </button>
          </form>
        </div>

        <p className="ap-login-foot">Apolo Lubricantes · app del repartidor</p>
      </div>
    </div>
  )
}
