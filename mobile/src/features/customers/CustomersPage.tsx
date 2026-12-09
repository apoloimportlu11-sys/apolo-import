import { useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { EmptyState, ErrorState } from '../../components/feedback/Status.tsx'
import { Icon } from '../../components/ui/Icon.tsx'
import { initials } from '../../components/ui/initials.ts'
import { useAuth } from '../../hooks/useAuth.tsx'
import { usePortfolio } from '../../hooks/usePortfolio.tsx'
import { fetchSellerCoverageZones } from '../../services/coverageZones.ts'
import { getSupabase } from '../../services/supabase.ts'

export function CustomersPage() {
  const { profile } = useAuth()
  const { customers, error, refresh } = usePortfolio()
  const [query, setQuery] = useState('')
  const [coverageLabel, setCoverageLabel] = useState<string | null>(null)

  useEffect(() => {
    const supabase = getSupabase()
    if (!supabase || !profile?.id) return
    let alive = true
    void fetchSellerCoverageZones(supabase, profile.id)
      .then((zones) => {
        if (!alive) return
        setCoverageLabel(
          zones.length === 0
            ? null
            : zones.length === 1
              ? zones[0].name
              : `${zones.length} zonas`,
        )
      })
      .catch(() => {
        if (alive) setCoverageLabel(null)
      })
    return () => {
      alive = false
    }
  }, [profile?.id])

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

  const groups = useMemo(() => {
    const buckets = new Map<string, typeof filtered>()
    for (const customer of filtered) {
      const zone = customer.zone || 'Sin zona'
      const list = buckets.get(zone) || []
      list.push(customer)
      buckets.set(zone, list)
    }
    return [...buckets.entries()].sort((a, b) => b[1].length - a[1].length || a[0].localeCompare(b[0], 'es'))
  }, [filtered])

  if (error) {
    return (
      <section className="ap-screen">
        <ErrorState
          title="No se pudo cargar la cartera"
          body={error}
          action={
            <button className="ap-btn ap-btn-secondary" type="button" onClick={() => void refresh()}>
              Reintentar
            </button>
          }
        />
      </section>
    )
  }

  return (
    <section className="ap-screen">
      <header className="ap-head">
        <div className="ap-head-row">
          <div>
            <p className="ap-eyebrow">
              Cartera · {customers.length} asignados
              {coverageLabel ? ` · cobertura ${coverageLabel}` : ''}
            </p>
            <h1 className="ap-title">Clientes</h1>
            <p className="ap-sub">
              Asignados + los que registres en calle. La zona de cobertura no agrega locales sola.
            </p>
          </div>
          <div style={{ display: 'flex', gap: 8 }}>
            <Link className="ap-iconbtn red" to="/clientes/nuevo" aria-label="Nuevo establecimiento">
              <Icon name="plus" className="od-icon i-20" />
            </Link>
            <Link className="ap-iconbtn" to="/mapa" aria-label="Ver en el mapa">
              <Icon name="map" className="od-icon i-20" />
            </Link>
          </div>
        </div>
      </header>

      <label className="ap-search">
        <Icon name="search" className="od-icon i-18" />
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Buscar clientes"
          aria-label="Buscar clientes"
        />
        {query ? (
          <button className="ap-search-clear" type="button" aria-label="Limpiar" onClick={() => setQuery('')}>
            <Icon name="x" className="od-icon i-14" />
          </button>
        ) : null}
      </label>

      {filtered.length === 0 ? (
        <EmptyState
          title={customers.length === 0 ? 'Sin cartera' : 'Sin resultados'}
          body={
            customers.length === 0
              ? 'Sin locales en customer_assignments. La cobertura geográfica no agrega clientes sola: el admin asigna en Logística → Cartera, o das de alta uno en calle.'
              : 'Prueba con otro nombre o quita los filtros.'
          }
          action={
            customers.length === 0 ? (
              <Link className="ap-btn ap-btn-primary" to="/clientes/nuevo">
                Nuevo establecimiento
              </Link>
            ) : undefined
          }
        />
      ) : (
        <div className="ap-list" style={{ marginTop: 14 }}>
          {groups.map(([zone, rows]) => (
            <div key={zone}>
              <p className="ap-eyebrow" style={{ margin: '14px 2px 8px' }}>
                {zone} · {rows.length}
              </p>
              {rows.map((customer) => {
                const hasGps = customer.lat != null && customer.lng != null
                return (
                  <div key={customer.id} className="ap-listrow" style={{ flexWrap: 'wrap' }}>
                    <Link
                      className="ap-avatar"
                      to={
                        hasGps
                          ? `/mapa?cliente=${encodeURIComponent(customer.id)}`
                          : `/clientes/${customer.id}`
                      }
                      aria-label={hasGps ? 'Ver en mapa' : 'Editar ficha'}
                    >
                      {initials(customer.tradeName)}
                    </Link>
                    <Link
                      className="ap-client-main ap-fill"
                      to={
                        hasGps
                          ? `/mapa?cliente=${encodeURIComponent(customer.id)}`
                          : `/clientes/${customer.id}`
                      }
                      style={{ textDecoration: 'none', color: 'inherit' }}
                    >
                      <span className="ap-rowline">
                        <span className="ap-client-name">{customer.tradeName}</span>
                      </span>
                      <span className="ap-client-meta">{customer.contact || 'Sin contacto'}</span>
                      <span className="ap-client-addr">
                        {customer.address || customer.city || zone}
                        {hasGps ? ' · ver mapa' : ''}
                      </span>
                    </Link>
                    {hasGps ? (
                      <Link
                        className="ap-linkbtn"
                        to={`/mapa/navegar?cliente=${encodeURIComponent(customer.id)}`}
                      >
                        Navegar
                      </Link>
                    ) : null}
                    <Link className="ap-linkbtn" to={`/clientes/${customer.id}`}>
                      Editar
                    </Link>
                  </div>
                )
              })}
            </div>
          ))}
        </div>
      )}
    </section>
  )
}
