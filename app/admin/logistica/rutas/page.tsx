"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import { ArrowLeft, Loader2, Plus, RefreshCw, Route } from "lucide-react";
import { toast } from "sonner";
import { createBrowserSupabase } from "@/lib/supabase-client";
import { useAdminRole } from "@/hooks/use-admin-role";
import { fetchWarehouses, type Warehouse } from "@/lib/logistics/warehouses";
import {
  createDeliveryRoute,
  fetchDeliveryRoutes,
  fetchDrivers,
  fetchOrdersReadyForRoute,
  isLogisticsSchemaMissing,
  ROUTE_STATUS_LABELS,
  type DeliveryRoute,
  type DriverOption,
} from "@/lib/logistics/routes";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const fieldClass =
  "w-full rounded-lg border border-[var(--admin-line)] bg-[var(--admin-input)] px-3 py-2 text-sm text-[var(--admin-ink)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--admin-accent)]";

export default function RutasPage() {
  const supabase = useMemo(() => createBrowserSupabase(), []);
  const { role, userId } = useAdminRole();
  const canManage = role === "admin" || role === "supervisor" || role === "almacen";

  const [routes, setRoutes] = useState<DeliveryRoute[]>([]);
  const [drivers, setDrivers] = useState<DriverOption[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [readyOrders, setReadyOrders] = useState<
    Array<{ id: string; code: string; client_name?: string | null; city?: string | null; total_units?: number }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [routeDate, setRouteDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [driverId, setDriverId] = useState("");
  const [warehouseId, setWarehouseId] = useState("");
  const [notes, setNotes] = useState("");
  const [selectedOrders, setSelectedOrders] = useState<string[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [routeRows, driverRows, whRows, orderRows] = await Promise.all([
        fetchDeliveryRoutes(supabase, { role, userId }),
        fetchDrivers(supabase),
        fetchWarehouses(supabase),
        fetchOrdersReadyForRoute(supabase),
      ]);
      setRoutes(routeRows);
      setDrivers(driverRows);
      setWarehouses(whRows.filter((w) => w.is_active !== false));
      setReadyOrders(orderRows);
      setSchemaMissing(false);
    } catch (e: unknown) {
      const err = e as { message?: string };
      if (isLogisticsSchemaMissing(err) || /delivery_routes|route_stops/i.test(err.message || "")) {
        setSchemaMissing(true);
        setRoutes([]);
      } else {
        toast.error(err.message || "No se pudieron cargar rutas");
      }
    } finally {
      setLoading(false);
    }
  }, [supabase, role, userId]);

  useEffect(() => {
    void load();
  }, [load]);

  function openCreate() {
    setRouteDate(new Date().toISOString().slice(0, 10));
    setDriverId(drivers.find((d) => d.role === "repartidor")?.id || drivers[0]?.id || "");
    setWarehouseId(warehouses.find((w) => w.is_default)?.id || warehouses[0]?.id || "");
    setNotes("");
    setSelectedOrders([]);
    setOpen(true);
  }

  function toggleOrder(id: string) {
    setSelectedOrders((current) =>
      current.includes(id) ? current.filter((x) => x !== id) : [...current, id]
    );
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!canManage) return;
    setSaving(true);
    try {
      const route = await createDeliveryRoute(supabase, {
        routeDate,
        driverUserId: driverId || null,
        warehouseId: warehouseId || null,
        notes,
        createdBy: userId,
        orderIds: selectedOrders,
      });
      toast.success(`Ruta ${route.code} creada`);
      setOpen(false);
      await load();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "No se pudo crear la ruta");
    } finally {
      setSaving(false);
    }
  }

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
            <Route className="h-5 w-5 text-[var(--admin-accent)]" />
            <h1 className="text-2xl font-semibold text-[var(--admin-ink)]">Rutas y entregas</h1>
          </div>
          <p className="max-w-xl text-sm text-[var(--admin-muted)]">
            Asigna pedidos listos a un repartidor y registra entregas con GPS.
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-2 rounded-lg border border-[var(--admin-line)] px-3 py-2 text-sm"
          >
            <RefreshCw className="h-4 w-4" />
            Actualizar
          </button>
          {canManage && !schemaMissing && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--admin-accent)] px-3 py-2 text-sm font-semibold text-black"
            >
              <Plus className="h-4 w-4" />
              Nueva ruta
            </button>
          )}
        </div>
      </div>

      {schemaMissing && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 text-sm text-amber-100">
          <p className="font-semibold text-amber-50">Falta la migración SQL de Fase 5</p>
          <p className="mt-2">
            Ejecuta <code className="rounded bg-black/30 px-1.5 py-0.5">supabase_logistics_routes.sql</code> en
            Supabase.
          </p>
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-[var(--admin-muted)]">
          <Loader2 className="h-4 w-4 animate-spin" />
          Cargando rutas…
        </div>
      ) : routes.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--admin-line)] p-8 text-center text-sm text-[var(--admin-muted)]">
          No hay rutas. Completa picking de pedidos hasta <strong>listo despacho</strong> y crea una ruta.
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[var(--admin-line)]">
          <table className="w-full text-left text-sm">
            <thead className="bg-[var(--admin-panel)] text-xs uppercase tracking-wide text-[var(--admin-muted)]">
              <tr>
                <th className="px-4 py-3">Código</th>
                <th className="px-4 py-3">Fecha</th>
                <th className="px-4 py-3">Repartidor</th>
                <th className="px-4 py-3">Paradas</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3 text-right">Abrir</th>
              </tr>
            </thead>
            <tbody>
              {routes.map((route) => (
                <tr key={route.id} className="border-t border-[var(--admin-line)]">
                  <td className="px-4 py-3 font-mono text-[var(--admin-ink)]">{route.code}</td>
                  <td className="px-4 py-3 text-[var(--admin-muted)]">{route.route_date}</td>
                  <td className="px-4 py-3 text-[var(--admin-muted)]">{route.driver_name || "Sin asignar"}</td>
                  <td className="px-4 py-3 text-[var(--admin-muted)]">
                    {route.stops_done || 0}/{route.stops_count || 0}
                  </td>
                  <td className="px-4 py-3">
                    <span className="rounded-full bg-[var(--admin-accent)]/15 px-2.5 py-1 text-[10px] font-semibold uppercase text-[var(--admin-accent)]">
                      {ROUTE_STATUS_LABELS[route.status]}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/admin/logistica/rutas/${route.code}`}
                      className="rounded-lg border border-[var(--admin-line)] px-3 py-1.5 text-xs font-medium"
                    >
                      Abrir
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-h-[90vh] max-w-lg overflow-y-auto border-[var(--admin-line)] bg-[var(--admin-panel)] text-[var(--admin-ink)]">
          <DialogHeader>
            <DialogTitle>Nueva ruta</DialogTitle>
            <DialogDescription className="text-[var(--admin-muted)]">
              Solo pedidos en estado listo despacho.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={onSubmit} className="space-y-3">
            <label className="block space-y-1 text-xs font-semibold uppercase tracking-wide text-[var(--admin-muted)]">
              Fecha
              <input
                type="date"
                className={fieldClass}
                value={routeDate}
                onChange={(e) => setRouteDate(e.target.value)}
                required
              />
            </label>
            <label className="block space-y-1 text-xs font-semibold uppercase tracking-wide text-[var(--admin-muted)]">
              Repartidor
              <select className={fieldClass} value={driverId} onChange={(e) => setDriverId(e.target.value)}>
                <option value="">Sin asignar</option>
                {drivers.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name} ({d.role})
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1 text-xs font-semibold uppercase tracking-wide text-[var(--admin-muted)]">
              Almacén origen
              <select
                className={fieldClass}
                value={warehouseId}
                onChange={(e) => setWarehouseId(e.target.value)}
              >
                <option value="">—</option>
                {warehouses.map((w) => (
                  <option key={w.id} value={w.id}>
                    {w.code} · {w.name}
                  </option>
                ))}
              </select>
            </label>

            <div className="space-y-2">
              <p className="text-xs font-semibold uppercase tracking-wide text-[var(--admin-muted)]">
                Pedidos a incluir
              </p>
              {readyOrders.length === 0 ? (
                <p className="text-sm text-[var(--admin-muted)]">No hay pedidos listos para despacho.</p>
              ) : (
                <ul className="max-h-48 space-y-2 overflow-y-auto">
                  {readyOrders.map((order) => (
                    <li key={order.id}>
                      <label className="flex cursor-pointer items-start gap-2 rounded-xl border border-[var(--admin-line)] px-3 py-2 text-sm">
                        <input
                          type="checkbox"
                          checked={selectedOrders.includes(order.id)}
                          onChange={() => toggleOrder(order.id)}
                          className="mt-1"
                        />
                        <span>
                          <span className="font-mono font-medium">{order.code}</span>
                          <span className="block text-[var(--admin-muted)]">
                            {order.client_name || "Cliente"}
                            {order.city ? ` · ${order.city}` : ""} · {order.total_units || 0} uds
                          </span>
                        </span>
                      </label>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            <label className="block space-y-1 text-xs font-semibold uppercase tracking-wide text-[var(--admin-muted)]">
              Notas
              <textarea
                className={`${fieldClass} min-h-[64px]`}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </label>

            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg border border-[var(--admin-line)] px-3 py-2 text-sm"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving || selectedOrders.length === 0}
                className="inline-flex items-center gap-2 rounded-lg bg-[var(--admin-accent)] px-3 py-2 text-sm font-semibold text-black disabled:opacity-60"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Crear ruta
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
