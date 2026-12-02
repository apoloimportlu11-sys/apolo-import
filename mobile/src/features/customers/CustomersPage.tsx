import { useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { EmptyState, ErrorState } from '../../components/feedback/Status.tsx'
import { Button } from '../../components/ui/Button.tsx'
import { usePortfolio } from '../../hooks/usePortfolio.tsx'

export function CustomersPage() {
  const { customers, error, refresh } = usePortfolio()
  const [query, setQuery] = useState('')

  const filtered = useMemo(() => {
    const needle = query.trim().toLowerCase()
    if (!needle) return customers
    return customers.filter((customer) =>
      [customer.tradeName, customer.contact, customer.zone, customer.city, customer.address]
        .join(' ')
        .toLowerCase()
        .includes(needle),
    )
  }, [customers, query])

  if (error) {
    return (
      <ErrorState
        title="No se pudo cargar la cartera"
        body={error}
        action={
          <Button tone="quiet" onClick={() => void refresh()}>
            Reintentar
          </Button>
        }
      />
    )
  }

  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Clientes</h1>
        <p className="mt-1 text-sm text-muted">
          {customers.length === 0
            ? 'Todavía no tienes clientes asignados.'
            : `${customers.length} cliente${customers.length === 1 ? '' : 's'} de tu cartera.`}
        </p>
      </div>
      <label className="flex flex-col gap-1 text-sm">
        Buscar
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          className="min-h-11 border border-line bg-bg px-3 text-base text-ink"
          placeholder="Nombre, zona o ciudad"
        />
      </label>
      {filtered.length === 0 ? (
        <EmptyState
          title={customers.length === 0 ? 'Sin cartera' : 'Nada coincide'}
          body={
            customers.length === 0
              ? 'Cuando un admin te asigne clientes, aparecerán aquí.'
              : 'No hay un cliente con ese texto en tu cartera.'
          }
          action={
            query ? (
              <Button tone="quiet" onClick={() => setQuery('')}>
                Limpiar búsqueda
              </Button>
            ) : undefined
          }
        />
      ) : (
        <ul className="border-t border-line">
          {filtered.map((customer) => (
            <li key={customer.id} className="border-b border-line">
              <Link className="flex min-h-16 items-center justify-between gap-3 py-2" to={`/clientes/${customer.id}`}>
                <span>
                  <span className="block font-medium">{customer.tradeName}</span>
                  <span className="block text-sm text-muted">{customer.contact}</span>
                </span>
                <span className="text-sm text-muted">{customer.zone}</span>
              </Link>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}
