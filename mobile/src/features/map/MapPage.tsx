import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../../components/ui/Icon.tsx'
import { usePortfolio } from '../../hooks/usePortfolio.tsx'

export function MapPage() {
  const { customers } = usePortfolio()
  const withGeo = customers.filter((customer) => customer.lat != null && customer.lng != null)
  const [selectedId, setSelectedId] = useState<string | null>(withGeo[0]?.id ?? customers[0]?.id ?? null)
  const selected = customers.find((customer) => customer.id === selectedId) ?? customers[0]

  return (
    <section className="ap-screen">
      <header className="ap-head">
        <div className="ap-head-row">
          <div>
            <p className="ap-eyebrow">Ruta de hoy</p>
            <h1 className="ap-title">Mapa</h1>
            <p className="ap-sub">
              {withGeo.length > 0
                ? `${withGeo.length} con coordenadas · ilustrativo`
                : 'Sin GPS en cartera · vista de lista'}
            </p>
          </div>
        </div>
      </header>

      {withGeo.length > 0 ? (
        <div className="ap-map-card">
          <div className="ap-map-top">
            <span className="ap-map-pill">Mapa ilustrado · demostración</span>
          </div>
          <svg className="ap-map-svg" viewBox="0 0 376 320" preserveAspectRatio="xMidYMid slice" aria-hidden="true">
            <rect width="376" height="320" fill="var(--ap-map-bg)" />
            <path d="M0 80 H376 M0 160 H376 M0 240 H376 M94 0 V320 M188 0 V320 M282 0 V320" stroke="var(--ap-map-grid)" strokeWidth="1.2" />
            <path d="M40 260 C 100 220, 160 140, 320 80" fill="none" stroke="var(--ap-red)" strokeWidth="3" strokeDasharray="6 5" strokeLinecap="round" />
          </svg>
          {withGeo.map((customer, index) => {
            const lats = withGeo.map((item) => Number(item.lat))
            const lngs = withGeo.map((item) => Number(item.lng))
            const minLat = Math.min(...lats)
            const maxLat = Math.max(...lats)
            const minLng = Math.min(...lngs)
            const maxLng = Math.max(...lngs)
            const x = 18 + ((Number(customer.lng) - minLng) / (maxLng - minLng || 1)) * 64
            const y = 18 + ((maxLat - Number(customer.lat)) / (maxLat - minLat || 1)) * 64
            return (
              <button
                key={customer.id}
                type="button"
                className={`ap-marker${selectedId === customer.id ? ' is-selected' : ''}`}
                style={{ left: `${x}%`, top: `${y}%` }}
                aria-label={customer.tradeName}
                onClick={() => setSelectedId(customer.id)}
              >
                {index + 1}
              </button>
            )
          })}
          {selected ? (
            <div className="ap-map-sheet">
              <div className="ap-map-sheet-head">
                <div>
                  <p className="ap-map-sheet-title">{selected.tradeName}</p>
                  <p className="ap-map-sheet-sub">{selected.address || selected.zone}</p>
                </div>
              </div>
              <div className="ap-map-actions">
                <Link className="ap-btn ap-btn-primary ap-btn-sm" to={`/visitas/nueva?cliente=${selected.id}`}>
                  <Icon name="clipboard" className="od-icon i-16" /> Visitar
                </Link>
                <Link className="ap-btn ap-btn-secondary ap-btn-sm" to={`/clientes/${selected.id}`}>
                  Ver ficha
                </Link>
              </div>
            </div>
          ) : null}
        </div>
      ) : (
        <div className="ap-list">
          <div className="ap-offline" style={{ margin: '0 0 12px' }}>
            <Icon name="alert" className="od-icon i-16" />
            <span>Estos clientes aún no tienen GPS. Mientras tanto, usa la lista.</span>
          </div>
          {customers.map((customer, index) => (
            <button
              key={customer.id}
              type="button"
              className="ap-listrow"
              onClick={() => setSelectedId(customer.id)}
            >
              <span className="ap-time">
                <strong>{index + 1}</strong>
                <small>STOP</small>
              </span>
              <span className="ap-list-main" style={{ flex: 1, minWidth: 0 }}>
                <span className="ap-list-title">{customer.tradeName}</span>
                <span className="ap-list-sub">{customer.zone}</span>
              </span>
              <Link className="ap-linkbtn" to={`/clientes/${customer.id}`} onClick={(e) => e.stopPropagation()}>
                Ficha
              </Link>
            </button>
          ))}
          {customers.length === 0 ? (
            <div className="ap-empty">
              <p className="ap-empty-title">Sin clientes en el mapa</p>
              <p className="ap-empty-text">Tu cartera está vacía.</p>
            </div>
          ) : null}
        </div>
      )}
    </section>
  )
}
