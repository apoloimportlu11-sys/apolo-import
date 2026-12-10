import { Link } from 'react-router-dom'
import type { SellerCustomer } from '../../types/customer.ts'
import { initials } from '../ui/initials.ts'
import { Mark } from '../ui/Panel.tsx'

export function CustomerRow({
  customer,
  meta,
}: {
  customer: SellerCustomer
  meta?: string
}) {
  return (
    <Link className="flex min-h-16 items-center gap-3 py-2.5" to={`/clientes/${customer.id}`}>
      <Mark>{initials(customer.tradeName)}</Mark>
      <span className="min-w-0 flex-1">
        <span className="block truncate font-medium">{customer.tradeName}</span>
        <span className="block truncate text-sm text-muted">{customer.contact}</span>
      </span>
      <span className="max-w-24 shrink-0 truncate text-right text-xs font-medium text-muted">
        {meta ?? customer.zone}
      </span>
    </Link>
  )
}
