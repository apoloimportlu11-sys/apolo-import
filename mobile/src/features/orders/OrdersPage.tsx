import { Link } from 'react-router-dom'
import { Icon } from '../../components/ui/Icon.tsx'

export function OrdersPage() {
  return (
    <section className="ap-screen">
      <header className="ap-head">
        <div className="ap-head-row">
          <div>
            <p className="ap-eyebrow">Catálogo Apolo</p>
            <h1 className="ap-title">Pedidos</h1>
            <p className="ap-sub">La creación de pedidos desde el móvil llega después.</p>
          </div>
        </div>
      </header>

      <div className="ap-empty">
        <div className="ap-empty-icon">
          <Icon name="bag" className="od-icon i-22" />
        </div>
        <p className="ap-empty-title">Sin pedidos en el móvil</p>
        <p className="ap-empty-text">
          El diseño de catálogo y carrito está en la plantilla. Cuando conectemos productos, verás aquí solo los tuyos.
        </p>
        <Link className="ap-btn ap-btn-secondary" to="/" style={{ marginTop: 8 }}>
          Volver al inicio
        </Link>
      </div>
    </section>
  )
}
