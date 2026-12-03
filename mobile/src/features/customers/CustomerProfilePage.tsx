import { Link, useParams } from 'react-router-dom'
import { ErrorState } from '../../components/feedback/Status.tsx'
import { Icon } from '../../components/ui/Icon.tsx'
import { initials } from '../../components/ui/initials.ts'
import { usePortfolio } from '../../hooks/usePortfolio.tsx'

export function CustomerProfilePage() {
  const { customerId } = useParams()
  const { findCustomer } = usePortfolio()
  const customer = findCustomer(customerId)

  if (!customer) {
    return (
      <section className="ap-screen">
        <ErrorState
          title="Esa ficha no está"
          body="El cliente no está en tu cartera o el enlace no es válido."
          action={
            <Link className="ap-btn ap-btn-secondary" to="/clientes">
              Volver a clientes
            </Link>
          }
        />
      </section>
    )
  }

  const rows: [string, string][] = [
    ['Contacto', customer.contact || '—'],
    ['Zona', customer.zone || '—'],
    ['Ciudad', customer.city || '—'],
    ['Teléfono', customer.phone || '—'],
    ['Dirección', customer.address || '—'],
    ['Documento', customer.documentId || '—'],
  ]

  return (
    <section className="ap-screen">
      <header className="ap-head">
        <div className="ap-head-row">
          <div className="ap-head-left">
            <Link className="ap-iconbtn" to="/clientes" aria-label="Volver">
              <Icon name="chevronLeft" className="od-icon i-20" />
            </Link>
            <div>
              <p className="ap-eyebrow">Ficha de cliente</p>
              <h1 className="ap-title ap-title-sm">{customer.tradeName}</h1>
            </div>
          </div>
        </div>
      </header>

      <div className="ap-card ap-pad-lg">
        <div className="ap-profile-card">
          <span className="ap-avatar lg red">{initials(customer.tradeName)}</span>
          <div>
            <p className="ap-profile-name">{customer.tradeName}</p>
            <p className="ap-profile-role">{customer.zone}</p>
            <span className="ap-status pending" style={{ marginTop: 8 }}>
              Pendiente
            </span>
          </div>
        </div>
        <div className="ap-divider" />
        <dl style={{ display: 'grid', gap: 10, margin: 0 }}>
          {rows.map(([label, value]) => (
            <div key={label} style={{ display: 'grid', gridTemplateColumns: '92px 1fr', gap: 8, fontSize: 14 }}>
              <dt style={{ color: 'var(--ap-muted)', margin: 0 }}>{label}</dt>
              <dd style={{ margin: 0, fontWeight: 600 }}>{value}</dd>
            </div>
          ))}
        </dl>
      </div>

      <div className="ap-map-actions" style={{ marginTop: 14 }}>
        {customer.phone ? (
          <a className="ap-btn ap-btn-secondary" href={`tel:${customer.phone}`}>
            <Icon name="phone" className="od-icon i-16" />
            Llamar
          </a>
        ) : (
          <button className="ap-btn ap-btn-secondary" type="button" disabled>
            Sin teléfono
          </button>
        )}
        <Link className="ap-btn ap-btn-secondary" to="/mapa">
          <Icon name="navigation" className="od-icon i-16" />
          Cómo llegar
        </Link>
      </div>

      <div className="ap-stack-12" style={{ marginTop: 12 }}>
        <Link className="ap-btn ap-btn-primary ap-btn-block" to={`/visitas/nueva?cliente=${customer.id}`}>
          Registrar visita
        </Link>
        <Link className="ap-btn ap-btn-secondary ap-btn-block" to="/pedidos">
          Crear pedido
        </Link>
      </div>
    </section>
  )
}
