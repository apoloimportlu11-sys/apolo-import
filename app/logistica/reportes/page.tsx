"use client";

import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { MapPinned, RefreshCw } from "lucide-react";
import {
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  Line,
  LineChart,
  Pie,
  PieChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { createBrowserSupabase } from "@/lib/supabase-client";
import { FieldEmpty, FieldError, FieldLoading } from "@/components/logistica/FieldState";
import {
  fetchFieldReportsBundle,
  type FieldReportsBundle,
} from "@/lib/logistics/field-reports";

const CHART_RED = "#C90012";
const CHART_INK = "#171A20";
const CHART_MUTED = "#6B7280";
const CHART_GRID = "#E5E7EB";
const PIE_COLORS = ["#C90012", "#171A20", "#9CA3AF", "#FFD000", "#4B5563"];

const empty: FieldReportsBundle = {
  sellers: [],
  outcomes: [],
  visitsBySeller: [],
  visitsByZone: [],
  visitsByDay: [],
  validation: [],
  presence: [],
  photoCompliance: [],
  filters: { zones: [], sellers: [] },
  geo: { establishmentsActive: 0, withGps: 0, coveragePct: null },
  today: { visitsToday: 0, sellersActiveToday: 0 },
  meta: { visitSample: 0, radiusMeters: 100 },
};

function ChartCard({
  title,
  subtitle,
  children,
  empty,
}: {
  title: string;
  subtitle?: string;
  children: ReactNode;
  empty?: boolean;
}) {
  return (
    <section className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4">
      <h2 className="font-heading text-base font-semibold">{title}</h2>
      {subtitle ? (
        <p className="mt-1 text-xs text-[var(--logistica-muted)]">{subtitle}</p>
      ) : null}
      {empty ? (
        <p className="mt-6 text-sm text-[var(--logistica-muted)]">Sin datos en el filtro.</p>
      ) : (
        <div className="mt-4 h-64 w-full">{children}</div>
      )}
    </section>
  );
}

function LogisticaReportesContent() {
  const supabase = useMemo(() => createBrowserSupabase(), []);
  const searchParams = useSearchParams();
  const focusFromUrl = searchParams.get("vendedor") || "";

  const [days, setDays] = useState(30);
  const [sellerId, setSellerId] = useState(focusFromUrl);
  const [zone, setZone] = useState("");
  const [bundle, setBundle] = useState<FieldReportsBundle>(empty);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    setSellerId(focusFromUrl);
  }, [focusFromUrl]);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const next = await fetchFieldReportsBundle(supabase, {
        days,
        focusSellerId: sellerId || null,
        zone: zone || null,
      });
      setBundle(next);
    } catch (caught) {
      const err = caught as { message?: string };
      setError(err.message || "No se pudieron leer los reportes.");
      setBundle(empty);
    } finally {
      setLoading(false);
    }
  }, [supabase, days, sellerId, zone]);

  useEffect(() => {
    void load();
  }, [load]);

  const hasVisitCharts = bundle.meta.visitSample > 0;

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--logistica-accent)]">
            Campo · estadísticas
          </p>
          <h1 className="font-heading text-2xl font-bold tracking-tight sm:text-3xl">
            Reportes
          </h1>
          <p className="mt-1 text-sm text-[var(--logistica-muted)]">
            Visitas, validación, GPS y fotos · filtros por periodo, vendedor y zona.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex h-10 items-center gap-2 rounded-md border border-[var(--logistica-line)] px-3 text-sm font-medium"
        >
          <RefreshCw className="size-4" />
          Actualizar
        </button>
      </header>

      <div className="flex flex-wrap items-end gap-3 rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-3">
        <label className="text-sm text-[var(--logistica-muted)]">
          Periodo
          <select
            value={days}
            onChange={(event) => setDays(Number(event.target.value))}
            className="mt-1 block h-10 min-w-[120px] rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-canvas)] px-3 text-sm text-[var(--logistica-ink)]"
          >
            <option value={7}>7 días</option>
            <option value={30}>30 días</option>
            <option value={90}>90 días</option>
          </select>
        </label>
        <label className="text-sm text-[var(--logistica-muted)]">
          Vendedor
          <select
            value={sellerId}
            onChange={(event) => setSellerId(event.target.value)}
            className="mt-1 block h-10 min-w-[180px] rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-canvas)] px-3 text-sm text-[var(--logistica-ink)]"
          >
            <option value="">Todos</option>
            {bundle.filters.sellers.map((row) => (
              <option key={row.id} value={row.id}>
                {row.name}
              </option>
            ))}
          </select>
        </label>
        <label className="text-sm text-[var(--logistica-muted)]">
          Zona
          <select
            value={zone}
            onChange={(event) => setZone(event.target.value)}
            className="mt-1 block h-10 min-w-[160px] rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-canvas)] px-3 text-sm text-[var(--logistica-ink)]"
          >
            <option value="">Todas</option>
            {bundle.filters.zones.map((name) => (
              <option key={name} value={name}>
                {name}
              </option>
            ))}
          </select>
        </label>
        <p className="pb-2 text-xs text-[var(--logistica-muted)]">
          {bundle.meta.visitSample} visitas · radio GPS {bundle.meta.radiusMeters} m
        </p>
      </div>

      {error ? <FieldError message={error} /> : null}

      {loading ? (
        <FieldLoading label="Leyendo pedidos y visitas…" />
      ) : (
        <>
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <article className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4">
              <p className="text-xs text-[var(--logistica-muted)]">Visitas hoy</p>
              <p className="font-heading text-2xl font-semibold">
                {bundle.today.visitsToday}
              </p>
              <p className="mt-1 text-xs text-[var(--logistica-muted)]">
                {bundle.today.sellersActiveToday} vendedor
                {bundle.today.sellersActiveToday === 1 ? "" : "es"} activo
                {bundle.today.sellersActiveToday === 1 ? "" : "s"}
              </p>
            </article>
            <article className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4">
              <p className="text-xs text-[var(--logistica-muted)]">Muestra filtrada</p>
              <p className="font-heading text-2xl font-semibold">
                {bundle.meta.visitSample}
              </p>
              <p className="mt-1 text-xs text-[var(--logistica-muted)]">
                visitas en {days}d
              </p>
            </article>
            <article className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4">
              <p className="text-xs text-[var(--logistica-muted)]">Locales con GPS</p>
              <p className="font-heading text-2xl font-semibold">
                {bundle.geo.withGps}
                <span className="text-base font-medium text-[var(--logistica-muted)]">
                  /{bundle.geo.establishmentsActive}
                </span>
              </p>
              <p className="mt-1 text-xs text-[var(--logistica-muted)]">
                {bundle.geo.coveragePct == null
                  ? "Sin muestra"
                  : `${bundle.geo.coveragePct}% cobertura`}
              </p>
            </article>
            <article className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <p className="text-xs text-[var(--logistica-muted)]">Mapa de campo</p>
                  <p className="mt-1 text-sm text-[var(--logistica-ink)]">
                    Cruza visitas con traza y cartera.
                  </p>
                </div>
                <Link
                  href="/logistica/mapa"
                  className="inline-flex shrink-0 items-center gap-1 text-sm font-semibold text-[var(--logistica-red)] hover:underline"
                >
                  <MapPinned className="size-4" />
                  Mapa
                </Link>
              </div>
            </article>
          </section>

          <div className="grid gap-4 lg:grid-cols-2">
            <ChartCard
              title="Visitas por vendedor"
              subtitle="Top del periodo filtrado"
              empty={!hasVisitCharts || bundle.visitsBySeller.length === 0}
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={bundle.visitsBySeller}
                  layout="vertical"
                  margin={{ left: 8, right: 12, top: 8, bottom: 8 }}
                >
                  <CartesianGrid stroke={CHART_GRID} strokeDasharray="3 3" />
                  <XAxis type="number" allowDecimals={false} stroke={CHART_MUTED} fontSize={12} />
                  <YAxis
                    type="category"
                    dataKey="label"
                    width={110}
                    stroke={CHART_MUTED}
                    fontSize={11}
                    tickFormatter={(v: string) =>
                      v.length > 14 ? `${v.slice(0, 14)}…` : v
                    }
                  />
                  <Tooltip />
                  <Bar dataKey="count" name="Visitas" fill={CHART_RED} radius={[0, 4, 4, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard
              title="Visitas por zona"
              subtitle="Zona CRM del establecimiento"
              empty={!hasVisitCharts || bundle.visitsByZone.length === 0}
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={bundle.visitsByZone} margin={{ left: 8, right: 8, top: 8, bottom: 8 }}>
                  <CartesianGrid stroke={CHART_GRID} strokeDasharray="3 3" />
                  <XAxis
                    dataKey="label"
                    stroke={CHART_MUTED}
                    fontSize={11}
                    tickFormatter={(v: string) =>
                      v.length > 10 ? `${v.slice(0, 10)}…` : v
                    }
                  />
                  <YAxis allowDecimals={false} stroke={CHART_MUTED} fontSize={12} />
                  <Tooltip />
                  <Bar dataKey="count" name="Visitas" fill={CHART_INK} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard
              title="Visitas por día"
              subtitle={`Serie · últimos ${days} días`}
              empty={!hasVisitCharts || bundle.visitsByDay.length === 0}
            >
              <ResponsiveContainer width="100%" height="100%">
                <LineChart data={bundle.visitsByDay} margin={{ left: 8, right: 8, top: 8, bottom: 8 }}>
                  <CartesianGrid stroke={CHART_GRID} strokeDasharray="3 3" />
                  <XAxis dataKey="label" stroke={CHART_MUTED} fontSize={11} />
                  <YAxis allowDecimals={false} stroke={CHART_MUTED} fontSize={12} />
                  <Tooltip />
                  <Line
                    type="monotone"
                    dataKey="count"
                    name="Visitas"
                    stroke={CHART_RED}
                    strokeWidth={2}
                    dot={false}
                  />
                </LineChart>
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard
              title="Aprobación vs rechazo"
              subtitle="Validación humana de visitas"
              empty={!hasVisitCharts}
            >
              <ResponsiveContainer width="100%" height="100%">
                <PieChart>
                  <Pie
                    data={bundle.validation.filter((r) => r.count > 0)}
                    dataKey="count"
                    nameKey="label"
                    innerRadius={48}
                    outerRadius={80}
                    paddingAngle={2}
                  >
                    {bundle.validation
                      .filter((r) => r.count > 0)
                      .map((row, index) => (
                        <Cell
                          key={row.key}
                          fill={
                            row.key === "aprobada"
                              ? "#059669"
                              : row.key === "rechazada"
                                ? CHART_RED
                                : PIE_COLORS[index % PIE_COLORS.length]
                          }
                        />
                      ))}
                  </Pie>
                  <Tooltip />
                  <Legend />
                </PieChart>
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard
              title="GPS verificado vs no"
              subtitle={`Umbral ${bundle.meta.radiusMeters} m (Task D)`}
              empty={!hasVisitCharts}
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart data={bundle.presence} margin={{ left: 8, right: 8, top: 8, bottom: 8 }}>
                  <CartesianGrid stroke={CHART_GRID} strokeDasharray="3 3" />
                  <XAxis dataKey="label" stroke={CHART_MUTED} fontSize={11} />
                  <YAxis allowDecimals={false} stroke={CHART_MUTED} fontSize={12} />
                  <Tooltip />
                  <Bar dataKey="count" name="Visitas" radius={[4, 4, 0, 0]}>
                    {bundle.presence.map((row) => (
                      <Cell
                        key={row.key}
                        fill={
                          row.key === "en_radio"
                            ? "#059669"
                            : row.key === "fuera_de_radio"
                              ? "#D97706"
                              : CHART_MUTED
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>

            <ChartCard
              title="Cumplimiento fotográfico"
              subtitle="Meta: mínimo 3 fotos por visita"
              empty={!hasVisitCharts}
            >
              <ResponsiveContainer width="100%" height="100%">
                <BarChart
                  data={bundle.photoCompliance}
                  margin={{ left: 8, right: 8, top: 8, bottom: 8 }}
                >
                  <CartesianGrid stroke={CHART_GRID} strokeDasharray="3 3" />
                  <XAxis dataKey="label" stroke={CHART_MUTED} fontSize={11} />
                  <YAxis allowDecimals={false} stroke={CHART_MUTED} fontSize={12} />
                  <Tooltip />
                  <Bar dataKey="count" name="Visitas" radius={[4, 4, 0, 0]}>
                    {bundle.photoCompliance.map((row) => (
                      <Cell
                        key={row.key}
                        fill={
                          row.key === "ok_3_plus"
                            ? "#059669"
                            : row.key === "menos_de_3"
                              ? "#D97706"
                              : CHART_MUTED
                        }
                      />
                    ))}
                  </Bar>
                </BarChart>
              </ResponsiveContainer>
            </ChartCard>
          </div>

          <section className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4">
            <h2 className="font-heading text-base font-semibold">
              Outcomes comerciales ({days}d)
            </h2>
            {bundle.outcomes.length === 0 ? (
              <p className="mt-2 text-sm text-[var(--logistica-muted)]">
                Sin visitas en el filtro.
              </p>
            ) : (
              <ul className="mt-3 grid gap-2 sm:grid-cols-2">
                {bundle.outcomes.map((row) => {
                  const total = bundle.outcomes.reduce((s, r) => s + r.count, 0);
                  const pct = total ? Math.round((row.count / total) * 100) : 0;
                  return (
                    <li key={row.outcome}>
                      <div className="flex items-center justify-between text-sm">
                        <span>{row.label}</span>
                        <span className="font-semibold">
                          {row.count} · {pct}%
                        </span>
                      </div>
                      <div className="mt-1 h-1.5 overflow-hidden rounded-full bg-[var(--logistica-subtle)]">
                        <div
                          className="h-full rounded-full bg-[var(--logistica-red)]"
                          style={{ width: `${pct}%` }}
                        />
                      </div>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="font-heading text-base font-semibold">
              Productividad por vendedor
            </h2>
            {bundle.sellers.length === 0 ? (
              <FieldEmpty
                title="Sin vendedores en el periodo"
                description="Cuando haya pedidos confirmados o visitas, aparecerán aquí."
              />
            ) : (
              <ul className="space-y-3">
                {bundle.sellers.map((row) => (
                  <li
                    key={row.id}
                    className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold text-[var(--logistica-ink)]">
                        {row.name}
                      </p>
                      <Link
                        href={`/logistica/mapa?vendedor=${encodeURIComponent(row.id)}`}
                        className="text-xs font-semibold text-[var(--logistica-red)] hover:underline"
                      >
                        Ver seguimiento
                      </Link>
                    </div>
                    <dl className="mt-3 grid grid-cols-3 gap-3 text-sm">
                      <div>
                        <dt className="text-[var(--logistica-muted)]">Pedidos</dt>
                        <dd className="font-heading text-xl font-semibold">
                          {row.orders}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[var(--logistica-muted)]">Unidades</dt>
                        <dd className="font-heading text-xl font-semibold">
                          {row.units}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[var(--logistica-muted)]">Visitas</dt>
                        <dd className="font-heading text-xl font-semibold">
                          {row.visits}
                        </dd>
                      </div>
                    </dl>
                  </li>
                ))}
              </ul>
            )}
          </section>
        </>
      )}
    </div>
  );
}

export default function LogisticaReportesPage() {
  return (
    <Suspense fallback={<FieldLoading label="Leyendo pedidos y visitas…" />}>
      <LogisticaReportesContent />
    </Suspense>
  );
}
