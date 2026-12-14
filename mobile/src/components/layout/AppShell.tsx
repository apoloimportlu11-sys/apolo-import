import { useEffect, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth.tsx'
import { usePortfolio } from '../../hooks/usePortfolio.tsx'
import { useGps } from '../../hooks/useGps.tsx'
import { useTracking } from '../../hooks/useTracking.tsx'
import { LoadingState } from '../feedback/Status.tsx'
import { BreakBanner } from '../break/BreakBanner.tsx'
import { BottomNav } from '../navigation/BottomNav.tsx'
import { Icon } from '../ui/Icon.tsx'
import { countPendingVisits, flushPendingVisits } from '../../services/offlineQueue.ts'
import { getSupabase, supabaseConfigStatus } from '../../services/supabase.ts'

/** Solo pantallas stack ocultan la barra; actividad/historial la mantiene. */
const stack = /^\/(clientes\/nuevo|clientes\/[^/]+|visitas\/nueva|pedidos\/nuevo|reparto)/

export function AppShell() {
  const location = useLocation()
  const { profile } = useAuth()
  const { loading: portfolioLoading, customers } = usePortfolio()
  // Solo bloquea la pantalla en la primera carga: un refresco nunca debe desmontar el formulario.
  const showInitialLoading = portfolioLoading && customers.length === 0
  const gps = useGps()
  const tracking = useTracking()
  const nested = stack.test(location.pathname)
  const connection = supabaseConfigStatus()
  const [pendingOffline, setPendingOffline] = useState(0)
  const online = connection.configured && (typeof navigator === 'undefined' || navigator.onLine)

  useEffect(() => {
    let alive = true
    const refreshCount = () => {
      void countPendingVisits().then((n) => {
        if (alive) setPendingOffline(n)
      })
    }
    refreshCount()
    const flush = () => {
      const supabase = getSupabase()
      if (!supabase || !profile) return
      void flushPendingVisits(supabase).then(() => refreshCount())
    }
    window.addEventListener('online', flush)
    window.addEventListener('focus', flush)
    if (navigator.onLine) flush()
    const timer = window.setInterval(refreshCount, 15000)
    return () => {
      alive = false
      window.removeEventListener('online', flush)
      window.removeEventListener('focus', flush)
      window.clearInterval(timer)
    }
  }, [profile?.id])

  return (
    <div
      className="ap-app"
      style={{
        paddingTop: 'env(safe-area-inset-top)',
      }}
    >
      {nested ? null : (
        <div className="ap-netbar" style={{ pointerEvents: 'none' }} aria-label="Estado del dispositivo">
          <span className={`ap-net-item ${online ? '' : 'is-offline'}`}>
            <span className="ap-dot" aria-hidden="true" />
            {!connection.configured
              ? 'Sin configuración'
              : online
                ? pendingOffline
                  ? `En línea · ${pendingOffline} cola`
                  : 'En línea'
                : pendingOffline
                  ? `Offline · ${pendingOffline} cola`
                  : 'Offline'}
          </span>
          <span className="ap-net-sep" aria-hidden="true" />
          <span className={`ap-net-item ${gps.status === 'on' ? 'is-ok' : 'is-warn'}`}>
            <Icon name="navigation" className="od-icon i-14" />
            {gps.label}
          </span>
          <span className="ap-net-sep" aria-hidden="true" />
          <span className={`ap-net-item ${tracking.enabled ? 'is-ok' : ''}`}>
            <Icon name="cloud" className="od-icon i-14" />
            {tracking.paused
              ? 'Traza en pausa'
              : tracking.enabled
                ? tracking.pendingCount > 0
                  ? `Traza · ${tracking.pendingCount} por subir`
                  : tracking.sentCount > 0
                    ? `Traza · ${tracking.sentCount}`
                    : 'Traza ON'
                : 'Traza off'}
          </span>
        </div>
      )}

      <BreakBanner />

      <main className="ap-scroll">
        {showInitialLoading ? (
          <div className="ap-screen">
            <LoadingState label="Cargando tu cartera" />
          </div>
        ) : (
          <Outlet />
        )}
      </main>

      {nested ? null : <BottomNav />}
    </div>
  )
}
