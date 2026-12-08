import { useEffect, useState } from 'react'
import { Link, useLocation } from 'react-router-dom'
import { Icon } from '../../components/ui/Icon.tsx'
import { useAuth } from '../../hooks/useAuth.tsx'
import { usePortfolio } from '../../hooks/usePortfolio.tsx'
import { fetchPortfolioOrders, orderStatusLabel, type SellerOrder } from '../../services/orders.ts'
import { getSupabase } from '../../services/supabase.ts'

export function OrdersPage() {
  const { profile } = useAuth()
  const { customers } = usePortfolio()
  const location = useLocation()
  const justCreated =
    location.state && typeof location.state === 'object' && 'justCreated' in location.state
      ? String((location.state as { justCreated?: string }).justCreated || '')
      : ''
  const [orders, setOrders] = useState<SellerOrder[]>([])
  const [error, setError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    const supabase = getSupabase()
    if (!supabase || !profile) return
    let alive = true
    setLoading(true)
    void fetchPortfolioOrders(
      supabase,
      customers.map((customer) => customer.id),
    )
      .then((rows) => {
        if (alive) setOrders(rows)
      })
      .catch((err) => {
        if (alive) setError(err instanceof Error ? err.message : 'No se pudieron leer los pedidos.')
      })
      .finally(() => {
        if (alive) setLoading(false)
      })
    return () => {
      alive = false
    }
  }, [profile, customers])

  return (
    <section className="ap-screen">
      <header className="ap-head">
        <div className="ap-head-row">
          <div>
            <p className="ap-eyebrow">Cartera del vendedor</p>
            <h1 className="ap-title">Pedidos</h1>
            <p className="ap-sub">Pedidos de tus locales. Logística los ve para alistar.</p>
          </div>
          <Link className="ap-iconbtn red" to="/pedidos/nuevo" aria-label="Registrar pedido">
            <Icon name="plus" className="od-icon i-20" />
          </Link>
        </div>
      </header>

      {justCreated ? (
        <p className="ap-sub" style={{ marginBottom: 12 }}>
          Pedido <strong>{justCreated}</strong> enviado. Ya aparece en logística / admin.
        </p>
      ) : null}
      {error ? <p className="ap-error is-visible">{error}</p> : null}
      {loading ? <p className="ap-sub">Cargando pedidos…</p> : null}
      {!loading && orders.length === 0 ? (
        <div className="ap-empty">
          <div className="ap-empty-icon">
            <Icon name="bag" className="od-icon i-22" />
          </div>
          <p className="ap-empty-title">Sin pedidos</p>
          <p className="ap-empty-text">Cuando registres uno en un establecimiento, aparecerá aquí.</p>
          <Link className="ap-btn ap-btn-primary" to="/pedidos/nuevo" style={{ marginTop: 8 }}>
            Registrar pedido
          </Link>
        </div>
      ) : (
        <div className="ap-list">
          {orders.map((order) => (
            <div key={order.id} className="ap-listrow">
              <span className="ap-list-main ap-fill">
                <span className="ap-list-title">{order.clientName}</span>
                <span className="ap-list-sub">
                  {order.code} · {order.units} und.
                </span>
              </span>
              <span className={`ap-status ${order.status === 'cancelado' || order.status === 'fallido' ? 'danger' : order.status === 'entregado' ? 'ok' : 'pending'}`}>
                {orderStatusLabel(order.status)}
              </span>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
