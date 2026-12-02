import { EmptyState } from '../../components/feedback/Status.tsx'

export function OrdersPage() {
  return (
    <div className="flex flex-col gap-4">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">Pedidos</h1>
        <p className="mt-1 text-sm text-muted">La creación de pedidos desde el móvil llega después.</p>
      </div>
      <EmptyState
        title="Sin pedidos en el móvil"
        body="Cuando conectemos pedidos, verás aquí solo los tuyos."
      />
    </div>
  )
}
