import { Navigate, Outlet } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth.tsx'
import { PortfolioProvider } from '../../hooks/usePortfolio.tsx'
import { StaffSetupPage } from '../../features/profile/StaffSetupPage.tsx'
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

  const phoneReady = profile.phone.replace(/\D/g, '').length >= 6
  const mustFinishProfile =
    (profile.role === 'vendor' || profile.role === 'supervisor' || profile.role === 'repartidor') &&
    (!profile.photoUrl || !phoneReady)
  if (mustFinishProfile) {
    return <StaffSetupPage />
  }

  return (
    <PortfolioProvider>
      <Outlet />
    </PortfolioProvider>
  )
}
