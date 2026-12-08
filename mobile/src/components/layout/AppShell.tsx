import { Outlet, useLocation } from 'react-router-dom'
import { usePortfolio } from '../../hooks/usePortfolio.tsx'
import { useGps } from '../../hooks/useGps.tsx'
import { useTracking } from '../../hooks/useTracking.tsx'
import { LoadingState } from '../feedback/Status.tsx'
import { BottomNav } from '../navigation/BottomNav.tsx'
import { Icon } from '../ui/Icon.tsx'
import { supabaseConfigStatus } from '../../services/supabase.ts'

/** Solo pantallas stack ocultan la barra; actividad/historial la mantiene. */
const stack = /^\/(clientes\/nuevo|clientes\/[^/]+|visitas\/nueva|pedidos\/nuevo)/

export function AppShell() {
  const location = useLocation()
  const { loading: portfolioLoading } = usePortfolio()
  const gps = useGps()
  const tracking = useTracking()
  const nested = stack.test(location.pathname)
  const connection = supabaseConfigStatus()
  const online = connection.configured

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
            {online ? 'En línea' : 'Sin configuración'}
          </span>
          <span className="ap-net-sep" aria-hidden="true" />
          <span className={`ap-net-item ${gps.status === 'on' ? 'is-ok' : 'is-warn'}`}>
            <Icon name="navigation" className="od-icon i-14" />
            {gps.label}
          </span>
          <span className="ap-net-sep" aria-hidden="true" />
          <span className={`ap-net-item ${tracking.enabled ? 'is-ok' : ''}`}>
            <Icon name="cloud" className="od-icon i-14" />
            {tracking.enabled
              ? tracking.sentCount > 0
                ? `Traza · ${tracking.sentCount}`
                : 'Traza ON'
              : 'Traza off'}
          </span>
        </div>
      )}

      <main className="ap-scroll">
        {portfolioLoading ? (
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
