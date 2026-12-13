"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import {
  AlertTriangle,
  CheckCircle2,
  MapPin,
  Package,
  Play,
  RefreshCw,
  Truck,
} from "lucide-react";
import { toast } from "sonner";
import { createBrowserSupabase } from "@/lib/supabase-client";
import { useAdminRole } from "@/hooks/use-admin-role";
import {
  FieldEmpty,
  FieldError,
  FieldLoading,
} from "@/components/logistica/FieldState";
import {
  COLLECTION_METHOD_LABELS,
  STOP_STATUS_LABELS,
  assignRouteDriver,
  closeRoute,
  createDeliveryRoute,
  enrichRouteStopDestinations,
  fetchBouncedStops,
  fetchDeliveryRoutes,
  fetchDispatchBoardOrders,
  fetchDrivers,
  fetchRouteShiftDetail,
  fetchRouteStopsDetail,
  markOrdersReadyForDispatch,
  startRoute,
  type BouncedStopRow,
  type DeliveryRoute,
  type DispatchBoardOrder,
  type DriverOption,
  type ProductTotal,
  type RouteShiftDetail,
  type RouteStop,
} from "@/lib/logistics/routes";
import { ORDER_STATUS_LABELS } from "@/lib/logistics/orders";
import { ReportTab } from "./ReportTab";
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

function formatTime(value: string | null | undefined) {
  if (!value) return "";
  try {
    return new Intl.DateTimeFormat("es-PE", {
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(value));
  } catch {
    return "";
  }
}

function money(value: number | null | undefined) {
  return new Intl.NumberFormat("es-PE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value || 0);
}

function formatDateTime(value: string | null | undefined) {
  if (!value) return "—";
  try {
    return new Intl.DateTimeFormat("es-PE", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(value));
  } catch {
    return value;
  }
}

type BoardTab = "cola" | "rutas" | "rebotes" | "reporte";

export default function LogisticaRepartoPage() {
  const supabase = useMemo(() => createBrowserSupabase(), []);
  const { role, userId, loading: roleLoading } = useAdminRole();
  const canSee =
    role === "admin" || role === "supervisor" || role === "repartidor";
  const canManage = role === "admin" || role === "supervisor";

  const [tab, setTab] = useState<BoardTab>("cola");
  const [boardOrders, setBoardOrders] = useState<DispatchBoardOrder[]>([]);
  const [rows, setRows] = useState<DeliveryRoute[]>([]);
  const [drivers, setDrivers] = useState<DriverOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [schemaMissing, setSchemaMissing] = useState(false);

  const [routeDate, setRouteDate] = useState(todayInput);
  const [driverId, setDriverId] = useState("");
  const [notes, setNotes] = useState("");
  const [selectedOrders, setSelectedOrders] = useState<string[]>([]);
  const [cityFilter, setCityFilter] = useState("");
  const [query, setQuery] = useState("");

  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [expandedStops, setExpandedStops] = useState<RouteStop[]>([]);
  const [expandedShift, setExpandedShift] = useState<RouteShiftDetail | null>(
    null
  );
  const [expandedLoading, setExpandedLoading] = useState(false);
  const [bounces, setBounces] = useState<BouncedStopRow[]>([]);

  const load = useCallback(async () => {
    if (roleLoading) return;
    if (!canSee) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [routes, board, driverRows, bounceRows] = await Promise.all([
        fetchDeliveryRoutes(supabase, { role, userId }),
        canManage
          ? fetchDispatchBoardOrders(supabase)
          : Promise.resolve([] as DispatchBoardOrder[]),
        canManage
          ? fetchDrivers(supabase)
          : Promise.resolve([] as DriverOption[]),
        fetchBouncedStops(supabase, { days: 21, limit: 100 }),
      ]);
      setRows(routes);
      setBoardOrders(board);
      setBounces(bounceRows);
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
        setBoardOrders([]);
        setBounces([]);
      } else {
        setError(err.message || "No se pudo cargar el centro de reparto");
      }
    } finally {
      setLoading(false);
    }
  }, [canManage, canSee, role, roleLoading, supabase, userId]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (!roleLoading && role === "repartidor") setTab("rutas");
  }, [role, roleLoading]);

  const cities = useMemo(() => {
    const set = new Set<string>();
    for (const order of boardOrders) {
      const city = (order.city || "").trim();
      if (city) set.add(city);
    }
    return [...set].sort((a, b) => a.localeCompare(b, "es"));
  }, [boardOrders]);

  const filteredOrders = useMemo(() => {
    const q = query.trim().toLowerCase();
    return boardOrders.filter((order) => {
      if (cityFilter && (order.city || "").trim() !== cityFilter) return false;
      if (!q) return true;
      const hay = [
        order.code,
        order.client_name,
        order.city,
        order.seller_name,
        order.phone,
        ...order.lines.map((l) => l.product_name),
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return hay.includes(q);
    });
  }, [boardOrders, cityFilter, query]);

  const pendingCount = boardOrders.filter(
    (o) => o.status === "confirmado" || o.status === "en_preparacion"
  ).length;
  const readyCount = boardOrders.filter(
    (o) => o.status === "listo_despacho"
  ).length;
  const todayRoutes = rows.filter((r) => r.route_date === todayInput());
  const inProgressToday = todayRoutes.filter(
    (r) => r.status === "en_curso"
  ).length;

  function toggleOrder(id: string) {
    setSelectedOrders((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]
    );
  }

  function selectVisible() {
    setSelectedOrders(filteredOrders.map((o) => o.id));
  }

  async function handleMarkReady(ids: string[]) {
    if (!canManage || !userId || !ids.length) return;
    setSaving(true);
    try {
      const result = await markOrdersReadyForDispatch(supabase, {
        orderIds: ids,
        actorId: userId,
      });
      toast.success(
        result.updated
          ? `${result.updated} pedido(s) listos para ruta`
          : "Ya estaban listos"
      );
      setSelectedOrders([]);
      await load();
    } catch (e: unknown) {
      toast.error(
        e instanceof Error ? e.message : "No se pudo alistar el pedido"
      );
    } finally {
      setSaving(false);
    }
  }

  async function handleCreateRoute() {
    if (!canManage || !userId) return;
    if (!selectedOrders.length) {
      toast.error("Selecciona al menos un pedido");
      return;
    }
    if (!driverId) {
      toast.error("Elige un repartidor");
      return;
    }
    setSaving(true);
    try {
      const route = await createDeliveryRoute(supabase, {
        routeDate,
        driverUserId: driverId,
        notes: notes || null,
        createdBy: userId,
        orderIds: selectedOrders,
        promoteToReady: true,
      });
      toast.success(`Ruta ${route.code} creada · ${selectedOrders.length} paradas`);
      setSelectedOrders([]);
      setNotes("");
      setTab("rutas");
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
      const geo = await enrichRouteStopDestinations(supabase, route.id);
      await startRoute(supabase, { routeId: route.id, actorId: userId });
      toast.success(
        geo.updated
          ? `${route.code} en curso · ${geo.updated} parada(s) con GPS`
          : `${route.code} en curso · visible en la app del repartidor`
      );
      await load();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "No se pudo iniciar");
    } finally {
      setSaving(false);
    }
  }

  async function handleEnrichGps(route: DeliveryRoute) {
    if (!canManage) return;
    setSaving(true);
    try {
      const geo = await enrichRouteStopDestinations(supabase, route.id);
      toast.success(
        geo.updated
          ? `${geo.updated} parada(s) geocodificadas`
          : "No había paradas sin GPS o no se pudo resolver"
      );
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "No se pudo geocodificar");
    } finally {
      setSaving(false);
    }
  }

  async function handleAssignDriver(route: DeliveryRoute, nextDriver: string) {
    if (!canManage) return;
    setSaving(true);
    try {
      await assignRouteDriver(supabase, {
        routeId: route.id,
        driverUserId: nextDriver || null,
      });
      toast.success("Repartidor actualizado");
      await load();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "No se pudo asignar");
    } finally {
      setSaving(false);
    }
  }

  async function handleClose(route: DeliveryRoute) {
    if (!canManage) return;
    const ok = window.confirm(
      `¿Cerrar la ruta ${route.code}? Ya no se podrán registrar más entregas.`
    );
    if (!ok) return;
    setSaving(true);
    try {
      await closeRoute(supabase, { routeId: route.id, actorId: userId });
      toast.success(`${route.code} cerrada`);
      await load();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "No se pudo cerrar la ruta");
    } finally {
      setSaving(false);
    }
  }

  async function toggleExpand(route: DeliveryRoute) {
    if (expandedId === route.id) {
      setExpandedId(null);
      setExpandedStops([]);
      setExpandedShift(null);
      return;
    }
    setExpandedId(route.id);
    setExpandedShift(null);
    setExpandedLoading(true);
    try {
      const stops = await fetchRouteStopsDetail(supabase, route.id);
      setExpandedStops(stops);
      try {
        setExpandedShift(await fetchRouteShiftDetail(supabase, route, stops));
      } catch {
        // La jornada es complementaria: si falla, las paradas siguen visibles.
        setExpandedShift(null);
      }
    } catch (e: unknown) {
      toast.error(
        e instanceof Error ? e.message : "No se pudieron cargar las paradas"
      );
      setExpandedStops([]);
    } finally {
      setExpandedLoading(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--logistica-accent)]">
            Centro de despacho
          </p>
          <h1 className="mt-1.5 font-heading text-2xl font-bold tracking-tight">
            Reparto
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-[var(--logistica-muted)]">
            De pedidos de campo a ruta del repartidor: alista, asigna, inicia y
            revisa cobros, destinatarios y evidencias.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-2 rounded-md border border-[var(--logistica-line)] px-3 py-2 text-sm font-medium"
        >
          <RefreshCw className="size-4" />
          Actualizar
        </button>
      </header>

      {error ? <FieldError message={error} onRetry={() => void load()} /> : null}

      {roleLoading || loading ? (
        <FieldLoading label="Cargando centro de reparto…" />
      ) : !canSee ? (
        <FieldEmpty
          title="Sin acceso"
          description="Reparto es para admin, supervisor o repartidor."
        />
      ) : schemaMissing ? (
        <FieldEmpty
          title="Sin tablas de reparto"
          description="No hay delivery_routes accesible en este entorno."
        />
      ) : (
        <>
          <section className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Kpi
              icon={Package}
              label="Por alistar"
              value={pendingCount}
              hint="Confirmados / en preparación"
            />
            <Kpi
              icon={CheckCircle2}
              label="Listos para ruta"
              value={readyCount}
              hint="Sin asignar aún"
            />
            <Kpi
              icon={Truck}
              label="Rutas hoy"
              value={todayRoutes.length}
              hint={`${inProgressToday} en curso`}
            />
            <Kpi
              icon={AlertTriangle}
              label="Rebotes"
              value={bounces.length}
              hint="Últimos 21 días"
            />
          </section>

          <div className="flex flex-wrap gap-2">
            {canManage ? (
              <TabButton
                active={tab === "cola"}
                onClick={() => setTab("cola")}
                label={`Cola de pedidos (${boardOrders.length})`}
              />
            ) : null}
            <TabButton
              active={tab === "rutas"}
              onClick={() => setTab("rutas")}
              label={`Rutas (${rows.length})`}
            />
            <TabButton
              active={tab === "rebotes"}
              onClick={() => setTab("rebotes")}
              label={`Rebotes (${bounces.length})`}
            />
            {canManage ? (
              <TabButton
                active={tab === "reporte"}
                onClick={() => setTab("reporte")}
                label="Reporte"
              />
            ) : null}
          </div>

          {tab === "reporte" && canManage ? (
            <ReportTab supabase={supabase} drivers={drivers} />
          ) : null}

          {tab === "cola" && canManage ? (
            <section className="space-y-4">
              <div className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4">
                <h2 className="font-heading text-base font-semibold">
                  Armar ruta de despacho
                </h2>
                <p className="mt-1 text-xs text-[var(--logistica-muted)]">
                  Puedes seleccionar pedidos aún en confirmado: al crear la ruta
                  se marcan listos y se asignan al repartidor.
                </p>
                <div className="mt-3 grid gap-3 sm:grid-cols-2">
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
                      <option value="">Selecciona repartidor</option>
                      {drivers.map((d) => (
                        <option key={d.id} value={d.id}>
                          {d.name}
                          {d.role === "repartidor" ? "" : ` · ${d.role}`}
                        </option>
                      ))}
                    </select>
                  </label>
                </div>
                <label className="mt-3 block text-sm">
                  <span className="mb-1 block font-medium">Notas de ruta</span>
                  <input
                    value={notes}
                    onChange={(e) => setNotes(e.target.value)}
                    className="h-10 w-full rounded-md border border-[var(--logistica-line)] px-3"
                    placeholder="Ej. El Tambo · mañana"
                  />
                </label>
                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    disabled={saving || selectedOrders.length === 0 || !driverId}
                    onClick={() => void handleCreateRoute()}
                    className="inline-flex h-10 items-center gap-2 rounded-md bg-[var(--logistica-red)] px-3 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    <Truck className="size-4" />
                    Crear ruta e iniciar despacho ({selectedOrders.length})
                  </button>
                  <button
                    type="button"
                    disabled={saving || selectedOrders.length === 0}
                    onClick={() => void handleMarkReady(selectedOrders)}
                    className="inline-flex h-10 items-center gap-2 rounded-md border border-[var(--logistica-line)] px-3 text-sm font-medium disabled:opacity-50"
                  >
                    Solo marcar listos
                  </button>
                  <button
                    type="button"
                    onClick={selectVisible}
                    className="inline-flex h-10 items-center rounded-md border border-[var(--logistica-line)] px-3 text-sm"
                  >
                    Seleccionar visibles
                  </button>
                  {selectedOrders.length ? (
                    <button
                      type="button"
                      onClick={() => setSelectedOrders([])}
                      className="inline-flex h-10 items-center rounded-md px-3 text-sm text-[var(--logistica-muted)]"
                    >
                      Limpiar
                    </button>
                  ) : null}
                </div>
              </div>

              <div className="flex flex-wrap gap-2">
                <input
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  placeholder="Buscar código, local, producto, vendedor…"
                  className="h-10 min-w-[220px] flex-1 rounded-md border border-[var(--logistica-line)] px-3 text-sm"
                />
                <select
                  value={cityFilter}
                  onChange={(e) => setCityFilter(e.target.value)}
                  className="h-10 rounded-md border border-[var(--logistica-line)] px-3 text-sm"
                >
                  <option value="">Todas las zonas/ciudades</option>
                  {cities.map((city) => (
                    <option key={city} value={city}>
                      {city}
                    </option>
                  ))}
                </select>
              </div>

              {filteredOrders.length === 0 ? (
                <FieldEmpty
                  title="Sin pedidos pendientes de despacho"
                  description="Cuando el vendedor registre ventas en la app, aparecen aquí para alistar y asignar al repartidor."
                />
              ) : (
                <ul className="space-y-2">
                  {filteredOrders.map((order) => {
                    const selected = selectedOrders.includes(order.id);
                    return (
                      <li key={order.id}>
                        <label
                          className={`flex cursor-pointer gap-3 rounded-md border px-3 py-3 transition-colors ${
                            selected
                              ? "border-[var(--logistica-red)] bg-[var(--logistica-subtle)]"
                              : "border-[var(--logistica-line)] bg-[var(--logistica-surface)]"
                          }`}
                        >
                          <input
                            type="checkbox"
                            className="mt-1"
                            checked={selected}
                            onChange={() => toggleOrder(order.id)}
                          />
                          <div className="min-w-0 flex-1">
                            <div className="flex flex-wrap items-start justify-between gap-2">
                              <div>
                                <p className="text-sm font-semibold text-[var(--logistica-ink)]">
                                  {order.code}
                                  <span className="ml-2 text-xs font-medium text-[var(--logistica-muted)]">
                                    {ORDER_STATUS_LABELS[order.status] ||
                                      order.status}
                                  </span>
                                  {order.is_field ? (
                                    <span className="ml-2 text-[10px] font-semibold uppercase tracking-wide text-[var(--logistica-accent)]">
                                      Campo
                                    </span>
                                  ) : null}
                                </p>
                                <p className="mt-0.5 text-sm text-[var(--logistica-ink)]">
                                  {order.client_name || "Cliente"}
                                  {order.city ? (
                                    <span className="text-[var(--logistica-muted)]">
                                      {" "}
                                      · <MapPin className="inline size-3" />{" "}
                                      {order.city}
                                    </span>
                                  ) : null}
                                </p>
                              </div>
                              <p className="text-xs tabular-nums text-[var(--logistica-muted)]">
                                {order.total_units != null
                                  ? `${order.total_units} u`
                                  : ""}
                                {order.created_at
                                  ? ` · ${formatTime(order.created_at)}`
                                  : ""}
                              </p>
                            </div>
                            <p className="mt-1 text-xs text-[var(--logistica-muted)]">
                              {order.seller_name
                                ? `Vendedor: ${order.seller_name}`
                                : "Sin vendedor"}
                              {order.phone ? ` · ${order.phone}` : ""}
                            </p>
                            {order.lines.length ? (
                              <ul className="mt-2 space-y-0.5 border-t border-[var(--logistica-line)] pt-2 text-xs text-[var(--logistica-ink)]">
                                {order.lines.map((line, idx) => (
                                  <li key={`${order.id}-${idx}`}>
                                    <strong>×{line.quantity}</strong>{" "}
                                    {[line.brand, line.product_name]
                                      .filter(Boolean)
                                      .join(" ")}
                                    {line.presentation_label
                                      ? ` · ${line.presentation_label}`
                                      : ""}
                                  </li>
                                ))}
                              </ul>
                            ) : (
                              <p className="mt-2 text-xs text-[var(--logistica-muted)]">
                                Sin líneas de producto
                              </p>
                            )}
                          </div>
                        </label>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          ) : null}

          {tab === "cola" && !canManage ? (
            <FieldEmpty
              title="Vista de repartidor"
              description="Tus rutas asignadas están en la pestaña Rutas. El armado lo hace admin/supervisor."
            />
          ) : null}

          {tab === "rutas" ? (
            <section className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)]">
              <header className="flex items-center gap-2 border-b border-[var(--logistica-line)] px-4 py-3">
                <Truck className="size-4 text-[var(--logistica-primary)]" />
                <h2 className="font-heading text-sm font-semibold">
                  Rutas · {rows.length}
                </h2>
              </header>
              {rows.length === 0 ? (
                <div className="p-4">
                  <FieldEmpty
                    title="Sin rutas todavía"
                    description="Arma la primera desde la cola de pedidos."
                  />
                </div>
              ) : (
                <ul className="divide-y divide-[var(--logistica-line)]">
                  {rows.map((route) => (
                    <li key={route.id} className="px-4 py-3">
                      <div className="flex flex-wrap items-start justify-between gap-3">
                        <button
                          type="button"
                          className="min-w-0 text-left"
                          onClick={() => void toggleExpand(route)}
                        >
                          <p className="text-sm font-semibold text-[var(--logistica-ink)]">
                            {route.code || route.id.slice(0, 8)}
                            <span className="ml-2 text-xs font-medium text-[var(--logistica-muted)]">
                              {route.status || "—"}
                            </span>
                          </p>
                          <p className="mt-0.5 text-xs text-[var(--logistica-muted)]">
                            {formatDate(route.route_date)}
                            {route.driver_name
                              ? ` · ${route.driver_name}`
                              : " · sin repartidor"}
                            <span className="ml-1 text-[var(--logistica-accent)]">
                              {expandedId === route.id
                                ? "· ocultar paradas"
                                : "· ver POD / paradas"}
                            </span>
                          </p>
                          <p className="mt-1 text-xs text-[var(--logistica-ink)]">
                            {route.pickup_confirmed_at
                              ? "Recojo confirmado"
                              : "Recojo pendiente"}
                            {" · "}
                            {route.vehicle_plate
                              ? `Placa ${route.vehicle_plate}`
                              : "Sin placa"}
                            {route.pickup_issues ? (
                              <span className="ml-2 inline-flex items-center gap-1 rounded-full bg-[var(--logistica-red)] px-2 py-0.5 text-[11px] font-semibold text-white">
                                <AlertTriangle className="size-3" />
                                {route.pickup_issues === 1
                                  ? "1 diferencia en el recojo"
                                  : `${route.pickup_issues} diferencias en el recojo`}
                              </span>
                            ) : null}
                          </p>
                          <p className="mt-0.5 text-xs tabular-nums text-[var(--logistica-muted)]">
                            Efectivo S/ {money(route.collections?.efectivo)}
                            {" · "}
                            Yape S/ {money(route.collections?.yape)}
                            {" · "}
                            Transferencia S/ {money(route.collections?.transferencia)}
                          </p>
                        </button>
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="shrink-0 text-xs tabular-nums text-[var(--logistica-muted)]">
                            {route.stops_done ?? 0}/{route.stops_count ?? 0}{" "}
                            paradas
                          </p>
                          {canManage ? (
                            <select
                              value={route.driver_user_id || ""}
                              disabled={saving || route.status === "cerrada"}
                              onChange={(e) =>
                                void handleAssignDriver(route, e.target.value)
                              }
                              className="h-8 rounded-md border border-[var(--logistica-line)] px-2 text-xs"
                            >
                              <option value="">Sin repartidor</option>
                              {drivers.map((d) => (
                                <option key={d.id} value={d.id}>
                                  {d.name}
                                </option>
                              ))}
                            </select>
                          ) : null}
                          {canManage ? (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => void handleEnrichGps(route)}
                              className="inline-flex items-center gap-1 rounded-md border border-[var(--logistica-line)] px-2 py-1 text-xs font-semibold disabled:opacity-50"
                            >
                              <MapPin className="size-3.5" />
                              GPS
                            </button>
                          ) : null}
                          {canManage && route.status === "planificada" ? (
                            <button
                              type="button"
                              disabled={saving || !route.driver_user_id}
                              onClick={() => void handleStart(route)}
                              className="inline-flex items-center gap-1 rounded-md border border-[var(--logistica-line)] px-2 py-1 text-xs font-semibold disabled:opacity-50"
                            >
                              <Play className="size-3.5" />
                              Iniciar
                            </button>
                          ) : null}
                          {canManage && route.status === "en_curso" ? (
                            <button
                              type="button"
                              disabled={saving}
                              onClick={() => void handleClose(route)}
                              className="inline-flex items-center gap-1 rounded-md border border-[var(--logistica-line)] px-2 py-1 text-xs font-semibold disabled:opacity-50"
                            >
                              <CheckCircle2 className="size-3.5" />
                              Cerrar ruta
                            </button>
                          ) : null}
                        </div>
                      </div>
                      {expandedId === route.id ? (
                        <div className="mt-3 space-y-2 rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-subtle)] p-3">
                          {expandedLoading ? (
                            <p className="text-xs text-[var(--logistica-muted)]">
                              Cargando paradas…
                            </p>
                          ) : expandedStops.length === 0 ? (
                            <p className="text-xs text-[var(--logistica-muted)]">
                              Sin paradas.
                            </p>
                          ) : (
                            <>
                              {expandedShift ? (
                                <ShiftCard route={route} shift={expandedShift} />
                              ) : null}
                              {expandedStops.map((stop) => (
                                <StopPodCard key={stop.id} stop={stop} />
                              ))}
                            </>
                          )}
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : null}

          {tab === "rebotes" ? (
            <section className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)]">
              <header className="flex items-center gap-2 border-b border-[var(--logistica-line)] px-4 py-3">
                <AlertTriangle className="size-4 text-[var(--logistica-accent)]" />
                <h2 className="font-heading text-sm font-semibold">
                  Rebotes · {bounces.length}
                </h2>
              </header>
              {bounces.length === 0 ? (
                <div className="p-4">
                  <FieldEmpty
                    title="Sin rebotes recientes"
                    description="Cuando el repartidor registre un rebote, aparecerá aquí con hora y motivo."
                  />
                </div>
              ) : (
                <ul className="divide-y divide-[var(--logistica-line)]">
                  {bounces.map((stop) => (
                    <li key={stop.id} className="px-4 py-3 text-sm">
                      <div className="flex flex-wrap items-start justify-between gap-2">
                        <div>
                          <p className="font-semibold text-[var(--logistica-ink)]">
                            {stop.client_name || "Cliente"}
                            <span className="ml-2 text-xs font-medium text-[var(--logistica-muted)]">
                              {stop.order_code || stop.order_id.slice(0, 8)}
                            </span>
                          </p>
                          <p className="mt-0.5 text-xs text-[var(--logistica-muted)]">
                            {stop.route_code || "Ruta"}
                            {stop.route_date
                              ? ` · ${formatDate(stop.route_date)}`
                              : ""}
                            {stop.driver_name
                              ? ` · ${stop.driver_name}`
                              : ""}
                            {stop.city ? ` · ${stop.city}` : ""}
                          </p>
                        </div>
                        <p className="text-xs tabular-nums text-[var(--logistica-muted)]">
                          {formatDateTime(stop.delivered_at)}
                        </p>
                      </div>
                      <p className="mt-2 text-sm text-[var(--logistica-ink)]">
                        Motivo:{" "}
                        <strong>
                          {stop.bounce_reason ||
                            stop.failed_reason ||
                            "Sin detalle"}
                        </strong>
                      </p>
                      {stop.pod_notes ? (
                        <p className="mt-1 text-xs text-[var(--logistica-muted)]">
                          Notas: {stop.pod_notes}
                        </p>
                      ) : null}
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : null}
        </>
      )}
    </div>
  );
}

function ProductSummary({
  title,
  rows,
}: {
  title: string;
  rows: ProductTotal[];
}) {
  return (
    <div className="min-w-0">
      <p className="font-semibold text-[var(--logistica-ink)]">{title}</p>
      {rows.length === 0 ? (
        <p className="text-[var(--logistica-muted)]">Ninguno</p>
      ) : (
        <ul className="mt-0.5 space-y-0.5">
          {rows.map((row) => (
            <li key={row.key} className="text-[var(--logistica-ink)]">
              <span className="tabular-nums font-semibold">{row.quantity}</span>{" "}
              × {row.name}
              {row.presentation ? (
                <span className="text-[var(--logistica-muted)]">
                  {" "}
                  · {row.presentation}
                </span>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function ShiftCard({
  route,
  shift,
}: {
  route: DeliveryRoute;
  shift: RouteShiftDetail;
}) {
  const hasPickup = shift.pickupLines.length > 0;
  return (
    <div className="space-y-3 rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] px-3 py-3 text-xs">
      <p className="text-sm font-semibold text-[var(--logistica-ink)]">
        Jornada del repartidor
      </p>

      <div className="grid gap-3 md:grid-cols-[1fr_auto]">
        <div className="min-w-0">
          <p className="font-semibold text-[var(--logistica-ink)]">
            Recojo en agencia
            <span className="ml-2 font-medium text-[var(--logistica-muted)]">
              {route.pickup_confirmed_at
                ? `confirmado ${formatDateTime(route.pickup_confirmed_at)}`
                : "pendiente"}
            </span>
          </p>
          {hasPickup ? (
            <table className="mt-1.5 w-full text-left">
              <thead className="text-[var(--logistica-muted)]">
                <tr>
                  <th className="py-1 pr-2 font-medium">Producto</th>
                  <th className="py-1 pr-2 text-right font-medium">Esperado</th>
                  <th className="py-1 pr-2 text-right font-medium">Recibido</th>
                  <th className="py-1 font-medium">Nota</th>
                </tr>
              </thead>
              <tbody>
                {shift.pickupLines.map((line) => {
                  const diff = line.received_qty - line.expected_qty;
                  return (
                    <tr
                      key={line.id}
                      className="border-t border-[var(--logistica-line)] align-top"
                    >
                      <td className="py-1 pr-2 text-[var(--logistica-ink)]">
                        {line.product_name}
                        {line.presentation_label ? (
                          <span className="text-[var(--logistica-muted)]">
                            {" "}
                            · {line.presentation_label}
                          </span>
                        ) : null}
                      </td>
                      <td className="py-1 pr-2 text-right tabular-nums">
                        {line.expected_qty}
                      </td>
                      <td
                        className={`py-1 pr-2 text-right tabular-nums ${
                          diff !== 0
                            ? "font-semibold text-[var(--logistica-red)]"
                            : ""
                        }`}
                      >
                        {line.received_qty}
                        {diff !== 0 ? (
                          <span className="block whitespace-nowrap">
                            {diff < 0
                              ? `faltan ${Math.abs(diff)}`
                              : `sobran ${diff}`}
                          </span>
                        ) : null}
                      </td>
                      <td className="py-1 text-[var(--logistica-ink)]">
                        {line.note || "—"}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          ) : (
            <p className="mt-1 text-[var(--logistica-muted)]">
              Sin líneas de recojo registradas.
            </p>
          )}
          {route.pickup_notes ? (
            <p className="mt-1.5 text-[var(--logistica-ink)]">
              Observación: {route.pickup_notes}
            </p>
          ) : null}
        </div>

        <div className="md:w-40">
          <p className="font-semibold text-[var(--logistica-ink)]">
            Transporte
            <span className="ml-2 font-medium text-[var(--logistica-muted)]">
              {route.vehicle_plate || "sin placa"}
            </span>
          </p>
          {shift.vehiclePhotoUrl ? (
            <a
              href={shift.vehiclePhotoUrl}
              target="_blank"
              rel="noreferrer"
              className="mt-1.5 block"
            >
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={shift.vehiclePhotoUrl}
                alt={`Vehículo ${route.vehicle_plate || ""}`.trim()}
                className="h-24 w-full rounded object-cover md:w-40"
              />
            </a>
          ) : (
            <p className="mt-1 text-[var(--logistica-muted)]">Sin foto.</p>
          )}
          {route.vehicle_reported_at ? (
            <p className="mt-1 text-[var(--logistica-muted)]">
              Registrado {formatDateTime(route.vehicle_reported_at)}
            </p>
          ) : null}
        </div>
      </div>

      <div className="grid gap-3 border-t border-[var(--logistica-line)] pt-3 sm:grid-cols-3">
        <ProductSummary title="Entregados" rows={shift.delivered} />
        <ProductSummary title="Parciales" rows={shift.partial} />
        <ProductSummary title="Rebotados" rows={shift.bounced} />
      </div>
    </div>
  );
}

function StopPodCard({ stop }: { stop: RouteStop }) {
  const statusLabel =
    STOP_STATUS_LABELS[stop.status as keyof typeof STOP_STATUS_LABELS] ||
    stop.status;
  const closed =
    stop.status === "entregado" ||
    stop.status === "parcial" ||
    stop.status === "fallido";

  return (
    <div className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] px-3 py-2 text-xs">
      <p className="font-semibold text-[var(--logistica-ink)]">
        #{stop.sequence} · {stop.client_name || "Cliente"}
        <span className="ml-2 font-medium text-[var(--logistica-muted)]">
          {statusLabel}
        </span>
      </p>
      <p className="mt-0.5 text-[var(--logistica-muted)]">
        {stop.order_code || stop.order_id.slice(0, 8)}
        {stop.city ? ` · ${stop.city}` : ""}
        {stop.evidence_count ? ` · ${stop.evidence_count} foto(s)` : ""}
      </p>
      {closed ? (
        <p className="mt-1 tabular-nums text-[var(--logistica-ink)]">
          Cierre: {formatDateTime(stop.delivered_at)}
          {stop.arrival_meters != null
            ? ` · a ${Math.round(Number(stop.arrival_meters))} m`
            : ""}
          {stop.stock_applied_at ? " · stock descontado" : null}
        </p>
      ) : null}
      {(stop.status === "entregado" || stop.status === "parcial") && !stop.stock_applied_at ? (
        <p className="mt-1 flex items-center gap-1 font-semibold text-[var(--logistica-red)]">
          <AlertTriangle className="size-3.5" />
          Stock sin descontar: revisa el inventario del almacén de este pedido.
        </p>
      ) : null}
      {stop.received_by_name ? (
        <p className="mt-1 text-[var(--logistica-ink)]">
          Recibió: {stop.received_by_name}
          {stop.received_by_doc ? ` · Doc ${stop.received_by_doc}` : ""}
          {stop.received_by_relation
            ? ` (${stop.received_by_relation})`
            : ""}
        </p>
      ) : null}
      {stop.collection_method ? (
        <p className="text-[var(--logistica-ink)]">
          Cobro:{" "}
          {COLLECTION_METHOD_LABELS[stop.collection_method] ||
            stop.collection_method}
          {stop.collection_amount != null
            ? ` · S/ ${stop.collection_amount}`
            : ""}
        </p>
      ) : null}
      {stop.bounce_reason || stop.failed_reason ? (
        <p className="text-[var(--logistica-ink)]">
          Rebote: {stop.bounce_reason || stop.failed_reason}
        </p>
      ) : null}
      {stop.pod_notes ? (
        <p className="mt-1 text-[var(--logistica-muted)]">
          Notas: {stop.pod_notes}
        </p>
      ) : null}
      {stop.evidences && stop.evidences.length > 0 ? (
        <div className="mt-2 flex gap-2 overflow-x-auto">
          {stop.evidences.map((ev) =>
            ev.signed_url ? (
              <a
                key={ev.id}
                href={ev.signed_url}
                target="_blank"
                rel="noreferrer"
                className="shrink-0"
              >
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={ev.signed_url}
                  alt="Evidencia POD"
                  className="size-16 rounded object-cover"
                />
              </a>
            ) : null
          )}
        </div>
      ) : null}
    </div>
  );
}

function Kpi({
  icon: Icon,
  label,
  value,
  hint,
}: {
  icon: typeof Package;
  label: string;
  value: number;
  hint: string;
}) {
  return (
    <div className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] px-4 py-3">
      <div className="flex items-center gap-2 text-[var(--logistica-muted)]">
        <Icon className="size-4" />
        <span className="text-xs font-semibold uppercase tracking-wide">
          {label}
        </span>
      </div>
      <p className="mt-1 font-heading text-2xl font-bold tabular-nums">
        {value}
      </p>
      <p className="text-xs text-[var(--logistica-muted)]">{hint}</p>
    </div>
  );
}

function TabButton({
  active,
  onClick,
  label,
}: {
  active: boolean;
  onClick: () => void;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      className={`inline-flex h-9 items-center rounded-full px-3 text-xs font-semibold ${
        active
          ? "bg-[var(--logistica-red)] text-white"
          : "border border-[var(--logistica-line)] text-[var(--logistica-ink)]"
      }`}
    >
      {label}
    </button>
  );
}
