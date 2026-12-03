import { Link, useLocation } from 'react-router-dom'
import { Icon } from '../../components/ui/Icon.tsx'
import { usePortfolio } from '../../hooks/usePortfolio.tsx'

export function VisitsPage() {
  const history = useLocation().pathname === '/historial'
  const { customers } = usePortfolio()

  return (
    <section className="ap-screen">
      <header className="ap-head">
        <div className="ap-head-row">
          <div>
            <p className="ap-eyebrow">{history ? 'Historial del vendedor' : new Intl.DateTimeFormat('es-PE', { weekday: 'long', day: 'numeric', month: 'long' }).format(new Date())}</p>
            <h1 className="ap-title">{history ? 'Actividad' : 'Visitas'}</h1>
            <p className="ap-sub">
              {history
                ? 'Los movimientos reales aparecerán cuando haya sincronización.'
                : `0 completadas · ${customers.length} pendientes de registrar`}
            </p>
          </div>
          {!history ? (
            <Link
              className="ap-iconbtn red"
              to={customers[0] ? `/visitas/nueva?cliente=${customers[0].id}` : '/clientes'}
              aria-label="Registrar visita"
            >
              <Icon name="plus" className="od-icon i-20" />
            </Link>
          ) : null}
        </div>
      </header>

      {customers.length === 0 ? (
        <div className="ap-empty">
          <div className="ap-empty-icon">
            <Icon name="clipboard" className="od-icon i-22" />
          </div>
          <p className="ap-empty-title">Sin clientes</p>
          <p className="ap-empty-text">No hay visitas que mostrar hasta tener cartera.</p>
        </div>
      ) : history ? (
        <div className="ap-empty">
          <div className="ap-empty-icon">
            <Icon name="clock" className="od-icon i-22" />
          </div>
          <p className="ap-empty-title">Sin actividad aún</p>
          <p className="ap-empty-text">Cuando guardes visitas o pedidos con sync, el historial saldrá aquí.</p>
        </div>
      ) : (
        <div className="ap-list">
          {customers.map((customer, index) => (
            <div key={customer.id} className="ap-listrow" style={{ cursor: 'default' }}>
              <span className="ap-time">
                <strong>{String(index + 1).padStart(2, '0')}</strong>
                <small>HOY</small>
              </span>
              <span className="ap-list-main" style={{ flex: 1, minWidth: 0 }}>
                <span className="ap-list-title">{customer.tradeName}</span>
                <span className="ap-list-sub">{customer.zone}</span>
              </span>
              <span className="ap-status pending">Pendiente</span>
              <Link className="ap-linkbtn" to={`/visitas/nueva?cliente=${customer.id}`}>
                Registrar
              </Link>
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
