import { Link } from 'react-router-dom'
import { Panel } from '../../components/ui/Panel.tsx'
import { useAuth } from '../../hooks/useAuth.tsx'
import { usePortfolio } from '../../hooks/usePortfolio.tsx'

export function DashboardPage() {
  const { profile } = useAuth()
  const { customers } = usePortfolio()
  const preview = customers.slice(0, 3)

  return (
    <div className="flex flex-col gap-5">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{profile?.name || 'Vendedor'}</h1>
        <p className="mt-1 text-sm text-muted">
          {profile?.role === 'vendor' ? 'Vendedor' : profile?.role}. Cartera asignada: {customers.length}.
        </p>
      </div>
      <Panel>
        <div className="border-l-4 border-primary px-4 py-4">
          <h2 className="text-base font-semibold">Hoy en tu cartera</h2>
          <p className="mt-1 text-sm text-muted">
            {customers.length === 0
              ? 'Cuando te asignen clientes, saldrán aquí.'
              : 'Los primeros de tu lista, listos para visitar.'}
          </p>
          {preview.length > 0 ? (
            <ol className="mt-4 flex flex-col">
              {preview.map((customer, index) => (
                <li key={customer.id} className="grid grid-cols-[3.5rem_1fr] gap-3 border-t border-line py-3">
                  <span className="text-sm font-medium">{String(index + 1).padStart(2, '0')}</span>
                  <div>
                    <p className="text-xs text-muted">{customer.zone}</p>
                    <Link className="mt-1 inline-flex min-h-11 items-center font-medium" to={`/clientes/${customer.id}`}>
                      {customer.tradeName}
                    </Link>
                  </div>
                </li>
              ))}
            </ol>
          ) : null}
        </div>
      </Panel>
      <Link className="inline-flex min-h-11 items-center text-sm font-medium text-primary" to="/clientes">
        Ver todos los clientes
      </Link>
    </div>
  )
}
