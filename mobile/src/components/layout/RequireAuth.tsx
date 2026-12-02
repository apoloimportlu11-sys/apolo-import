import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth.tsx'
import { PortfolioProvider } from '../../hooks/usePortfolio.tsx'
import { LoadingState } from '../feedback/Status.tsx'

export function RequireAuth() {
  const { loading, session, profile } = useAuth()

  if (loading) {
    return (
      <div className="mx-auto flex min-h-dvh w-full max-w-md items-center px-4">
        <LoadingState label="Cargando sesión" />
      </div>
    )
  }

  if (!session || !profile) {
    return <Navigate to="/login" replace />
  }

  return (
    <PortfolioProvider>
      <Outlet />
    </PortfolioProvider>
  )
}
