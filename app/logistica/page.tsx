"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowUpRight,
  CalendarCheck,
  CheckCircle2,
  Clock,
  MapPinOff,
  MapPinned,
  Navigation,
  RefreshCw,
  Store,
  TrendingUp,
  Users,
  XCircle,
} from "lucide-react";
import { createBrowserSupabase } from "@/lib/supabase-client";
import { useAdminRole } from "@/hooks/use-admin-role";
import FieldMapBoard from "@/components/logistica/FieldMapBoard";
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
  portfolioEmpty: false,
  schemaMissing: false,
};

function formatTime(iso: string) {
  try {
    return new Intl.DateTimeFormat("es-PE", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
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
  const [stats, setStats] = useState<FieldDashboardStats>(emptyStats);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (roleLoading) return;
    setLoading(true);
    setError(null);
    try {
      const next = await fetchFieldDashboardStats(supabase, { role, userId });
      setStats(next);
    } catch (e: unknown) {
      const err = e as { message?: string };
      setError(err.message || "No se pudieron cargar los indicadores");
      setStats(emptyStats);
    } finally {
      setLoading(false);
    }
  }, [supabase, role, userId, roleLoading]);

  useEffect(() => {
    void load();
  }, [load]);

  const kpis = [
    {
      label: "Vendedores en muestra",
      value: stats.sellersInSample,
      hint: "Con visitas leídas",
      icon: Users,
      tone: "primary" as const,
    },
    {
      label: "Visitas hoy",
      value: stats.visitsToday,
      hint: `${stats.visitsLast7Days} en 7 días`,
      icon: Navigation,
      tone: "success" as const,
    },
    {
      label: "Visitas programadas",
      value: stats.visitsProgrammed,
      hint: "Outcome programada",
      icon: CalendarCheck,
      tone: "primary" as const,
    },
    {
      label: "Visitas completadas",
      value: stats.visitsCompleted,
      hint: "Realizada / pedido / interés",
      icon: CheckCircle2,
      tone: "success" as const,
    },
    {
      label: "Visitas pendientes",
      value: stats.visitsPending,
      hint: "Aún programadas",
      icon: Clock,
      tone: "warning" as const,
    },
    {
      label: "Visitas fallidas",
      value: stats.visitsFailed,
      hint: "No encontrado / cancelada",
      icon: XCircle,
      tone: "error" as const,
    },
    {
      label: "Establecimientos",
      value: stats.establishmentsTotal,
      hint: `${stats.establishmentsWithGeo} con GPS`,
      icon: Store,
      tone: "primary" as const,
    },
    {
      label: "Sin GPS",
      value: Math.max(0, stats.establishmentsTotal - stats.establishmentsWithGeo),
      hint: "Sin coordenadas válidas",
      icon: MapPinOff,
      tone: "warning" as const,
    },
    {
      label: "Puntos en mapa",
      value: stats.locationsMapped,
      hint: "customer_locations",
      icon: MapPinned,
      tone: "success" as const,
    },
    {
      label: "Cobertura GPS",
      value:
        stats.geoCoveragePct == null ? "—" : `${stats.geoCoveragePct}%`,
      hint: "Locales con ubicación",
      icon: TrendingUp,
      tone: "primary" as const,
    },
  ];

  return (
    <div className="flex flex-col gap-6">
      <section className="flex flex-col gap-4 lg:flex-row lg:items-center lg:justify-between">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="font-heading text-2xl font-bold tracking-tight text-[var(--logistica-ink)]">
              Centro de Control Logístico y Comercial
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-[var(--logistica-success-soft)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--logistica-on-success-soft)]">
              <span className="size-1.5 rounded-full bg-[var(--logistica-success)]" />
              En operación
            </span>
          </div>
          <p className="mt-1 text-sm text-[var(--logistica-muted)]">
            Supervisión de rutas comerciales, visitas en campo y cobertura de
            establecimientos. Datos reales de Supabase.
          </p>
          {!roleLoading && logisticsRole ? (
            <p className="mt-2 text-xs text-[var(--logistica-faint)]">
              Sesión: {LOGISTICS_ROLE_LABELS[logisticsRole]}
            </p>
          ) : null}
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-2 rounded border border-[var(--logistica-line)] bg-[var(--logistica-surface)] px-3 py-2 text-sm font-medium"
          >
            <RefreshCw className="size-4" />
            Actualizar
          </button>
          <Link
            href="/logistica/visitas"
            className="inline-flex items-center gap-2 rounded bg-[var(--logistica-cta)] px-4 py-2 text-sm font-semibold text-[var(--logistica-on-cta)] hover:opacity-90"
          >
            Ver visitas
          </Link>
        </div>
      </section>

      {error ? <FieldError message={error} /> : null}

      {loading || roleLoading ? (
        <FieldLoading label="Calculando indicadores…" />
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
              description="Eres vendedor y no tienes establecimientos asignados. Los indicadores de locales y mapa quedarán en cero hasta que te asignen cartera."
            />
          ) : null}

          <section
            aria-label="Indicadores clave de operación"
            className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-5"
          >
            {kpis.map((kpi) => {
              const Icon = kpi.icon;
              const iconClass =
                kpi.tone === "success"
                  ? "text-[var(--logistica-success)]"
                  : kpi.tone === "warning"
                    ? "text-[var(--logistica-warning)]"
                    : kpi.tone === "error"
                      ? "text-[var(--logistica-error)]"
                      : "text-[var(--logistica-primary)]";
              return (
                <article
                  key={kpi.label}
                  className="flex flex-col gap-2 rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-3.5"
                >
                  <header className="flex items-center justify-between gap-1.5">
                    <h2 className="text-[11px] font-semibold text-[var(--logistica-muted)]">
                      {kpi.label}
                    </h2>
                    <Icon className={`size-4 shrink-0 ${iconClass}`} />
                  </header>
                  <div className="flex items-end justify-between gap-2">
                    <span
                      className={`font-heading text-2xl font-bold tabular-nums ${
                        kpi.tone === "error"
                          ? "text-[var(--logistica-error)]"
                          : "text-[var(--logistica-ink)]"
                      }`}
                    >
                      {kpi.value}
                    </span>
                    <span className="text-xs text-[var(--logistica-faint)]">
                      {kpi.hint}
                    </span>
                  </div>
                </article>
              );
            })}
          </section>

          <section className="grid grid-cols-1 items-stretch gap-6 xl:grid-cols-12">
            <div className="flex flex-col gap-6 xl:col-span-8">
              <article className="overflow-hidden rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)]">
                <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--logistica-line)] px-4 py-3">
                  <div className="flex items-center gap-2.5">
                    <MapPinned className="size-4 text-[var(--logistica-red)]" />
                    <h2 className="font-heading text-lg font-semibold">
                      Mapa operativo de campo
                    </h2>
                    <span className="font-logistica-mono text-xs text-[var(--logistica-muted)]">
                      {stats.locationsMapped} ubicaciones ·{" "}
                      {stats.establishmentsWithGeo} locales
                    </span>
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
                  {stats.mapPoints.length === 0 ? (
                    <FieldEmpty
                      title="Sin coordenadas para mapear"
                      description="No hay customer_locations con lat/lng válidos en la cartera visible."
                    />
                  ) : (
                    <FieldMapBoard points={stats.mapPoints.slice(0, 80)} />
                  )}
                </div>
              </article>
            </div>

            <div className="xl:col-span-4">
              <article className="flex h-full flex-col rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4">
                <header className="mb-3 border-b border-[var(--logistica-line)] pb-2">
                  <h2 className="font-heading text-[15px] font-semibold">
                    Resumen de outcomes
                  </h2>
                  <p className="text-xs text-[var(--logistica-muted)]">
                    Muestra leída de sales_visits
                  </p>
                </header>
                {stats.visitsByOutcome.length === 0 ? (
                  <p className="text-sm text-[var(--logistica-muted)]">
                    Sin visitas en la muestra actual.
                  </p>
                ) : (
                  <ul className="space-y-2">
                    {stats.visitsByOutcome.map((row) => (
                      <li
                        key={row.outcome}
                        className="flex items-center justify-between rounded bg-[var(--logistica-subtle)] px-3 py-2 text-sm"
                      >
                        <span className="text-[var(--logistica-muted)]">
                          {row.label}
                        </span>
                        <span className="font-semibold tabular-nums">
                          {row.count}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
                <div className="mt-auto grid grid-cols-2 gap-3 border-t border-[var(--logistica-line)] pt-3">
                  <div className="rounded bg-[var(--logistica-subtle)] p-2.5">
                    <p className="text-xs text-[var(--logistica-muted)]">
                      Visitas leídas
                    </p>
                    <p className="mt-0.5 font-heading text-lg font-semibold tabular-nums">
                      {stats.visitsTotal}
                    </p>
                  </div>
                  <div className="rounded bg-[var(--logistica-subtle)] p-2.5">
                    <p className="text-xs text-[var(--logistica-muted)]">
                      Cobertura GPS
                    </p>
                    <p className="mt-0.5 font-heading text-lg font-semibold tabular-nums text-[var(--logistica-success)]">
                      {stats.geoCoveragePct == null
                        ? "—"
                        : `${stats.geoCoveragePct}%`}
                    </p>
                  </div>
                </div>
              </article>
            </div>
          </section>

          <section className="grid grid-cols-1 gap-6 xl:grid-cols-12">
            <article className="overflow-hidden rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] xl:col-span-7">
              <header className="flex items-center justify-between gap-2 border-b border-[var(--logistica-line)] px-4 py-3">
                <div>
                  <h2 className="font-heading text-[15px] font-semibold">
                    Ranking de vendedores
                  </h2>
                  <p className="text-xs text-[var(--logistica-muted)]">
                    Por visitas en la muestra leída
                  </p>
                </div>
                {logisticsRole !== "vendor" ? (
                  <Link
                    href="/logistica/vendedores"
                    className="text-sm font-semibold text-[var(--logistica-primary)] hover:text-[var(--logistica-red)]"
                  >
                    Ver directorio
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

            <article className="flex flex-col gap-3 rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4 xl:col-span-5">
              <header className="flex items-center justify-between gap-2 border-b border-[var(--logistica-line)] pb-2">
                <h2 className="font-heading text-[15px] font-semibold">
                  Actividad reciente
                </h2>
                <span className="text-xs text-[var(--logistica-muted)]">
                  Historial real
                </span>
              </header>
              {stats.recentVisits.length === 0 ? (
                <FieldEmpty
                  title="Sin actividad"
                  description="Todavía no hay visitas para mostrar."
                />
              ) : (
                <ul className="divide-y divide-[var(--logistica-line)]">
                  {stats.recentVisits.map((visit) => (
                    <li
                      key={visit.id}
                      className="flex items-start justify-between gap-3 py-2.5"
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
                            · {VISIT_OUTCOME_LABELS[visit.outcome] || visit.outcome}{" "}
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
                        {formatTime(visit.visited_at)}
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </article>
          </section>
        </>
      )}
    </div>
  );
}
