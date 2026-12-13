import { PickupStep } from './PickupStep.tsx'
import { useDriverRoute } from '../../hooks/useDriverRoute.ts'

export function PickupPage() {
  const { route, loading, error, reload } = useDriverRoute()

  return (
    <section className="ap-screen">
      <header className="ap-head">
        <p className="ap-eyebrow">Jornada</p>
        <h1 className="ap-title ap-title-sm">Recojo en agencia</h1>
        <p className="ap-sub">
          {route ? route.code : 'Verifica los productos antes de salir'}
        </p>
      </header>

      {loading ? (
        <div className="ap-empty">
          <p className="ap-empty-text">Cargando productos…</p>
        </div>
      ) : error ? (
        <div className="ap-empty">
          <p className="ap-empty-title">No se pudo cargar</p>
          <p className="ap-empty-text">{error}</p>
        </div>
      ) : !route || route.stops.length === 0 ? (
        <div className="ap-empty">
          <p className="ap-empty-title">Sin ruta de hoy</p>
          <p className="ap-empty-text">Cuando logística te asigne la ruta, aquí aparecen los productos a recoger.</p>
        </div>
      ) : route.pickupConfirmedAt ? (
        <div className="ap-panel ap-panel-pad">
          <p className="ap-panel-title">Recojo confirmado</p>
          <p className="ap-sub" style={{ marginBottom: 0 }}>
            Los productos de esta ruta ya quedaron verificados.
            {route.pickupNotes ? ` ${route.pickupNotes}` : ''}
          </p>
        </div>
      ) : (
        <PickupStep route={route} onDone={() => void reload()} />
      )}
    </section>
  )
}
