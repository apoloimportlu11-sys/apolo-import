"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { BriefcaseBusiness, Map, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { createBrowserSupabase } from "@/lib/supabase-client";
import { useAdminRole } from "@/hooks/use-admin-role";
import {
  FieldEmpty,
  FieldError,
  FieldLoading,
} from "@/components/logistica/FieldState";
import { isLogisticsRole } from "@/lib/logistics-access";
import { fetchSellers, type SellerOption } from "@/lib/logistics/customers";
import { isLogisticsSchemaMissing } from "@/lib/logistics/field-read";
import {
  FIELD_ROUTE_STATUS_LABEL,
  FIELD_STOP_STATUS_LABEL,
  fetchFieldRoutes,
  updateFieldRouteStatus,
  type FieldRoute,
  type FieldRouteStatus,
} from "@/lib/logistics/field-routes";
import {
  fetchCoverageZonesWithAssignments,
  type CoverageZoneWithAssignments,
} from "@/lib/logistics/coverage-zones";
import {
  fetchPortfolioCountsBySeller,
} from "@/lib/logistics/portfolio";

function todayInput() {
  const now = new Date();
  const month = String(now.getMonth() + 1).padStart(2, "0");
  const day = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${month}-${day}`;
}

function formatDate(value: string) {
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return value;
  return new Date(year, month - 1, day).toLocaleDateString("es-PE", {
    weekday: "long",
    day: "numeric",
    month: "long",
  });
}

function LogisticaRutasContent() {
  const supabase = useMemo(() => createBrowserSupabase(), []);
  const searchParams = useSearchParams();
  const presetSeller = searchParams.get("vendedor") || "";
  const { role, userId, loading: roleLoading } = useAdminRole();
  const canOperate = isLogisticsRole(role);
  const canAssign = role === "admin" || role === "supervisor";

  const [date, setDate] = useState(todayInput);
  const [routes, setRoutes] = useState<FieldRoute[]>([]);
  const [sellers, setSellers] = useState<SellerOption[]>([]);
  const [zones, setZones] = useState<CoverageZoneWithAssignments[]>([]);
  const [portfolioCounts, setPortfolioCounts] = useState<Record<string, number>>(
    {}
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [schemaMissing, setSchemaMissing] = useState(false);

  const load = useCallback(async () => {
    if (roleLoading) return;
    setLoading(true);
    setError(null);
    try {
      const [routeRows, sellerRows, zonesResult] = await Promise.all([
        fetchFieldRoutes(supabase, { date, role, userId }),
        canAssign
          ? fetchSellers(supabase)
          : Promise.resolve([] as SellerOption[]),
        canAssign
          ? fetchCoverageZonesWithAssignments(supabase)
          : Promise.resolve({
              data: [] as CoverageZoneWithAssignments[],
              error: null,
            }),
      ]);
      if (zonesResult.error) throw zonesResult.error;
      setRoutes(routeRows);
      const vendors = (sellerRows || []).filter(
        (s) => s.role === "vendor" || s.role === "supervisor"
      );
      setSellers(vendors);
      setZones((zonesResult.data || []).filter((z) => z.is_active));
      if (vendors.length) {
        const counts = await fetchPortfolioCountsBySeller(
          supabase,
          vendors.map((v) => v.id)
        );
        const map: Record<string, number> = {};
        for (const row of counts) map[row.sellerUserId] = row.count;
        setPortfolioCounts(map);
      } else {
        setPortfolioCounts({});
      }
      setSchemaMissing(false);
    } catch (caught) {
      const err = caught as { message?: string };
      if (
        isLogisticsSchemaMissing(err) ||
        /field_routes|coverage_zones/i.test(err.message || "")
      ) {
        setSchemaMissing(true);
        setRoutes([]);
      } else {
        setError(err.message || "No se pudieron leer las rutas.");
      }
    } finally {
      setLoading(false);
    }
  }, [supabase, role, userId, roleLoading, date, canAssign]);

  useEffect(() => {
    void load();
  }, [load]);

  async function handleStatus(route: FieldRoute, status: FieldRouteStatus) {
    if (!canAssign || route.status === status) return;
    try {
      await updateFieldRouteStatus(supabase, route.id, status);
      toast.success(
        `${route.code} quedó ${FIELD_ROUTE_STATUS_LABEL[status].toLowerCase()}`
      );
      await load();
    } catch (caught) {
      const err = caught as { message?: string };
      toast.error(err.message || "No se pudo cambiar el estado.");
    }
  }

  const focusSellers = useMemo(() => {
    if (!presetSeller) return sellers;
    return sellers.filter((s) => s.id === presetSeller);
  }, [presetSeller, sellers]);

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <header className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--logistica-accent)]">
          Designación · geometría
        </p>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-heading text-2xl font-bold tracking-tight sm:text-3xl">
              Rutas comerciales
            </h1>
            <p className="mt-1 max-w-2xl text-sm text-[var(--logistica-muted)]">
              Aquí se supervisa el <strong>trazo / zona de cobertura</strong>. Los
              locales se asignan solo en <strong>Cartera</strong>. La ruta de hoy
              del vendedor = cartera ∩ polígono de cobertura.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs text-[var(--logistica-muted)]">
              Fecha
              <input
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
                className="mt-1 h-10 w-40 rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] px-3 text-sm"
              />
            </label>
            <button
              type="button"
              onClick={() => void load()}
              className="mt-5 inline-flex items-center gap-2 rounded-md border border-[var(--logistica-line)] px-3 py-2 text-sm font-medium"
            >
              <RefreshCw className="size-4" />
              Actualizar
            </button>
          </div>
        </div>
      </header>

      {canAssign && !schemaMissing && !loading && !roleLoading ? (
        <section className="grid gap-3 rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4 sm:grid-cols-2">
          <div className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-subtle)] p-4">
            <div className="flex items-start gap-2">
              <Map className="mt-0.5 size-4 text-[var(--logistica-primary)]" />
              <div>
                <h2 className="font-heading text-base font-semibold">
                  Zonas / trazo
                </h2>
                <p className="mt-1 text-sm text-[var(--logistica-muted)]">
                  {zones.length} polígono
                  {zones.length === 1 ? "" : "s"} activo
                  {zones.length === 1 ? "" : "s"}. Dibuja y asigna cobertura
                  geográfica al vendedor.
                </p>
                <Link
                  href="/logistica/zonas"
                  className="mt-3 inline-flex text-sm font-semibold text-[var(--logistica-red)] hover:underline"
                >
                  Ir a Zonas
                </Link>
              </div>
            </div>
          </div>
          <div className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-subtle)] p-4">
            <div className="flex items-start gap-2">
              <BriefcaseBusiness className="mt-0.5 size-4 text-[var(--logistica-warning)]" />
              <div>
                <h2 className="font-heading text-base font-semibold">
                  Cartera de locales
                </h2>
                <p className="mt-1 text-sm text-[var(--logistica-muted)]">
                  Asigna establecimientos concretos. No uses esta pantalla para
                  elegir locales.
                </p>
                <Link
                  href={
                    presetSeller
                      ? `/logistica/cartera?vendedor=${encodeURIComponent(presetSeller)}`
                      : "/logistica/cartera"
                  }
                  className="mt-3 inline-flex text-sm font-semibold text-[var(--logistica-red)] hover:underline"
                >
                  Ir a Cartera
                </Link>
              </div>
            </div>
          </div>
        </section>
      ) : null}

      {canAssign && focusSellers.length > 0 && !loading ? (
        <section className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4">
          <h2 className="font-heading text-base font-semibold">
            Cobertura vs cartera
          </h2>
          <p className="mt-1 text-xs text-[var(--logistica-muted)]">
            En móvil, la ruta de hoy solo muestra locales de la cartera que
            caen dentro del polígono asignado.
          </p>
          <ul className="mt-3 divide-y divide-[var(--logistica-line)]">
            {focusSellers.map((seller) => {
              const zoneNames = zones
                .filter((z) =>
                  z.assignments.some((a) => a.user_id === seller.id)
                )
                .map((z) => z.name);
              return (
                <li
                  key={seller.id}
                  className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
                >
                  <span className="font-medium text-[var(--logistica-ink)]">
                    {seller.name}
                  </span>
                  <span className="text-xs text-[var(--logistica-muted)]">
                    {zoneNames.length
                      ? `Zonas: ${zoneNames.join(", ")}`
                      : "Sin polígono"}
                    {" · "}
                    {portfolioCounts[seller.id] ?? 0} en cartera
                  </span>
                </li>
              );
            })}
          </ul>
        </section>
      ) : null}

      {error ? <FieldError message={error} /> : null}

      {loading || roleLoading ? (
        <FieldLoading label="Consultando rutas…" />
      ) : schemaMissing ? (
        <FieldEmpty
          title="Faltan tablas de rutas o zonas"
          description="Revisa field_routes / coverage_zones en Supabase."
        />
      ) : routes.length === 0 ? (
        <FieldEmpty
          title={`Sin rutas históricas el ${formatDate(date)}`}
          description="Las rutas antiguas con paradas manuales ya no se crean aquí. La operación diaria usa Zonas + Cartera; el móvil calcula la ruta de hoy por intersección geográfica."
        />
      ) : (
        <ul className="space-y-3">
          {routes.map((route) => (
            <li
              key={route.id}
              className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-[var(--logistica-ink)]">
                    {route.code}
                    <span className="ml-2 text-sm font-normal text-[var(--logistica-muted)]">
                      {route.seller_name}
                    </span>
                  </p>
                  <p className="mt-1 text-sm text-[var(--logistica-muted)]">
                    {formatDate(route.route_date)} · registro legado ·{" "}
                    {route.stops.length}{" "}
                    {route.stops.length === 1 ? "parada" : "paradas"}
                  </p>
                  {route.notes ? (
                    <p className="mt-1 text-sm text-[var(--logistica-ink)]">
                      {route.notes}
                    </p>
                  ) : null}
                  {route.stops.length > 0 ? (
                    <ol className="mt-2 space-y-1 text-xs text-[var(--logistica-muted)]">
                      {route.stops.slice(0, 6).map((stop) => (
                        <li key={stop.id}>
                          {stop.sequence}. {stop.customer_name || stop.customer_id}{" "}
                          · {FIELD_STOP_STATUS_LABEL[stop.status] || stop.status}
                        </li>
                      ))}
                      {route.stops.length > 6 ? (
                        <li>… y {route.stops.length - 6} más</li>
                      ) : null}
                    </ol>
                  ) : null}
                </div>
                <span className="rounded-full bg-[var(--logistica-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--logistica-ink)]">
                  {FIELD_ROUTE_STATUS_LABEL[route.status]}
                </span>
              </div>
              {canAssign ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {(
                    ["planificada", "en_curso", "completada", "cancelada"] as FieldRouteStatus[]
                  ).map((status) => (
                    <button
                      key={status}
                      type="button"
                      disabled={route.status === status}
                      onClick={() => void handleStatus(route, status)}
                      className="h-8 rounded-full border border-[var(--logistica-line)] px-3 text-xs text-[var(--logistica-ink)] disabled:opacity-40"
                    >
                      {FIELD_ROUTE_STATUS_LABEL[status]}
                    </button>
                  ))}
                </div>
              ) : null}
            </li>
          ))}
        </ul>
      )}
      {!canOperate && !roleLoading ? (
        <p className="text-sm text-[var(--logistica-muted)]">
          Esta sesión no puede operar rutas de campo.
        </p>
      ) : null}
    </div>
  );
}

export default function LogisticaRutasPage() {
  return (
    <Suspense fallback={<FieldLoading label="Consultando rutas…" />}>
      <LogisticaRutasContent />
    </Suspense>
  );
}
