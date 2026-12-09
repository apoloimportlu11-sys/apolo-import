"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Play, Plus, RefreshCw, Truck } from "lucide-react";
import { toast } from "sonner";
import { createBrowserSupabase } from "@/lib/supabase-client";
import { useAdminRole } from "@/hooks/use-admin-role";
import {
  FieldEmpty,
  FieldError,
  FieldLoading,
} from "@/components/logistica/FieldState";
import {
  createDeliveryRoute,
  fetchDeliveryRoutes,
  fetchDrivers,
  fetchOrdersReadyForRoute,
  startRoute,
  type DeliveryRoute,
  type DriverOption,
} from "@/lib/logistics/routes";
import { isLogisticsSchemaMissing } from "@/lib/logistics/warehouses";

function todayInput() {
  const now = new Date();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${m}-${d}`;
}

function formatDate(value: string | null | undefined) {
  if (!value) return "—";
  try {
    return new Intl.DateTimeFormat("es-PE", {
      day: "numeric",
      month: "short",
      year: "numeric",
    }).format(new Date(`${value}T12:00:00`));
  } catch {
    return value;
  }
}

export default function LogisticaRepartoPage() {
  const supabase = useMemo(() => createBrowserSupabase(), []);
  const { role, userId, loading: roleLoading } = useAdminRole();
  const canSee =
    role === "admin" || role === "supervisor" || role === "repartidor";
  const canManage = role === "admin" || role === "supervisor";

  const [rows, setRows] = useState<DeliveryRoute[]>([]);
  const [readyOrders, setReadyOrders] = useState<
    Array<{
      id: string;
      code: string;
      client_name: string | null;
      city: string | null;
      total_units: number | null;
    }>
  >([]);
  const [drivers, setDrivers] = useState<DriverOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [composeOpen, setComposeOpen] = useState(false);
  const [routeDate, setRouteDate] = useState(todayInput);
  const [driverId, setDriverId] = useState("");
  const [notes, setNotes] = useState("");
  const [selectedOrders, setSelectedOrders] = useState<string[]>([]);

  const load = useCallback(async () => {
    if (roleLoading) return;
    if (!canSee) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [routes, orders, driverRows] = await Promise.all([
        fetchDeliveryRoutes(supabase, { role, userId }),
        canManage
          ? fetchOrdersReadyForRoute(supabase)
          : Promise.resolve([]),
        canManage ? fetchDrivers(supabase) : Promise.resolve([] as DriverOption[]),
      ]);
      setRows(routes);
      setReadyOrders(
        (orders || []).map((o) => ({
          id: String(o.id),
          code: String(o.code),
          client_name: (o.client_name as string | null) || null,
          city: (o.city as string | null) || null,
          total_units: o.total_units == null ? null : Number(o.total_units),
        }))
      );
      setDrivers(
        (driverRows || []).filter(
          (d) => d.role === "repartidor" || d.role === "admin"
        )
      );
      setSchemaMissing(false);
    } catch (e: unknown) {
      const err = e as { message?: string };
      if (isLogisticsSchemaMissing(err)) {
        setSchemaMissing(true);
        setRows([]);
      } else {
        setError(err.message || "No se pudieron cargar rutas de reparto");
      }
    } finally {
      setLoading(false);
    }
  }, [canManage, canSee, role, roleLoading, supabase, userId]);

  useEffect(() => {
    void load();
  }, [load]);

  function toggleOrder(id: string) {
    setSelectedOrders((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  async function handleCreate() {
    if (!canManage || !userId) return;
    if (!selectedOrders.length) {
      toast.error("Selecciona al menos un pedido listo");
      return;
    }
    setSaving(true);
    try {
      const route = await createDeliveryRoute(supabase, {
        routeDate,
        driverUserId: driverId || null,
        notes: notes || null,
        createdBy: userId,
        orderIds: selectedOrders,
      });
      toast.success(`Ruta ${route.code} creada`);
      setComposeOpen(false);
      setSelectedOrders([]);
      setNotes("");
      await load();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "No se pudo crear la ruta");
    } finally {
      setSaving(false);
    }
  }

  async function handleStart(route: DeliveryRoute) {
    if (!canManage) return;
    setSaving(true);
    try {
      await startRoute(supabase, { routeId: route.id, actorId: userId });
      toast.success(`${route.code} en curso`);
      await load();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "No se pudo iniciar");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--logistica-accent)]">
            Fase H · despacho
          </p>
          <h1 className="mt-1.5 font-heading text-2xl font-bold tracking-tight">
            Reparto
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-[var(--logistica-muted)]">
            Asigna pedidos listos a una ruta, elige repartidor e inicia el
            recorrido. El móvil del repartidor marca entregas.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-2 rounded-md border border-[var(--logistica-line)] px-3 py-2 text-sm font-medium"
          >
            <RefreshCw className="size-4" />
            Actualizar
          </button>
          {canManage ? (
            <button
              type="button"
              onClick={() => setComposeOpen((v) => !v)}
              className="inline-flex items-center gap-2 rounded-md bg-[var(--logistica-red)] px-3 py-2 text-sm font-semibold text-white"
            >
              <Plus className="size-4" />
              {composeOpen ? "Cerrar" : "Nueva ruta"}
            </button>
          ) : null}
        </div>
      </header>

      {error ? <FieldError message={error} onRetry={() => void load()} /> : null}

      {composeOpen && canManage ? (
        <section className="space-y-3 rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4">
          <h2 className="font-heading text-base font-semibold">Armar ruta</h2>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">
              <span className="mb-1 block font-medium">Fecha</span>
              <input
                type="date"
                value={routeDate}
                onChange={(e) => setRouteDate(e.target.value)}
                className="h-10 w-full rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] px-3"
              />
            </label>
            <label className="text-sm">
              <span className="mb-1 block font-medium">Repartidor</span>
              <select
                value={driverId}
                onChange={(e) => setDriverId(e.target.value)}
                className="h-10 w-full rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] px-3"
              >
                <option value="">Sin asignar aún</option>
                {drivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <label className="block text-sm">
            <span className="mb-1 block font-medium">Notas</span>
            <input
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="h-10 w-full rounded-md border border-[var(--logistica-line)] px-3"
              placeholder="Opcional"
            />
          </label>
          <div>
            <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--logistica-muted)]">
              Pedidos listos ({readyOrders.length})
            </p>
            {readyOrders.length === 0 ? (
              <p className="text-sm text-[var(--logistica-muted)]">
                No hay pedidos en estado listo_despacho sin ruta.
              </p>
            ) : (
              <ul className="max-h-56 space-y-1 overflow-y-auto rounded-md border border-[var(--logistica-line)] p-2">
                {readyOrders.map((order) => (
                  <li key={order.id}>
                    <label className="flex cursor-pointer items-start gap-2 rounded-md px-2 py-1.5 text-sm hover:bg-[var(--logistica-subtle)]">
                      <input
                        type="checkbox"
                        checked={selectedOrders.includes(order.id)}
                        onChange={() => toggleOrder(order.id)}
                        className="mt-1"
                      />
                      <span>
                        <span className="font-semibold">{order.code}</span>
                        {" · "}
                        {order.client_name || "Cliente"}
                        {order.city ? ` · ${order.city}` : ""}
                        {order.total_units != null
                          ? ` · ${order.total_units} u`
                          : ""}
                      </span>
                    </label>
                  </li>
                ))}
              </ul>
            )}
          </div>
          <button
            type="button"
            disabled={saving || selectedOrders.length === 0}
            onClick={() => void handleCreate()}
            className="inline-flex h-10 items-center gap-2 rounded-md bg-[var(--logistica-red)] px-3 text-sm font-semibold text-white disabled:opacity-50"
          >
            Crear ruta ({selectedOrders.length})
          </button>
        </section>
      ) : null}

      {roleLoading || loading ? (
        <FieldLoading label="Cargando reparto…" />
      ) : !canSee ? (
        <FieldEmpty
          title="Sin acceso"
          description="Reparto es para admin, supervisor o repartidor."
        />
      ) : schemaMissing ? (
        <FieldEmpty
          title="Sin tablas de reparto"
          description="No hay `delivery_routes` accesible en este entorno."
        />
      ) : rows.length === 0 ? (
        <FieldEmpty
          title="Sin rutas de entrega"
          description="Crea una ruta con pedidos listos para despacho."
        />
      ) : (
        <section className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)]">
          <header className="flex items-center gap-2 border-b border-[var(--logistica-line)] px-4 py-3">
            <Truck className="size-4 text-[var(--logistica-primary)]" />
            <h2 className="font-heading text-sm font-semibold">
              Rutas recientes · {rows.length}
            </h2>
          </header>
          <ul className="divide-y divide-[var(--logistica-line)]">
            {rows.map((route) => (
              <li
                key={route.id}
                className="flex flex-wrap items-start justify-between gap-3 px-4 py-3"
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[var(--logistica-ink)]">
                    {route.code || route.id.slice(0, 8)}
                    <span className="ml-2 text-xs font-medium text-[var(--logistica-muted)]">
                      {route.status || "—"}
                    </span>
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--logistica-muted)]">
                    {formatDate(route.route_date)}
                    {route.driver_name ? ` · ${route.driver_name}` : " · sin repartidor"}
                    {route.warehouse_name ? ` · ${route.warehouse_name}` : ""}
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <p className="shrink-0 text-xs tabular-nums text-[var(--logistica-muted)]">
                    {route.stops_done ?? 0}/{route.stops_count ?? 0} paradas
                  </p>
                  {canManage && route.status === "planificada" ? (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleStart(route)}
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--logistica-line)] px-2 py-1 text-xs font-semibold"
                    >
                      <Play className="size-3.5" />
                      Iniciar
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
