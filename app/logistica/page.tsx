"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  Clock,
  MapPinned,
  Navigation,
  RefreshCw,
  TrendingUp,
  Users,
  XCircle,
} from "lucide-react";
import { createBrowserSupabase } from "@/lib/supabase-client";
import { useAdminRole } from "@/hooks/use-admin-role";
import FieldMapBoard from "@/components/logistica/FieldMapBoard";
import MonitorAlerts, {
  type MonitorAlertItem,
} from "@/components/logistica/MonitorAlerts";
import MonitorKpiStrip, {
  type MonitorKpi,
} from "@/components/logistica/MonitorKpiStrip";
import FieldOrdersFeed from "@/components/logistica/FieldOrdersFeed";
import FieldOutboundFeed from "@/components/logistica/FieldOutboundFeed";
import {
  FieldEmpty,
  FieldError,
  FieldLoading,
} from "@/components/logistica/FieldState";
import {
  LOGISTICS_ROLE_LABELS,
  isLogisticsRole,
} from "@/lib/logistics-access";
import {
  VISIT_OUTCOME_LABELS,
  fetchFieldDashboardStats,
  type FieldDashboardStats,
} from "@/lib/logistics/field-read";
import {
  fetchFieldOrdersFeed,
  type FieldOrderFeedItem,
} from "@/lib/logistics/field-orders";
import {
  fetchFieldOutboundByCustomer,
  type FieldOutboundRow,
} from "@/lib/logistics/field-outbound";

const emptyStats: FieldDashboardStats = {
  establishmentsTotal: 0,
  establishmentsWithGeo: 0,
  locationsMapped: 0,
  visitsTotal: 0,
  visitsLast7Days: 0,
  visitsToday: 0,
  visitsProgrammed: 0,
  visitsCompleted: 0,
  visitsPending: 0,
  visitsFailed: 0,
  sellersInSample: 0,
  geoCoveragePct: null,
  visitsByOutcome: [],
  sellerRanking: [],
  recentVisits: [],
  mapPoints: [],
  visitCheckins: [],
  portfolioEmpty: false,
  schemaMissing: false,
};

function formatDayTime(iso: string) {
  try {
    return new Intl.DateTimeFormat("es-PE", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return "—";
  }
}

function outcomeDot(outcome: string) {
  if (outcome === "realizada" || outcome === "pedido" || outcome === "interes") {
    return "bg-[var(--logistica-success)]";
  }
  if (outcome === "programada") return "bg-[var(--logistica-warning)]";
  if (outcome === "no_encontrado" || outcome === "cancelada") {
    return "bg-[var(--logistica-error)]";
  }
  return "bg-[var(--logistica-primary)]";
}

export default function LogisticaDashboardPage() {
  const supabase = useMemo(() => createBrowserSupabase(), []);
  const { role, userId, loading: roleLoading } = useAdminRole();
  const logisticsRole = isLogisticsRole(role) ? role : null;
  const isManager = logisticsRole === "admin" || logisticsRole === "supervisor";
  const [stats, setStats] = useState<FieldDashboardStats>(emptyStats);
  const [fieldOrders, setFieldOrders] = useState<FieldOrderFeedItem[]>([]);
  const [outbound, setOutbound] = useState<FieldOutboundRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (roleLoading) return;
    setLoading(true);
    setError(null);
    try {
      const [next, orders, outs] = await Promise.all([
        fetchFieldDashboardStats(supabase, { role, userId }),
        fetchFieldOrdersFeed(supabase, { days: 7, limit: 25 }).catch(
          () => [] as FieldOrderFeedItem[]
        ),
        fetchFieldOutboundByCustomer(supabase, { days: 14, limit: 12 }).catch(
          () => [] as FieldOutboundRow[]
        ),
      ]);
      setStats(next);
      setFieldOrders(orders);
      setOutbound(outs);
    } catch (e: unknown) {
      const err = e as { message?: string };
      setError(err.message || "No se pudieron cargar los indicadores");
      setStats(emptyStats);
      setFieldOrders([]);
      setOutbound([]);
    } finally {
      setLoading(false);
    }
  }, [supabase, role, userId, roleLoading]);

  useEffect(() => {
    void load();
  }, [load]);

  const withoutGps = Math.max(
    0,
    stats.establishmentsTotal - stats.establishmentsWithGeo
  );

  const kpis: MonitorKpi[] = [
    {
      label: "Visitas hoy",
      value: stats.visitsToday,
      hint: "Reportes del día",
      icon: Navigation,
      tone: "success",
    },
    {
      label: "Últimos 7 días",
      value: stats.visitsLast7Days,
      hint: `${stats.visitsTotal} en muestra`,
      icon: TrendingUp,
      tone: "primary",
    },
    {
      label: "Pendientes",
      value: stats.visitsPending,
      hint: "Programadas",
      icon: Clock,
      tone: stats.visitsPending > 0 ? "warning" : "primary",
    },
    {
      label: "Fallidas",
      value: stats.visitsFailed,
      hint: "No encontrado / cancelada",
      icon: XCircle,
      tone: stats.visitsFailed > 0 ? "error" : "primary",
    },
    {
      label: "Cobertura GPS",
      value:
        stats.geoCoveragePct == null ? "—" : `${stats.geoCoveragePct}%`,
      hint: `${stats.establishmentsWithGeo}/${stats.establishmentsTotal}`,
      icon: MapPinned,
      tone:
        stats.geoCoveragePct != null && stats.geoCoveragePct < 80
          ? "warning"
          : "success",
    },
    {
      label: "Vendedores",
      value: stats.sellersInSample,
      hint: "Con visitas leídas",
      icon: Users,
      tone: "primary",
    },
  ];

  const fieldOrdersToday = fieldOrders.filter((order) => {
    const created = new Date(order.createdAt);
    const start = new Date();
    start.setHours(0, 0, 0, 0);
    return created >= start;
  }).length;

  const alerts: MonitorAlertItem[] = [];
  if (fieldOrdersToday > 0) {
    alerts.push({
      id: "field-orders",
      title: `${fieldOrdersToday} pedido${fieldOrdersToday === 1 ? "" : "s"} de campo hoy`,
      detail: "Alistar productos — ver feed abajo o Pedidos de campo",
      href: "/logistica/pedidos",
      tone: "warning",
    });
  }
  if (stats.visitsFailed > 0) {
    alerts.push({
      id: "failed",
      title: `${stats.visitsFailed} visitas fallidas`,
      detail: "No encontrado o cancelada — revisar en Visitas",
      href: "/logistica/visitas",
      tone: "error",
    });
  }
  if (stats.visitsPending > 0) {
    alerts.push({
      id: "pending",
      title: `${stats.visitsPending} visitas programadas`,
      detail: "Pendientes de resultado en campo",
      href: "/logistica/visitas",
      tone: "warning",
    });
  }
  if (withoutGps > 0) {
    alerts.push({
      id: "no-gps",
      title: `${withoutGps} establecimientos sin GPS`,
      detail: "Asignar coordenadas desde el mapa de supervisión",
      href: "/logistica/mapa",
      tone: "info",
    });
  }

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 lg:flex-row lg:items-end lg:justify-between">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--logistica-accent)]">
            Monitoreo · reportes de campo
          </p>
          <div className="mt-1.5 flex flex-wrap items-center gap-2.5">
            <h1 className="font-heading text-2xl font-bold tracking-tight text-[var(--logistica-ink)]">
              Centro de control
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--logistica-success-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--logistica-on-success-soft)]">
              <span className="size-1.5 rounded-full bg-[var(--logistica-success)]" />
              En vivo
            </span>
          </div>
          <p className="mt-1 max-w-xl text-sm text-[var(--logistica-muted)]">
            Centro de monitoreo: mapa vivo, pedidos de campo, salidas y cartera
            asignada. La operación de calle (check-in, fotos) ocurre en la app
            móvil; aquí se supervisa y se designa.
          </p>
          {!roleLoading && logisticsRole ? (
            <p className="mt-2 text-xs text-[var(--logistica-faint)]">
              Sesión: {LOGISTICS_ROLE_LABELS[logisticsRole]}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-2 rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] px-3 py-2 text-sm font-medium"
          >
            <RefreshCw className="size-4" />
            Actualizar
          </button>
          <Link
            href="/logistica/mapa"
            className="inline-flex items-center gap-2 rounded-md bg-[var(--logistica-cta)] px-4 py-2 text-sm font-semibold text-[var(--logistica-on-cta)] hover:opacity-90"
          >
            Mapa en vivo
          </Link>
          <Link
            href="/logistica/pedidos"
            className="inline-flex items-center gap-2 rounded-md border border-[var(--logistica-line)] px-3 py-2 text-sm font-medium"
          >
            Pedidos
          </Link>
          {isManager ? (
            <>
              <Link
                href="/logistica/cartera"
                className="inline-flex items-center gap-2 rounded-md border border-[var(--logistica-line)] px-3 py-2 text-sm font-medium"
              >
                Cartera
              </Link>
              <Link
                href="/logistica/rutas"
                className="inline-flex items-center gap-2 rounded-md border border-[var(--logistica-line)] px-3 py-2 text-sm font-medium"
              >
                Rutas
              </Link>
              <Link
                href="/logistica/reparto"
                className="inline-flex items-center gap-2 rounded-md border border-[var(--logistica-line)] px-3 py-2 text-sm font-medium"
              >
                Reparto
              </Link>
            </>
          ) : null}
          <Link
            href="/logistica/visitas"
            className="inline-flex items-center gap-2 rounded-md border border-[var(--logistica-line)] px-3 py-2 text-sm font-medium"
          >
            Visitas
          </Link>
        </div>
      </section>

      {error ? <FieldError message={error} /> : null}

      {loading || roleLoading ? (
        <FieldLoading label="Cargando monitoreo…" />
      ) : stats.schemaMissing ? (
        <FieldEmpty
          title="Datos de campo no disponibles"
          description="Faltan tablas de CRM en este entorno. No se muestran cifras inventadas."
        />
      ) : (
        <>
          {stats.portfolioEmpty ? (
            <FieldEmpty
              title="Cartera vacía"
              description="Eres vendedor y no tienes establecimientos asignados. Los indicadores quedarán en cero hasta que te asignen cartera."
            />
          ) : null}

          <MonitorKpiStrip items={kpis} />

          <MonitorAlerts items={alerts} />

          <FieldOrdersFeed items={fieldOrders} />

          <FieldOutboundFeed items={outbound} />

          <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            <article className="flex flex-col rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] xl:col-span-7">
              <header className="flex items-center justify-between gap-2 border-b border-[var(--logistica-line)] px-4 py-3">
                <div>
                  <h2 className="font-heading text-[15px] font-semibold">
                    Reportes recientes
                  </h2>
                  <p className="text-xs text-[var(--logistica-muted)]">
                    Visitas recibidas de campo
                  </p>
                </div>
                <Link
                  href="/logistica/visitas"
                  className="inline-flex items-center gap-1 text-sm font-semibold text-[var(--logistica-red)] hover:underline"
                >
                  Ver todas
                  <ArrowUpRight className="size-3.5" />
                </Link>
              </header>
              {stats.recentVisits.length === 0 ? (
                <div className="p-4">
                  <FieldEmpty
                    title="Sin reportes"
                    description="Todavía no hay visitas para mostrar."
                  />
                </div>
              ) : (
                <ul className="divide-y divide-[var(--logistica-line)]">
                  {stats.recentVisits.map((visit) => (
                    <li
                      key={visit.id}
                      className="flex items-start justify-between gap-3 px-4 py-3"
                    >
                      <div className="flex items-start gap-2.5">
                        <span
                          className={`mt-1.5 size-2 shrink-0 rounded-full ${outcomeDot(
                            visit.outcome
                          )}`}
                        />
                        <div>
                          <p className="text-sm text-[var(--logistica-ink)]">
                            <strong>
                              {visit.seller?.name || "Vendedor"}
                            </strong>{" "}
                            ·{" "}
                            {VISIT_OUTCOME_LABELS[visit.outcome] ||
                              visit.outcome}{" "}
                            en{" "}
                            <strong>
                              {visit.customer?.name || "establecimiento"}
                            </strong>
                          </p>
                          <p className="text-xs text-[var(--logistica-muted)]">
                            {visit.notes?.trim() ||
                              (visit.checkin_lat != null
                                ? "Con check-in GPS"
                                : "Sin coordenadas de check-in")}
                          </p>
                        </div>
                      </div>
                      <span className="shrink-0 font-logistica-mono text-xs tabular-nums text-[var(--logistica-muted)]">
                        {formatDayTime(visit.visited_at)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </article>

            <article className="flex flex-col rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4 xl:col-span-5">
              <header className="mb-3 border-b border-[var(--logistica-line)] pb-2">
                <h2 className="font-heading text-[15px] font-semibold">
                  Outcomes
                </h2>
                <p className="text-xs text-[var(--logistica-muted)]">
                  Distribución en la muestra leída
                </p>
              </header>
              {stats.visitsByOutcome.length === 0 ? (
                <p className="text-sm text-[var(--logistica-muted)]">
                  Sin visitas en la muestra actual.
                </p>
              ) : (
                <ul className="space-y-2">
                  {stats.visitsByOutcome.map((row) => {
                    const pct =
                      stats.visitsTotal > 0
                        ? Math.round((row.count / stats.visitsTotal) * 100)
                        : 0;
                    return (
                      <li key={row.outcome} className="space-y-1">
                        <div className="flex items-center justify-between text-sm">
                          <span className="text-[var(--logistica-muted)]">
                            {row.label}
                          </span>
                          <span className="font-semibold tabular-nums">
                            {row.count}
                            <span className="ml-1.5 text-xs font-normal text-[var(--logistica-faint)]">
                              {pct}%
                            </span>
                          </span>
                        </div>
                        <div className="h-1 overflow-hidden rounded-full bg-[var(--logistica-subtle)]">
                          <div
                            className="h-full rounded-full bg-[var(--logistica-red)]"
                            style={{ width: `${Math.max(pct, 2)}%` }}
                          />
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
              <div className="mt-auto grid grid-cols-2 gap-3 border-t border-[var(--logistica-line)] pt-3">
                <div className="rounded bg-[var(--logistica-subtle)] p-2.5">
                  <p className="text-xs text-[var(--logistica-muted)]">
                    Completadas
                  </p>
                  <p className="mt-0.5 font-heading text-lg font-semibold tabular-nums text-[var(--logistica-success)]">
                    {stats.visitsCompleted}
                  </p>
                </div>
                <div className="rounded bg-[var(--logistica-subtle)] p-2.5">
                  <p className="text-xs text-[var(--logistica-muted)]">
                    Visitas leídas
                  </p>
                  <p className="mt-0.5 font-heading text-lg font-semibold tabular-nums">
                    {stats.visitsTotal}
                  </p>
                </div>
              </div>
            </article>
          </section>

          <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            <article className="overflow-hidden rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] xl:col-span-5">
              <header className="flex items-center justify-between gap-2 border-b border-[var(--logistica-line)] px-4 py-3">
                <div>
                  <h2 className="font-heading text-[15px] font-semibold">
                    Ranking de vendedores
                  </h2>
                  <p className="text-xs text-[var(--logistica-muted)]">
                    Por visitas en la muestra
                  </p>
                </div>
                {isManager ? (
                  <Link
                    href="/logistica/vendedores"
                    className="text-sm font-semibold text-[var(--logistica-primary)] hover:text-[var(--logistica-red)]"
                  >
                    Directorio
                  </Link>
                ) : null}
              </header>
              {stats.sellerRanking.length === 0 ? (
                <div className="p-4">
                  <FieldEmpty
                    title="Sin ranking"
                    description="No hay visitas con vendedor asociado en la muestra."
                  />
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse text-left">
                    <thead className="border-b border-[var(--logistica-line)] bg-[var(--logistica-subtle)]">
                      <tr>
                        <th className="px-4 py-2.5 text-[11px] font-semibold uppercase text-[var(--logistica-muted)]">
                          Vendedor
                        </th>
                        <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase text-[var(--logistica-muted)]">
                          Visitas
                        </th>
                        <th className="px-4 py-2.5 text-right text-[11px] font-semibold uppercase text-[var(--logistica-muted)]">
                          Completadas
                        </th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[var(--logistica-line)]">
                      {stats.sellerRanking.map((row) => (
                        <tr
                          key={row.sellerId}
                          className="transition-colors duration-100 hover:bg-[var(--logistica-subtle)]"
                        >
                          <td className="px-4 py-3 text-sm font-semibold">
                            {row.sellerName}
                          </td>
                          <td className="px-4 py-3 text-right text-sm tabular-nums">
                            {row.visits}
                          </td>
                          <td className="px-4 py-3 text-right text-sm font-semibold tabular-nums text-[var(--logistica-success)]">
                            {row.completed}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </article>

            <article className="overflow-hidden rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] xl:col-span-7">
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--logistica-line)] px-4 py-3">
                <div className="flex items-center gap-2.5">
                  <MapPinned className="size-4 text-[var(--logistica-red)]" />
                  <div>
                    <h2 className="font-heading text-[15px] font-semibold">
                      Mapa de supervisión
                    </h2>
                    <p className="font-logistica-mono text-xs text-[var(--logistica-muted)]">
                      {stats.locationsMapped} ubicaciones ·{" "}
                      {stats.visitCheckins.length} check-ins
                    </p>
                  </div>
                </div>
                <Link
                  href="/logistica/mapa"
                  className="inline-flex items-center gap-1 text-sm font-semibold text-[var(--logistica-red)] hover:underline"
                >
                  Ampliar mapa
                  <ArrowUpRight className="size-3.5" />
                </Link>
              </header>
              <div className="p-3">
                {stats.mapPoints.length === 0 &&
                stats.visitCheckins.length === 0 ? (
                  <div className="space-y-3">
                    <FieldMapBoard
                      points={[]}
                      visitPins={[]}
                      visits={[]}
                      showList={false}
                      filterMode="compact"
                      heightClassName="h-[200px] sm:h-[240px]"
                    />
                    <FieldEmpty
                      title="Sin coordenadas para mapear"
                      description="Asigna GPS en Mapa en vivo. Los check-ins de visita también aparecen aquí."
                    />
                  </div>
                ) : (
                  <FieldMapBoard
                    points={stats.mapPoints.slice(0, 120)}
                    visitPins={stats.visitCheckins.slice(0, 80)}
                    visits={stats.recentVisits}
                    showList={false}
                    filterMode="compact"
                    heightClassName="h-[220px] sm:h-[280px]"
                  />
                )}
              </div>
            </article>
          </section>
        </>
      )}
    </div>
  );
}
