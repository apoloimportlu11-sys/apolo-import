import { useCallback, useEffect, useMemo, useState } from 'react'
import { Link } from 'react-router-dom'
import { Icon } from '../../components/ui/Icon.tsx'
import { useAuth } from '../../hooks/useAuth.tsx'
import { getSupabase } from '../../services/supabase.ts'
import {
  closeDriverShift,
  collectionTotals,
  fetchDriverTodayRoute,
  formatRouteDay,
  isRouteDateToday,
  ROUTE_STATUS_LABEL,
  routeKpis,
  sumStopLines,
  type DriverTodayRoute,
  type ProductBucket,
} from '../../services/delivery.ts'

const money = new Intl.NumberFormat('es-PE', {
  style: 'currency',
  currency: 'PEN',
})

function ProductList({ title, rows }: { title: string; rows: ProductBucket[] }) {
  return (
    <section className="ap-panel ap-panel-pad" style={{ marginBottom: 12 }}>
      <h2 className="ap-panel-title">{title}</h2>
      {rows.length === 0 ? (
        <p className="ap-sub" style={{ marginBottom: 0 }}>
          Ninguno
        </p>
      ) : (
        <ul className="ap-list">
          {rows.map((row) => (
            <li key={row.key} className="ap-listrow" style={{ cursor: 'default' }}>
              <span className="ap-list-main">
                <span className="ap-list-title">{row.name}</span>
                {row.unit ? <span className="ap-list-sub">{row.unit}</span> : null}
              </span>
              <strong className="ap-list-title">×{row.quantity}</strong>
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}

export function ShiftReportPage() {
  const { profile } = useAuth()
  const [route, setRoute] = useState<DriverTodayRoute | null>(null)
  const [loading, setLoading] = useState(true)
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

  const load = useCallback(async () => {
    const supabase = getSupabase()
    if (!supabase || !profile?.id) {
      setLoading(false)
      setRoute(null)
      return
    }
    setLoading(true)
    try {
      setRoute(await fetchDriverTodayRoute(supabase, profile.id))
      setError(null)
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cargar el informe')
    } finally {
      setLoading(false)
    }
  }, [profile?.id])

  useEffect(() => {
    void load()
  }, [load])

  const delivered = useMemo(
    () => (route ? sumStopLines(route.stops, ['entregado']) : []),
    [route],
  )
  const partial = useMemo(
    () => (route ? sumStopLines(route.stops, ['parcial']) : []),
    [route],
  )
  const bounced = useMemo(
    () => (route ? sumStopLines(route.stops, ['fallido']) : []),
    [route],
  )
  const totals = useMemo(() => (route ? collectionTotals(route.stops) : null), [route])
  const kpis = useMemo(() => routeKpis(route?.stops || []), [route])
  const closed = route?.status === 'cerrada'

  async function onClose() {
    if (!route || kpis.pending > 0 || closed) return
    const supabase = getSupabase()
    if (!supabase) return
    setSaving(true)
    setNotice(null)
    setError(null)
    try {
      await closeDriverShift(supabase, route.id)
      setNotice('Jornada cerrada.')
      await load()
    } catch (err) {
      setError(err instanceof Error ? err.message : 'No se pudo cerrar la jornada')
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="ap-screen">
      <header className="ap-head">
        <div className="ap-head-row">
          <div>
            <p className="ap-eyebrow">Reparto</p>
            <h1 className="ap-title ap-title-sm">Informe de jornada</h1>
            <p className="ap-sub">
              {route
                ? `${route.code} · ${ROUTE_STATUS_LABEL[route.status] || route.status}${
                    isRouteDateToday(route.routeDate) ? '' : ` · ${formatRouteDay(route.routeDate)}`
                  }`
                : 'Ruta de hoy'}
            </p>
          </div>
          <Link className="ap-iconbtn" to="/" aria-label="Volver a la ruta">
            <Icon name="chevronLeft" className="od-icon i-20" />
          </Link>
        </div>
      </header>

      {loading ? (
        <div className="ap-empty">
          <p className="ap-empty-text">Armando el informe…</p>
        </div>
      ) : error && !route ? (
        <div className="ap-empty">
          <p className="ap-empty-title">No se pudo cargar</p>
          <p className="ap-empty-text">{error}</p>
        </div>
      ) : !route ? (
        <div className="ap-empty">
          <p className="ap-empty-title">Sin ruta hoy</p>
          <p className="ap-empty-text">Cuando logística te asigne una ruta, el informe aparece aquí.</p>
        </div>
      ) : (
        <>
          <ProductList title="Entregados" rows={delivered} />
          <ProductList title="Parciales" rows={partial} />
          <ProductList title="Rebotados" rows={bounced} />

          <section className="ap-panel ap-panel-pad" style={{ marginBottom: 12 }}>
            <h2 className="ap-panel-title">Cobrado</h2>
            <div className="ap-kpi-row">
              <div className="ap-kpi-chip">
                <strong>{money.format(totals?.efectivo || 0)}</strong>
                <span>Efectivo</span>
              </div>
              <div className="ap-kpi-chip">
                <strong>{money.format(totals?.yape || 0)}</strong>
                <span>Yape</span>
              </div>
              <div className="ap-kpi-chip">
                <strong>{money.format(totals?.transferencia || 0)}</strong>
                <span>Transferencia</span>
              </div>
            </div>
            {totals && totals.iap > 0 ? (
              <p className="ap-sub" style={{ marginBottom: 0 }}>
                IAP: {money.format(totals.iap)}
              </p>
            ) : null}
          </section>

          {closed ? (
            <p className="ap-sub">Jornada cerrada.</p>
          ) : kpis.pending > 0 ? (
            <p className="ap-sub">
              Faltan {kpis.pending} {kpis.pending === 1 ? 'local' : 'locales'} por entrega o rebote. El cierre se habilita cuando no quede ninguno abierto.
            </p>
          ) : (
            <button
              type="button"
              className="ap-btn ap-btn-primary ap-btn-block"
              disabled={saving}
              onClick={() => void onClose()}
            >
              {saving ? 'Cerrando…' : 'Cerrar jornada'}
            </button>
          )}

          {notice && !closed ? <p className="ap-sub">{notice}</p> : null}
          {error ? (
            <p className="ap-error is-visible" role="alert">
              {error}
            </p>
          ) : null}
        </>
      )}
    </section>
  )
}
