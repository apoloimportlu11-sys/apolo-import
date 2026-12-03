import { Link } from 'react-router-dom'
import { useAuth } from '../../hooks/useAuth.tsx'
import { usePortfolio } from '../../hooks/usePortfolio.tsx'
import { initials } from '../../components/ui/initials.ts'
import { Icon } from '../../components/ui/Icon.tsx'

function todayLabel() {
  return new Intl.DateTimeFormat('es-PE', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
  }).format(new Date())
}

function greeting() {
  const h = new Date().getHours()
  if (h < 12) return 'Buenos días'
  if (h < 19) return 'Buenas tardes'
  return 'Buenas noches'
}

export function DashboardPage() {
  const { profile } = useAuth()
  const { customers } = usePortfolio()
  const first = profile?.name?.trim().split(/\s+/)[0] || 'Vendedor'
  const count = customers.length
  const nextStops = customers.slice(0, 3)
  const zone = customers[0]?.zone || 'Tu cartera'

  return (
    <section className="ap-screen">
      <header className="ap-head">
        <div className="ap-head-row">
          <div>
            <p className="ap-eyebrow">{todayLabel()}</p>
            <h1 className="ap-title">
              {greeting()}, {first}
            </h1>
            <p className="ap-sub">
              {zone} · {count} cliente{count === 1 ? '' : 's'} asignado{count === 1 ? '' : 's'}
            </p>
          </div>
          <Link className="ap-avatar-btn" to="/perfil" aria-label="Abrir perfil">
            {initials(profile?.name || 'V')}
          </Link>
        </div>
      </header>

      <div className="ap-hero">
        <div className="ap-hero-copy">
          <p className="ap-eyebrow">Cartera asignada</p>
          <p className="ap-hero-title">
            {count} cliente{count === 1 ? '' : 's'}
          </p>
          <p className="ap-hero-sub">
            Las visitas aún no se sincronizan. Aquí verás el avance cuando exista historial real.
          </p>
        </div>
        <div className="ap-ring" role="img" aria-label="Sin meta de visitas registrada">
          <svg viewBox="0 0 90 90" aria-hidden="true">
            <circle cx="45" cy="45" r="37" fill="none" stroke="var(--ap-hero-ring)" strokeWidth="8" />
            <circle
              cx="45"
              cy="45"
              r="37"
              fill="none"
              stroke="var(--ap-red-bright)"
              strokeWidth="8"
              strokeLinecap="round"
              strokeDasharray="232.5"
              strokeDashoffset="232.5"
              transform="rotate(-90 45 45)"
            />
          </svg>
          <div className="ap-ring-label">
            <strong>0%</strong>
            <small>meta</small>
          </div>
        </div>
      </div>

      <div className="ap-statgrid" style={{ marginTop: 12 }}>
        <div className="ap-stat-card">
          <span className="ap-stat-label">Visitas hoy</span>
          <span className="ap-stat-value">
            0<span style={{ fontSize: 15, fontWeight: 700, color: 'var(--ap-muted)' }}>/{count || 0}</span>
          </span>
          <span className="ap-stat-sub">Sin registros guardados</span>
        </div>
        <div className="ap-stat-card">
          <span className="ap-stat-label">Pedidos</span>
          <span className="ap-stat-value">0</span>
          <span className="ap-stat-sub">Sin pedidos en el móvil</span>
        </div>
        <div className="ap-stat-card">
          <span className="ap-stat-label">Paradas</span>
          <span className="ap-stat-value">{count}</span>
          <span className="ap-stat-sub">Clientes por visitar</span>
        </div>
        <div className="ap-stat-card">
          <span className="ap-stat-label">Cartera activa</span>
          <span className="ap-stat-value">{count}</span>
          <span className="ap-stat-sub">Asignados a ti</span>
        </div>
      </div>

      <div className="ap-sec-head">
        <p className="ap-sec-title">Accesos rápidos</p>
      </div>
      <div className="ap-quick">
        <Link to={nextStops[0] ? `/visitas/nueva?cliente=${nextStops[0].id}` : '/clientes'}>
          <span className="ap-qicon">
            <Icon name="clipboard" className="od-icon i-18" />
          </span>
          Registrar visita
        </Link>
        <Link to="/pedidos">
          <span className="ap-qicon">
            <Icon name="bag" className="od-icon i-18" />
          </span>
          Nuevo pedido
        </Link>
        <Link to="/mapa">
          <span className="ap-qicon dark">
            <Icon name="map" className="od-icon i-18" />
          </span>
          Ver mapa
        </Link>
        <Link to="/historial">
          <span className="ap-qicon dark">
            <Icon name="clock" className="od-icon i-18" />
          </span>
          Actividad
        </Link>
      </div>

      <div className="ap-sec-head">
        <p className="ap-sec-title">Próximas paradas</p>
        <Link className="ap-linkbtn" to="/clientes">
          Ver todas <Icon name="chevronRight" className="od-icon i-14" />
        </Link>
      </div>

      {nextStops.length === 0 ? (
        <div className="ap-empty">
          <div className="ap-empty-icon">
            <Icon name="users" className="od-icon i-22" />
          </div>
          <p className="ap-empty-title">Sin cartera</p>
          <p className="ap-empty-text">Cuando te asignen clientes, aparecerán aquí.</p>
        </div>
      ) : (
        <div className="ap-list">
          {nextStops.map((customer, index) => (
            <Link key={customer.id} className="ap-listrow" to={`/clientes/${customer.id}`}>
              <span className="ap-time">
                <strong>{String(index + 1).padStart(2, '0')}</strong>
                <small>STOP</small>
              </span>
              <span className="ap-list-main ap-fill">
                <span className="ap-list-title">{customer.tradeName}</span>
                <span className="ap-list-sub">{customer.address || customer.zone}</span>
              </span>
              <span className="ap-status pending">Pendiente</span>
              <span className="ap-chev">
                <Icon name="chevronRight" className="od-icon i-18" />
              </span>
            </Link>
          ))}
        </div>
      )}
    </section>
  )
}
