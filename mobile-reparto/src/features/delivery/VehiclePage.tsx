import { VehicleStep } from './VehicleStep.tsx'
import { useDriverRoute } from '../../hooks/useDriverRoute.ts'

export function VehiclePage() {
  const { route, loading, error, reload } = useDriverRoute()

  return (
    <section className="ap-screen">
      <header className="ap-head">
        <p className="ap-eyebrow">Jornada</p>
        <h1 className="ap-title ap-title-sm">Transporte</h1>
        <p className="ap-sub">
          {route ? route.code : 'Placa y foto del vehículo'}
        </p>
      </header>

      {loading ? (
        <div className="ap-empty">
          <p className="ap-empty-text">Cargando…</p>
        </div>
      ) : error ? (
        <div className="ap-empty">
          <p className="ap-empty-title">No se pudo cargar</p>
          <p className="ap-empty-text">{error}</p>
        </div>
      ) : !route || route.stops.length === 0 ? (
        <div className="ap-empty">
          <p className="ap-empty-title">Sin ruta de hoy</p>
          <p className="ap-empty-text">El transporte se registra cuando ya tienes una ruta asignada.</p>
        </div>
      ) : !route.pickupConfirmedAt && route.shiftEnabled ? (
        <div className="ap-panel ap-panel-pad">
          <p className="ap-panel-title">Primero el recojo</p>
          <p className="ap-sub" style={{ marginBottom: 0 }}>
            Confirma los productos en la pestaña Recojo. Después registras la placa y la foto.
          </p>
        </div>
      ) : route.vehicleReportedAt ? (
        <div className="ap-panel ap-panel-pad">
          <p className="ap-panel-title">Transporte registrado</p>
          <p className="ap-sub" style={{ marginBottom: 0 }}>
            Placa {route.vehiclePlate || '—'}
          </p>
        </div>
      ) : (
        <VehicleStep route={route} onDone={() => void reload()} />
      )}
    </section>
  )
}
