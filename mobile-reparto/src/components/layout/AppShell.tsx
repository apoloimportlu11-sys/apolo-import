import { Outlet, useLocation } from 'react-router-dom'
import { useGps } from '../../hooks/useGps.tsx'
import { useTracking } from '../../hooks/useTracking.tsx'
import { BottomNav } from '../navigation/BottomNav.tsx'
import { Icon } from '../ui/Icon.tsx'
import { supabaseConfigStatus } from '../../services/supabase.ts'

/** Pantallas stack ocultan la barra inferior. */
const stack = /^\/(parada\/[^/]+|mapa\/navegar)/

export function AppShell() {
  const location = useLocation()
  const gps = useGps()
  const tracking = useTracking()
  const nested = stack.test(location.pathname)
  const connection = supabaseConfigStatus()
  const online = connection.configured && (typeof navigator === 'undefined' || navigator.onLine)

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
                ? 'En línea'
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
            {tracking.enabled
              ? tracking.sentCount > 0
                ? `Traza · ${tracking.sentCount}`
                : 'Traza ON'
              : 'Traza off'}
          </span>
        </div>
      )}

      <main className="ap-scroll">
        <Outlet />
      </main>

      {nested ? null : <BottomNav />}
    </div>
  )
}
