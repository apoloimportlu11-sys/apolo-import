import { Link, useParams } from 'react-router-dom'
import { ErrorState } from '../../components/feedback/Status.tsx'
import { usePortfolio } from '../../hooks/usePortfolio.tsx'

export function CustomerProfilePage() {
  const { customerId } = useParams()
  const { findCustomer } = usePortfolio()
  const customer = findCustomer(customerId)

  if (!customer) {
    return (
      <ErrorState
        title="Esa ficha no está"
        body="El cliente no está en tu cartera o el enlace no es válido."
        action={
          <Link className="inline-flex min-h-11 items-center text-sm font-medium" to="/clientes">
            Volver a clientes
          </Link>
        }
      />
    )
  }

  const rows = [
    ['Contacto', customer.contact],
    ['Zona', customer.zone],
    ['Ciudad', customer.city || '—'],
    ['Teléfono', customer.phone || '—'],
    ['Dirección', customer.address || '—'],
    ['Documento', customer.documentId || '—'],
  ]

  return (
    <div className="flex flex-col gap-5">
      <div>
        <p className="text-sm text-muted">Ficha de cartera</p>
        <h1 className="mt-1 text-2xl font-semibold tracking-tight">{customer.tradeName}</h1>
      </div>
      <dl className="border-t border-line">
        {rows.map(([label, value]) => (
          <div key={label} className="grid grid-cols-[6.5rem_1fr] gap-3 border-b border-line py-3 text-sm">
            <dt className="text-muted">{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
      <Link
        className="inline-flex min-h-11 items-center justify-center bg-primary px-4 text-sm font-medium text-on-primary"
        to={`/visitas/nueva?cliente=${customer.id}`}
      >
        Registrar visita
      </Link>
    </div>
  )
}
