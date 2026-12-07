"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { ArrowDown, ArrowUp, Plus, RefreshCw, X } from "lucide-react";
import { toast } from "sonner";
import { createBrowserSupabase } from "@/lib/supabase-client";
import { useAdminRole } from "@/hooks/use-admin-role";
import { FieldEmpty, FieldError, FieldLoading } from "@/components/logistica/FieldState";
import { isLogisticsRole } from "@/lib/logistics-access";
import { fetchSellers, type CrmCustomer, type SellerOption } from "@/lib/logistics/customers";
import { fetchFieldEstablishments, isLogisticsSchemaMissing } from "@/lib/logistics/field-read";
import {
  FIELD_ROUTE_STATUS_LABEL,
  FIELD_STOP_STATUS_LABEL,
  createFieldRoute,
  fetchFieldRoutes,
  updateFieldRouteStatus,
  type FieldRoute,
  type FieldRouteStatus,
} from "@/lib/logistics/field-routes";
import { assignZoneCoverage, groupCustomersByZone } from "@/lib/logistics/zone-coverage";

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

const fieldClass =
  "h-10 w-full rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-input,var(--logistica-surface))] px-3 text-sm text-[var(--logistica-ink)] focus:border-[var(--logistica-accent)] focus:outline-none";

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
  const [customers, setCustomers] = useState<CrmCustomer[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [coverSeller, setCoverSeller] = useState(presetSeller);
  const [coveringKey, setCoveringKey] = useState<string | null>(null);
  const [coverProgress, setCoverProgress] = useState<{ done: number; total: number } | null>(null);

  const load = useCallback(async () => {
    if (roleLoading) return;
    setLoading(true);
    setError(null);
    try {
      const scope = { role, userId };
      const [routeRows, sellerRows, customerRows] = await Promise.all([
        fetchFieldRoutes(supabase, { date, role, userId }),
        canAssign ? fetchSellers(supabase) : Promise.resolve([] as SellerOption[]),
        fetchFieldEstablishments(supabase, scope),
      ]);
      setRoutes(routeRows);
      setSellers(sellerRows);
      setCustomers(customerRows);
      setSchemaMissing(false);
    } catch (caught) {
      const err = caught as { message?: string };
      if (isLogisticsSchemaMissing(err) || /field_routes/i.test(err.message || "")) {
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

  useEffect(() => {
    if (presetSeller) setCoverSeller(presetSeller);
  }, [presetSeller]);

  const zones = useMemo(() => groupCustomersByZone(customers), [customers]);

  async function coverZone(zone: (typeof zones)[number]) {
    if (!canAssign || !userId || !coverSeller || coveringKey) return;
    setCoveringKey(zone.key);
    setCoverProgress({ done: 0, total: zone.count });
    try {
      const result = await assignZoneCoverage(supabase, {
        sellerUserId: coverSeller,
        zone,
        customers,
        routeDate: date,
        createdBy: userId,
        role: role || "admin",
        existingRoutes: routes,
        onProgress: (done, total) => setCoverProgress({ done, total }),
      });
      const sellerName = sellers.find((seller) => seller.id === coverSeller)?.name || "el vendedor";
      toast.success(
        result.failed
          ? `${zone.label}: ${result.assigned} de ${result.total} clientes en la cartera de ${sellerName}.`
          : `${zone.label} quedó en la cartera de ${sellerName}. Ruta ${result.code} con ${result.total} paradas.`
      );
      await load();
    } catch (caught) {
      const err = caught as { message?: string };
      toast.error(err.message || "No se pudo cubrir la zona.");
    } finally {
      setCoveringKey(null);
      setCoverProgress(null);
    }
  }

  async function handleCreate(values: { sellerUserId: string; notes: string; customerIds: string[] }) {
    if (!canAssign || !userId) return;
    setSaving(true);
    try {
      const created = await createFieldRoute(supabase, {
        routeDate: date,
        sellerUserId: values.sellerUserId,
        notes: values.notes.trim() || null,
        customerIds: values.customerIds,
        createdBy: userId,
      });
      toast.success(`Ruta ${created.code} designada`);
      setFormOpen(false);
      await load();
    } catch (caught) {
      const err = caught as { message?: string };
      if (isLogisticsSchemaMissing(err)) {
        setSchemaMissing(true);
        toast.error("Falta crear las tablas de rutas comerciales.");
      } else {
        toast.error(err.message || "No se pudo guardar la ruta.");
      }
    } finally {
      setSaving(false);
    }
  }

  async function handleStatus(route: FieldRoute, status: FieldRouteStatus) {
    if (!canAssign || route.status === status) return;
    try {
      await updateFieldRouteStatus(supabase, route.id, status);
      toast.success(`${route.code} quedó ${FIELD_ROUTE_STATUS_LABEL[status].toLowerCase()}`);
      await load();
    } catch (caught) {
      const err = caught as { message?: string };
      toast.error(err.message || "No se pudo cambiar el estado.");
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <header className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--logistica-accent)]">
          Designación · campo
        </p>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-heading text-2xl font-bold tracking-tight sm:text-3xl">Rutas comerciales</h1>
            <p className="mt-1 max-w-2xl text-sm text-[var(--logistica-muted)]">
              Cubre una zona y el vendedor recibe esos clientes en su cartera, con la ruta del día.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="text-xs text-[var(--logistica-muted)]">
              Fecha
              <input
                type="date"
                value={date}
                onChange={(event) => setDate(event.target.value)}
                className={`${fieldClass} mt-1 w-40`}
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
            {canAssign && !schemaMissing ? (
              <button
                type="button"
                onClick={() => setFormOpen((open) => !open)}
                className="mt-5 inline-flex items-center gap-2 rounded-md bg-[var(--logistica-cta)] px-3 py-2 text-sm font-semibold text-[var(--logistica-on-cta)]"
              >
                <Plus className="size-4" />
                Nueva ruta
              </button>
            ) : null}
          </div>
        </div>
      </header>

      {canAssign && !schemaMissing && !loading && !roleLoading ? (
        <section className="space-y-4 rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4">
          <div className="flex flex-wrap items-end justify-between gap-3">
            <div>
              <h2 className="font-heading text-xl font-semibold">Cubrir una zona</h2>
              <p className="mt-1 max-w-xl text-sm text-[var(--logistica-muted)]">
                Tambo, Chilca o cualquier zona: todos sus clientes pasan a la cartera del vendedor y salen en la ruta de {formatDate(date)}.
              </p>
            </div>
            <label className="text-sm text-[var(--logistica-muted)]">
              Vendedor
              <select
                value={coverSeller}
                onChange={(event) => setCoverSeller(event.target.value)}
                className="ml-2 h-10 rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] px-3 text-sm text-[var(--logistica-ink)]"
              >
                <option value="">Elegir</option>
                {sellers
                  .filter((seller) => seller.role === "vendor" || seller.role === "supervisor")
                  .map((seller) => (
                    <option key={seller.id} value={seller.id}>
                      {seller.name}
                    </option>
                  ))}
              </select>
            </label>
          </div>
          {coverProgress ? (
            <p className="text-sm text-[var(--logistica-ink)]">
              Asignando cartera: {coverProgress.done} de {coverProgress.total}
            </p>
          ) : null}
          {zones.length === 0 ? (
            <p className="text-sm text-[var(--logistica-muted)]">No hay zonas cargadas en los establecimientos.</p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {zones.map((zone) => (
                <li key={zone.key} className="flex items-center justify-between gap-3 rounded-md border border-[var(--logistica-line)] px-3 py-3">
                  <div>
                    <p className="font-semibold text-[var(--logistica-ink)]">{zone.label}</p>
                    <p className="text-sm text-[var(--logistica-muted)]">
                      {zone.count} {zone.count === 1 ? "cliente" : "clientes"}
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!coverSeller || Boolean(coveringKey)}
                    onClick={() => void coverZone(zone)}
                    className="h-9 shrink-0 rounded-full bg-[var(--logistica-cta)] px-3 text-xs font-semibold text-[var(--logistica-on-cta)] disabled:opacity-50"
                  >
                    {coveringKey === zone.key ? "Asignando" : "Cubrir"}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      ) : null}

      {formOpen && canAssign && !schemaMissing ? (
        <RouteForm
          key={presetSeller || "nueva"}
          initialSellerId={presetSeller}
          sellers={sellers.filter((seller) => seller.role === "vendor" || seller.role === "supervisor")}
          customers={customers}
          saving={saving}
          dateLabel={formatDate(date)}
          onCancel={() => setFormOpen(false)}
          onSubmit={handleCreate}
        />
      ) : null}

      {error ? <FieldError message={error} /> : null}

      {loading || roleLoading ? (
        <FieldLoading label="Consultando rutas…" />
      ) : schemaMissing ? (
        <FieldEmpty
          title="Falta la tabla de rutas comerciales"
          description="Ejecuta logistica/sql/011_field_routes.sql en el editor SQL de Supabase y vuelve a abrir esta pantalla."
        />
      ) : routes.length === 0 ? (
        <FieldEmpty
          title={`Sin rutas el ${formatDate(date)}`}
          description={
            canAssign
              ? "Designa la primera: elige vendedor y el orden de establecimientos."
              : "No tienes un recorrido asignado para esta fecha."
          }
        />
      ) : (
        <ul className="space-y-3">
          {routes.map((route) => (
            <li key={route.id} className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="font-semibold text-[var(--logistica-ink)]">
                    {route.code}
                    <span className="ml-2 text-sm font-normal text-[var(--logistica-muted)]">{route.seller_name}</span>
                  </p>
                  <p className="mt-1 text-sm text-[var(--logistica-muted)]">
                    {formatDate(route.route_date)} · {route.stops.length}{" "}
                    {route.stops.length === 1 ? "parada" : "paradas"}
                  </p>
                  {route.notes ? <p className="mt-1 text-sm text-[var(--logistica-ink)]">{route.notes}</p> : null}
                </div>
                <span className="rounded-full bg-[var(--logistica-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--logistica-ink)]">
                  {FIELD_ROUTE_STATUS_LABEL[route.status]}
                </span>
              </div>
              {route.stops.length > 0 ? (
                <ol className="mt-3 space-y-1.5">
                  {route.stops.map((stop) => (
                    <li key={stop.id} className="flex items-center justify-between gap-3 text-sm">
                      <span className="min-w-0 truncate text-[var(--logistica-ink)]">
                        <span className="mr-2 tabular-nums text-[var(--logistica-faint)]">{stop.sequence}</span>
                        {stop.customer_name}
                      </span>
                      <span className="shrink-0 text-xs text-[var(--logistica-muted)]">
                        {FIELD_STOP_STATUS_LABEL[stop.status]}
                      </span>
                    </li>
                  ))}
                </ol>
              ) : null}
              {canAssign ? (
                <div className="mt-3 flex flex-wrap gap-2">
                  {(["planificada", "en_curso", "cerrada", "cancelada"] as FieldRouteStatus[]).map((status) => (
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
        <p className="text-sm text-[var(--logistica-muted)]">Esta sesión no puede operar rutas de campo.</p>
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

function RouteForm({
  initialSellerId,
  sellers,
  customers,
  saving,
  dateLabel,
  onCancel,
  onSubmit,
}: {
  initialSellerId: string;
  sellers: SellerOption[];
  customers: CrmCustomer[];
  saving: boolean;
  dateLabel: string;
  onCancel: () => void;
  onSubmit: (values: { sellerUserId: string; notes: string; customerIds: string[] }) => void;
}) {
  const [sellerUserId, setSellerUserId] = useState(
    initialSellerId || sellers.find((seller) => seller.role === "vendor")?.id || sellers[0]?.id || ""
  );
  const [notes, setNotes] = useState("");
  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState<CrmCustomer[]>([]);

  const matches = useMemo(() => {
    const needle = query.trim().toLowerCase();
    const chosen = new Set(picked.map((item) => item.id));
    return customers
      .filter((customer) => !chosen.has(customer.id))
      .filter((customer) => {
        if (!needle) return true;
        return [customer.name, customer.zone, customer.city, customer.address].some((value) =>
          (value || "").toLowerCase().includes(needle)
        );
      })
      .slice(0, 8);
  }, [customers, picked, query]);

  function move(index: number, direction: -1 | 1) {
    const next = index + direction;
    if (next < 0 || next >= picked.length) return;
    const copy = picked.slice();
    const [item] = copy.splice(index, 1);
    copy.splice(next, 0, item);
    setPicked(copy);
  }

  return (
    <form
      className="space-y-3 rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4"
      onSubmit={(event) => {
        event.preventDefault();
        if (!sellerUserId) {
          toast.error("Elige un vendedor.");
          return;
        }
        if (!picked.length) {
          toast.error("Agrega al menos un establecimiento.");
          return;
        }
        onSubmit({ sellerUserId, notes, customerIds: picked.map((item) => item.id) });
      }}
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-heading text-base font-semibold">Nueva ruta · {dateLabel}</h2>
          <p className="mt-1 text-xs text-[var(--logistica-muted)]">El orden de la lista es el orden de visita.</p>
        </div>
        <button type="button" onClick={onCancel} className="text-[var(--logistica-muted)]" aria-label="Cerrar formulario">
          <X className="size-4" />
        </button>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-[var(--logistica-muted)]">
          Vendedor
          <select value={sellerUserId} onChange={(event) => setSellerUserId(event.target.value)} className={`${fieldClass} mt-1`}>
            {sellers.length === 0 ? <option value="">No hay vendedores visibles</option> : null}
            {sellers.map((seller) => (
              <option key={seller.id} value={seller.id}>
                {seller.name || seller.email}
              </option>
            ))}
          </select>
        </label>
        <label className="text-xs text-[var(--logistica-muted)]">
          Nota
          <input
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Zona, objetivo o aviso"
            className={`${fieldClass} mt-1`}
          />
        </label>
      </div>
      <label className="block text-xs text-[var(--logistica-muted)]">
        Agregar establecimiento
        <input
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Nombre, zona o ciudad"
          className={`${fieldClass} mt-1`}
        />
      </label>
      {matches.length > 0 ? (
        <ul className="overflow-hidden rounded-md border border-[var(--logistica-line)]">
          {matches.map((customer) => (
            <li key={customer.id}>
              <button
                type="button"
                onClick={() => {
                  setPicked((current) => [...current, customer]);
                  setQuery("");
                }}
                className="flex w-full items-center justify-between gap-3 px-3 py-2 text-left text-sm hover:bg-[var(--logistica-subtle)]"
              >
                <span className="truncate text-[var(--logistica-ink)]">{customer.name}</span>
                <span className="shrink-0 text-xs text-[var(--logistica-faint)]">
                  {[customer.zone, customer.city].filter(Boolean).join(" · ")}
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
      {picked.length > 0 ? (
        <ol className="space-y-1">
          {picked.map((customer, index) => (
            <li key={customer.id} className="flex items-center gap-2 rounded-md bg-[var(--logistica-subtle)] px-2 py-1.5 text-sm">
              <span className="w-5 tabular-nums text-[var(--logistica-faint)]">{index + 1}</span>
              <span className="min-w-0 flex-1 truncate">{customer.name}</span>
              <button type="button" onClick={() => move(index, -1)} aria-label="Subir" className="p-1 text-[var(--logistica-muted)]">
                <ArrowUp className="size-3.5" />
              </button>
              <button type="button" onClick={() => move(index, 1)} aria-label="Bajar" className="p-1 text-[var(--logistica-muted)]">
                <ArrowDown className="size-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setPicked((current) => current.filter((item) => item.id !== customer.id))}
                aria-label="Quitar"
                className="p-1 text-[var(--logistica-muted)]"
              >
                <X className="size-3.5" />
              </button>
            </li>
          ))}
        </ol>
      ) : (
        <p className="text-xs text-[var(--logistica-faint)]">Todavía no hay paradas.</p>
      )}
      <button
        type="submit"
        disabled={saving || sellers.length === 0}
        className="inline-flex h-10 items-center rounded-md bg-[var(--logistica-cta)] px-4 text-sm font-semibold text-[var(--logistica-on-cta)] disabled:opacity-40"
      >
        {saving ? "Guardando…" : "Designar ruta"}
      </button>
    </form>
  );
}
