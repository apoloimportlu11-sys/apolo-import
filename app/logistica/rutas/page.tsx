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
  fetchFieldRoutes,
  updateFieldRouteStatus,
  type FieldRoute,
  type FieldRouteStatus,
} from "@/lib/logistics/field-routes";
import {
  assignSelectedCoverage,
  groupCustomersByZone,
  type ZoneBucket,
} from "@/lib/logistics/zone-coverage";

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
  const [activeZone, setActiveZone] = useState<ZoneBucket | null>(null);
  const [covering, setCovering] = useState(false);
  const [coverProgress, setCoverProgress] = useState<{
    done: number;
    total: number;
  } | null>(null);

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

  async function assignFromZone(customerIds: string[]) {
    if (!canAssign || !userId || !coverSeller || !activeZone || covering) return;
    setCovering(true);
    setCoverProgress({ done: 0, total: customerIds.length });
    try {
      const result = await assignSelectedCoverage(supabase, {
        sellerUserId: coverSeller,
        zoneLabel: activeZone.label,
        customerIds,
        customers,
        routeDate: date,
        createdBy: userId,
        role: role || "admin",
        existingRoutes: routes,
        addToPortfolio: true,
        onProgress: (done, total) => setCoverProgress({ done, total }),
      });
      const sellerName =
        sellers.find((seller) => seller.id === coverSeller)?.name ||
        "el vendedor";
      toast.success(
        result.failed
          ? `${activeZone.label}: ${result.assigned} de ${result.total} en cartera de ${sellerName}. Ruta ${result.code}.`
          : `${result.total} locales de ${activeZone.label} → ${sellerName}. Ruta ${result.code}.`
      );
      setActiveZone(null);
      await load();
    } catch (caught) {
      const err = caught as { message?: string };
      toast.error(err.message || "No se pudo asignar la selección.");
    } finally {
      setCovering(false);
      setCoverProgress(null);
    }
  }

  async function handleCreate(values: {
    sellerUserId: string;
    notes: string;
    customerIds: string[];
  }) {
    if (!canAssign || !userId) return;
    setSaving(true);
    try {
      const result = await assignSelectedCoverage(supabase, {
        sellerUserId: values.sellerUserId,
        zoneLabel: values.notes.trim() || "ruta manual",
        customerIds: values.customerIds,
        customers,
        routeDate: date,
        createdBy: userId,
        role: role || "admin",
        existingRoutes: routes,
        addToPortfolio: true,
      });
      toast.success(
        `Ruta ${result.code}: ${result.total} paradas en cartera del vendedor`
      );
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
              Elige una zona, selecciona solo los locales que visitará y define el
              orden. El vendedor no recibe toda la zona automáticamente.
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
              <h2 className="font-heading text-xl font-semibold">
                Armar ruta por zona
              </h2>
              <p className="mt-1 max-w-xl text-sm text-[var(--logistica-muted)]">
                Entra a Tambo, Chilca, etc., marca solo los puestos del día y
                ordena las paradas. Zona ≠ cartera completa.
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
                  .filter(
                    (seller) =>
                      seller.role === "vendor" || seller.role === "supervisor"
                  )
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
              Asignando selección: {coverProgress.done} de {coverProgress.total}
            </p>
          ) : null}
          {activeZone ? (
            <ZoneAssignPanel
              zone={activeZone}
              customers={customers.filter((c) =>
                activeZone.customerIds.includes(c.id)
              )}
              sellerName={
                sellers.find((s) => s.id === coverSeller)?.name || "vendedor"
              }
              sellerReady={Boolean(coverSeller)}
              saving={covering}
              dateLabel={formatDate(date)}
              onBack={() => setActiveZone(null)}
              onSubmit={(ids) => void assignFromZone(ids)}
            />
          ) : zones.length === 0 ? (
            <p className="text-sm text-[var(--logistica-muted)]">
              No hay zonas cargadas en los establecimientos.
            </p>
          ) : (
            <ul className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {zones.map((zone) => (
                <li
                  key={zone.key}
                  className="flex items-center justify-between gap-3 rounded-md border border-[var(--logistica-line)] px-3 py-3"
                >
                  <div>
                    <p className="font-semibold text-[var(--logistica-ink)]">
                      {zone.label}
                    </p>
                    <p className="text-sm text-[var(--logistica-muted)]">
                      {zone.count}{" "}
                      {zone.count === 1 ? "cliente" : "clientes"} · elige
                      cuáles
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!coverSeller || covering}
                    onClick={() => setActiveZone(zone)}
                    className="h-9 shrink-0 rounded-full bg-[var(--logistica-cta)] px-3 text-xs font-semibold text-[var(--logistica-on-cta)] disabled:opacity-50"
                  >
                    Elegir locales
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

function ZoneAssignPanel({
  zone,
  customers,
  sellerName,
  sellerReady,
  saving,
  dateLabel,
  onBack,
  onSubmit,
}: {
  zone: ZoneBucket;
  customers: CrmCustomer[];
  sellerName: string;
  sellerReady: boolean;
  saving: boolean;
  dateLabel: string;
  onBack: () => void;
  onSubmit: (customerIds: string[]) => void;
}) {
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [order, setOrder] = useState<CrmCustomer[]>([]);

  const visible = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle) return customers;
    return customers.filter((customer) =>
      [customer.name, customer.address, customer.contact_name, customer.zone]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(needle)
    );
  }, [customers, query]);

  function toggle(customer: CrmCustomer) {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(customer.id)) next.delete(customer.id);
      else next.add(customer.id);
      return next;
    });
    setOrder((prev) => {
      if (prev.some((c) => c.id === customer.id)) {
        return prev.filter((c) => c.id !== customer.id);
      }
      return [...prev, customer];
    });
  }

  function selectAllVisible() {
    setSelected((prev) => {
      const next = new Set(prev);
      for (const c of visible) next.add(c.id);
      return next;
    });
    setOrder((prev) => {
      const have = new Set(prev.map((c) => c.id));
      const add = visible.filter((c) => !have.has(c.id));
      return [...prev, ...add];
    });
  }

  function clearSelection() {
    setSelected(new Set());
    setOrder([]);
  }

  function move(index: number, direction: -1 | 1) {
    const next = index + direction;
    if (next < 0 || next >= order.length) return;
    const copy = order.slice();
    const [item] = copy.splice(index, 1);
    copy.splice(next, 0, item);
    setOrder(copy);
  }

  return (
    <div className="space-y-3 rounded-md border border-[var(--logistica-accent)]/40 bg-[var(--logistica-subtle)]/40 p-4">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <button
            type="button"
            onClick={onBack}
            className="text-xs font-semibold text-[var(--logistica-accent)]"
          >
            ← Volver a zonas
          </button>
          <h3 className="mt-1 font-heading text-lg font-semibold text-[var(--logistica-ink)]">
            {zone.label}
          </h3>
          <p className="mt-1 text-sm text-[var(--logistica-muted)]">
            {zone.count} en la zona · marca solo los que irá{" "}
            <strong className="font-semibold text-[var(--logistica-ink)]">
              {sellerName}
            </strong>{" "}
            el {dateLabel}. No se asigna la zona entera.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={selectAllVisible}
            className="h-8 rounded-full border border-[var(--logistica-line)] px-3 text-xs font-medium"
          >
            Marcar visibles
          </button>
          <button
            type="button"
            onClick={clearSelection}
            className="h-8 rounded-full border border-[var(--logistica-line)] px-3 text-xs font-medium"
          >
            Limpiar
          </button>
        </div>
      </div>

      <label className="block text-xs text-[var(--logistica-muted)]">
        Buscar en {zone.label}
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Nombre o dirección"
          className={`${fieldClass} mt-1`}
        />
      </label>

      <ul className="max-h-56 overflow-y-auto rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)]">
        {visible.length === 0 ? (
          <li className="px-3 py-4 text-sm text-[var(--logistica-muted)]">
            Sin coincidencias.
          </li>
        ) : (
          visible.map((customer) => {
            const on = selected.has(customer.id);
            return (
              <li key={customer.id} className="border-b border-[var(--logistica-line)] last:border-0">
                <label className="flex cursor-pointer items-start gap-3 px-3 py-2.5 hover:bg-[var(--logistica-subtle)]">
                  <input
                    type="checkbox"
                    checked={on}
                    onChange={() => toggle(customer)}
                    className="mt-1 accent-[var(--logistica-cta)]"
                  />
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-medium text-[var(--logistica-ink)]">
                      {customer.name}
                    </span>
                    <span className="block truncate text-xs text-[var(--logistica-muted)]">
                      {[customer.address, customer.contact_name]
                        .filter(Boolean)
                        .join(" · ") || "Sin dirección"}
                    </span>
                  </span>
                </label>
              </li>
            );
          })
        )}
      </ul>

      {order.length > 0 ? (
        <div>
          <p className="mb-2 text-xs font-semibold uppercase tracking-[0.12em] text-[var(--logistica-muted)]">
            Orden de visita · {order.length}
          </p>
          <ol className="space-y-1">
            {order.map((customer, index) => (
              <li
                key={customer.id}
                className="flex items-center gap-2 rounded-md bg-[var(--logistica-surface)] px-2 py-1.5 text-sm"
              >
                <span className="w-5 tabular-nums text-[var(--logistica-faint)]">
                  {index + 1}
                </span>
                <span className="min-w-0 flex-1 truncate">{customer.name}</span>
                <button
                  type="button"
                  onClick={() => move(index, -1)}
                  aria-label="Subir"
                  className="p-1 text-[var(--logistica-muted)]"
                >
                  <ArrowUp className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => move(index, 1)}
                  aria-label="Bajar"
                  className="p-1 text-[var(--logistica-muted)]"
                >
                  <ArrowDown className="size-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => toggle(customer)}
                  aria-label="Quitar"
                  className="p-1 text-[var(--logistica-muted)]"
                >
                  <X className="size-3.5" />
                </button>
              </li>
            ))}
          </ol>
        </div>
      ) : (
        <p className="text-xs text-[var(--logistica-faint)]">
          Ningún local marcado todavía.
        </p>
      )}

      <button
        type="button"
        disabled={saving || !sellerReady || order.length === 0}
        onClick={() => onSubmit(order.map((c) => c.id))}
        className="inline-flex h-10 items-center rounded-md bg-[var(--logistica-cta)] px-4 text-sm font-semibold text-[var(--logistica-on-cta)] disabled:opacity-40"
      >
        {saving
          ? "Asignando…"
          : `Asignar ${order.length || ""} parada${order.length === 1 ? "" : "s"} a ${sellerName}`}
      </button>
    </div>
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
