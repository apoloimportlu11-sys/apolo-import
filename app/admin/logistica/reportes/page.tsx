"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { ArrowLeft, BarChart3, Loader2, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { createBrowserSupabase } from "@/lib/supabase-client";
import {
  fetchLogisticsKpis,
  isLogisticsSchemaMissing,
  type LogisticsKpis,
  type ReportRange,
} from "@/lib/logistics/reports";
import { ORDER_STATUS_LABELS, type OrderStatus } from "@/lib/logistics/orders";

const RANGES: ReportRange[] = [7, 30, 90];
const nf = new Intl.NumberFormat("es-PE");

function KpiCard({
  label,
  value,
  hint,
}: {
  label: string;
  value: string;
  hint?: string;
}) {
  return (
    <div className="rounded-2xl border border-[var(--admin-line)] bg-[var(--admin-panel)] p-4">
      <p className="text-xs font-semibold uppercase tracking-wide text-[var(--admin-muted)]">{label}</p>
      <p className="mt-2 text-2xl font-semibold text-[var(--admin-ink)]">{value}</p>
      {hint && <p className="mt-1 text-xs text-[var(--admin-faint)]">{hint}</p>}
    </div>
  );
}

export default function LogisticaReportesPage() {
  const supabase = useMemo(() => createBrowserSupabase(), []);
  const [range, setRange] = useState<ReportRange>(30);
  const [kpis, setKpis] = useState<LogisticsKpis | null>(null);
  const [loading, setLoading] = useState(true);
  const [schemaMissing, setSchemaMissing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchLogisticsKpis(supabase, range);
      setKpis(data);
      setSchemaMissing(false);
    } catch (e: unknown) {
      const err = e as { message?: string };
      if (isLogisticsSchemaMissing(err) || /orders|delivery_routes|sales_visits/i.test(err.message || "")) {
        setSchemaMissing(true);
        setKpis(null);
      } else {
        toast.error(err.message || "No se pudieron cargar reportes");
      }
    } finally {
      setLoading(false);
    }
  }, [supabase, range]);

  useEffect(() => {
    void load();
  }, [load]);

  const statusRows = useMemo(() => {
    if (!kpis) return [];
    return Object.entries(kpis.ordersByStatus)
      .map(([status, count]) => ({
        status,
        label: ORDER_STATUS_LABELS[status as OrderStatus] || status,
        count,
      }))
      .sort((a, b) => b.count - a.count);
  }, [kpis]);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <Link
            href="/admin/logistica"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--admin-muted)] hover:text-[var(--admin-ink)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Centro logístico
          </Link>
          <div className="flex items-center gap-2">
            <BarChart3 className="h-5 w-5 text-[var(--admin-accent)]" />
            <h1 className="text-2xl font-semibold text-[var(--admin-ink)]">Reportes logísticos</h1>
          </div>
          <p className="max-w-xl text-sm text-[var(--admin-muted)]">
            KPIs de pedidos, entregas, visitas, picking y stock por almacén.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {RANGES.map((value) => (
            <button
              key={value}
              type="button"
              onClick={() => setRange(value)}
              className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
                range === value
                  ? "bg-[var(--admin-accent)] text-black"
                  : "border border-[var(--admin-line)] text-[var(--admin-muted)]"
              }`}
            >
              {value}d
            </button>
          ))}
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-2 rounded-lg border border-[var(--admin-line)] px-3 py-2 text-sm"
          >
            <RefreshCw className="h-4 w-4" />
            Actualizar
          </button>
        </div>
      </div>

      {schemaMissing && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 text-sm text-amber-100">
          Faltan tablas de logística. Ejecuta las migraciones SQL de las fases 1–5.
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-[var(--admin-muted)]">
          <Loader2 className="h-4 w-4 animate-spin" />
          Calculando KPIs…
        </div>
      ) : !kpis ? null : (
        <>
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard label="Pedidos" value={nf.format(kpis.ordersTotal)} hint={`Últimos ${range} días`} />
            <KpiCard
              label="Éxito de entrega"
              value={kpis.deliverySuccessRate == null ? "—" : `${kpis.deliverySuccessRate}%`}
              hint={`${nf.format(kpis.ordersDelivered)} entregados / ${nf.format(
                kpis.ordersDelivered + kpis.ordersFailed + kpis.ordersPartial
              )} cerrados`}
            />
            <KpiCard
              label="Cotiz. → pedido"
              value={kpis.conversionRate == null ? "—" : `${kpis.conversionRate}%`}
              hint={`${nf.format(kpis.quotesConverted)} de ${nf.format(kpis.quotesTotal)}`}
            />
            <KpiCard label="Visitas" value={nf.format(kpis.visitsTotal)} hint="Check-ins comerciales" />
          </div>

          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            <KpiCard label="Rutas" value={nf.format(kpis.routesTotal)} hint={`${nf.format(kpis.routesInProgress)} en curso`} />
            <KpiCard label="Rutas cerradas" value={nf.format(kpis.routesClosed)} />
            <KpiCard
              label="Paradas entregadas"
              value={`${nf.format(kpis.stopsDelivered)}/${nf.format(kpis.stopsTotal)}`}
            />
            <KpiCard
              label="Picking"
              value={nf.format(kpis.pickListsCompleted)}
              hint={`${nf.format(kpis.pickListsOpen)} abiertos · ${nf.format(kpis.transfersConfirmed)} transferencias`}
            />
          </div>

          <div className="grid gap-4 lg:grid-cols-2">
            <section className="rounded-2xl border border-[var(--admin-line)] bg-[var(--admin-panel)] p-5">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--admin-muted)]">
                Pedidos por estado
              </h2>
              {statusRows.length === 0 ? (
                <p className="mt-3 text-sm text-[var(--admin-muted)]">Sin pedidos en el período.</p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {statusRows.map((row) => (
                    <li key={row.status} className="flex items-center justify-between text-sm">
                      <span className="text-[var(--admin-ink)]">{row.label}</span>
                      <span className="font-semibold text-[var(--admin-accent)]">{nf.format(row.count)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>

            <section className="rounded-2xl border border-[var(--admin-line)] bg-[var(--admin-panel)] p-5">
              <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--admin-muted)]">
                Visitas por vendedor
              </h2>
              {kpis.visitsBySeller.length === 0 ? (
                <p className="mt-3 text-sm text-[var(--admin-muted)]">Sin visitas en el período.</p>
              ) : (
                <ul className="mt-3 space-y-2">
                  {kpis.visitsBySeller.map((row) => (
                    <li key={row.sellerId} className="flex items-center justify-between text-sm">
                      <span className="text-[var(--admin-ink)]">{row.sellerName}</span>
                      <span className="font-semibold text-[var(--admin-accent)]">{nf.format(row.count)}</span>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </div>

          <section className="rounded-2xl border border-[var(--admin-line)] bg-[var(--admin-panel)] p-5">
            <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--admin-muted)]">
              Stock por almacén (actual)
            </h2>
            {kpis.warehouseUnits.length === 0 ? (
              <p className="mt-3 text-sm text-[var(--admin-muted)]">Sin almacenes.</p>
            ) : (
              <div className="mt-3 grid gap-3 sm:grid-cols-2">
                {kpis.warehouseUnits.map((wh) => (
                  <div key={wh.warehouseId} className="rounded-xl border border-[var(--admin-line)] px-4 py-3">
                    <p className="font-medium text-[var(--admin-ink)]">
                      {wh.code} · {wh.name}
                    </p>
                    <p className="mt-1 text-sm text-[var(--admin-muted)]">
                      {nf.format(wh.units)} unidades · {nf.format(wh.skus)} SKUs
                    </p>
                  </div>
                ))}
              </div>
            )}
          </section>
        </>
      )}
    </div>
  );
}
