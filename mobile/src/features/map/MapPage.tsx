import { Link } from 'react-router-dom'
import { EmptyState } from '../../components/feedback/Status.tsx'
import { usePortfolio } from '../../hooks/usePortfolio.tsx'

export function MapPage() {
  const { customers } = usePortfolio()
  const withGeo = customers.filter((customer) => customer.lat != null && customer.lng != null)

  if (customers.length === 0) {
    return (
      <EmptyState
        title="Sin clientes en el mapa"
        body="Tu cartera está vacía. Cuando haya asignaciones, aparecerán aquí."
      />
    )
  }

  if (withGeo.length === 0) {
    return (
      <div className="flex flex-col gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">Mapa comercial</h1>
          <p className="mt-1 text-sm text-muted">
            Estos clientes aún no tienen GPS guardado. Mientras tanto, usa la lista.
          </p>
        </div>
        <ul className="border-t border-line">
          {customers.map((customer) => (
            <li key={customer.id} className="border-b border-line">
              <Link className="flex min-h-14 items-center justify-between gap-3 py-2" to={`/clientes/${customer.id}`}>
                <span className="font-medium">{customer.tradeName}</span>
                <span className="text-sm text-muted">{customer.zone}</span>
              </Link>
            </li>
          ))}
        </ul>
      </div>
    )
  }

  const lats = withGeo.map((customer) => Number(customer.lat))
  const lngs = withGeo.map((customer) => Number(customer.lng))
  const minLat = Math.min(...lats)
  const maxLat = Math.max(...lats)
  const minLng = Math.min(...lngs)
  const maxLng = Math.max(...lngs)

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Mapa comercial</h1>
        <p className="mt-1 text-sm text-muted">
          Esquema de tu cartera. {customers.length - withGeo.length > 0
            ? `${customers.length - withGeo.length} sin coordenadas.`
            : 'Todos con coordenadas.'}
        </p>
      </div>
      <div className="relative aspect-[4/5] overflow-hidden bg-graphite text-white">
        <svg className="absolute inset-0 h-full w-full" viewBox="0 0 100 100" aria-hidden="true">
          <path d="M10 20 H90 M10 50 H90 M10 80 H90 M25 8 V92 M55 8 V92 M78 8 V92" stroke="#2c323c" strokeWidth="1.2" />
          <path d="M18 88 C 30 60, 48 55, 82 16" fill="none" stroke="#ffd000" strokeWidth="0.8" />
        </svg>
        {withGeo.map((customer) => {
          const x = 12 + ((Number(customer.lng) - minLng) / (maxLng - minLng || 1)) * 76
          const y = 12 + ((maxLat - Number(customer.lat)) / (maxLat - minLat || 1)) * 76
          return (
            <Link
              key={customer.id}
              to={`/clientes/${customer.id}`}
              className="absolute flex -translate-x-1/2 -translate-y-1/2 flex-col items-center"
              style={{ left: `${x}%`, top: `${y}%` }}
            >
              <span className="h-3 w-3 rounded-full border-2 border-accent bg-primary" />
              <span className="mt-1 max-w-24 text-center text-[11px] leading-tight text-white">
                {customer.zone}
              </span>
            </Link>
          )
        })}
      </div>
    </div>
  )
}
