import { Link, useLocation } from 'react-router-dom'
import { EmptyState } from '../../components/feedback/Status.tsx'
import { usePortfolio } from '../../hooks/usePortfolio.tsx'

export function VisitsPage() {
  const history = useLocation().pathname === '/historial'
  const { customers } = usePortfolio()

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{history ? 'Historial' : 'Visitas'}</h1>
        <p className="mt-1 text-sm text-muted">
          La sincronización de visitas reales llega en el siguiente paso. Mientras tanto puedes abrir
          un cliente de tu cartera.
        </p>
      </div>
      {customers.length === 0 ? (
        <EmptyState title="Sin clientes" body="No hay visitas que mostrar hasta tener cartera." />
      ) : (
        <ul className="border-t border-line">
          {customers.map((customer) => (
            <li key={customer.id} className="border-b border-line py-3">
              <Link className="inline-flex min-h-11 items-center font-medium" to={`/clientes/${customer.id}`}>
                {customer.tradeName}
              </Link>
              <p className="text-sm text-muted">{customer.zone}</p>
              <Link
                className="mt-2 inline-flex min-h-11 items-center text-sm text-primary"
                to={`/visitas/nueva?cliente=${customer.id}`}
              >
                Registrar visita
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
