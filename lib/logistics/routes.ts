import type { SupabaseClient } from "@supabase/supabase-js";
import type { StaffRole } from "@/lib/admin-permissions";
import { updateOrderStatus, type OrderStatus } from "@/lib/logistics/orders";
import { isLogisticsSchemaMissing } from "@/lib/logistics/warehouses";
import { mapsUrl, readBrowserPosition } from "@/lib/logistics/customers";
import { suggestStopSequence } from "@/lib/logistics/reports";

export { isLogisticsSchemaMissing, mapsUrl, readBrowserPosition, suggestStopSequence };

export type RouteStatus = "planificada" | "en_curso" | "cerrada" | "cancelada";
export type StopStatus = "pendiente" | "en_camino" | "entregado" | "parcial" | "fallido";

export const ROUTE_STATUS_LABELS: Record<RouteStatus, string> = {
  planificada: "Planificada",
  en_curso: "En curso",
  cerrada: "Cerrada",
  cancelada: "Cancelada",
};

export const STOP_STATUS_LABELS: Record<StopStatus, string> = {
  pendiente: "Pendiente",
  en_camino: "En camino",
  entregado: "Entregado",
  parcial: "Parcial",
  fallido: "Fallido",
};

export type DeliveryRoute = {
  id: string;
  code: string;
  route_date: string;
  driver_user_id?: string | null;
  warehouse_id?: string | null;
  status: RouteStatus;
  notes?: string | null;
  started_at?: string | null;
  closed_at?: string | null;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
  driver_name?: string | null;
  warehouse_name?: string | null;
  stops_count?: number;
  stops_done?: number;
};

export type RouteStop = {
  id: string;
  route_id: string;
  order_id: string;
  sequence: number;
  status: StopStatus;
  client_name?: string | null;
  address?: string | null;
  city?: string | null;
  phone?: string | null;
  checkin_lat?: number | null;
  checkin_lng?: number | null;
  pod_notes?: string | null;
  failed_reason?: string | null;
  delivered_at?: string | null;
  order_code?: string | null;
};

export type DriverOption = {
  id: string;
  name: string;
  email: string;
  role: string;
};

function generateRouteCode() {
  const d = new Date();
  const stamp = [
    d.getFullYear().toString().slice(-2),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("");
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `RT-${stamp}-${rand}`;
}

export async function fetchDrivers(supabase: SupabaseClient) {
  const { data, error } = await supabase
    .from("users")
    .select("id,name,email,role")
    .eq("is_active", true)
    .in("role", ["repartidor", "almacen", "supervisor", "admin"])
    .order("name");
  if (error) throw error;
  return (data || []) as DriverOption[];
}

export async function fetchOrdersReadyForRoute(supabase: SupabaseClient) {
  const { data, error } = await supabase
    .from("orders")
    .select("id,code,client_name,city,phone,status,warehouse_id,total_units,delivery_route_id")
    .eq("status", "listo_despacho")
    .is("delivery_route_id", null)
    .order("created_at", { ascending: true })
    .limit(80);
  if (error) throw error;
  return data || [];
}

export async function fetchDeliveryRoutes(
  supabase: SupabaseClient,
  options?: { role?: StaffRole | null; userId?: string | null }
) {
  let q = supabase
    .from("delivery_routes")
    .select("*")
    .order("route_date", { ascending: false })
    .order("created_at", { ascending: false })
    .limit(80);

  if (options?.role === "repartidor" && options.userId) {
    q = q.eq("driver_user_id", options.userId);
  }

  const { data, error } = await q;
  if (error) throw error;
  const routes = (data || []) as DeliveryRoute[];
  if (!routes.length) return routes;

  const driverIds = [...new Set(routes.map((r) => r.driver_user_id).filter(Boolean))] as string[];
  const warehouseIds = [...new Set(routes.map((r) => r.warehouse_id).filter(Boolean))] as string[];
  const routeIds = routes.map((r) => r.id);

  const [driversRes, warehousesRes, stopsRes] = await Promise.all([
    driverIds.length
      ? supabase.from("users").select("id,name").in("id", driverIds)
      : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    warehouseIds.length
      ? supabase.from("warehouses").select("id,name").in("id", warehouseIds)
      : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    supabase.from("route_stops").select("route_id,status").in("route_id", routeIds),
  ]);

  const driverMap = new Map((driversRes.data || []).map((d) => [d.id, d.name]));
  const whMap = new Map((warehousesRes.data || []).map((w) => [w.id, w.name]));
  const stopStats = new Map<string, { total: number; done: number }>();
  for (const stop of stopsRes.data || []) {
    const current = stopStats.get(stop.route_id) || { total: 0, done: 0 };
    current.total += 1;
    if (stop.status === "entregado" || stop.status === "parcial" || stop.status === "fallido") {
      current.done += 1;
    }
    stopStats.set(stop.route_id, current);
  }

  return routes.map((route) => ({
    ...route,
    driver_name: route.driver_user_id ? driverMap.get(route.driver_user_id) || null : null,
    warehouse_name: route.warehouse_id ? whMap.get(route.warehouse_id) || null : null,
    stops_count: stopStats.get(route.id)?.total || 0,
    stops_done: stopStats.get(route.id)?.done || 0,
  }));
}

export async function fetchRouteByCode(supabase: SupabaseClient, code: string) {
  const { data, error } = await supabase
    .from("delivery_routes")
    .select("*")
    .eq("code", code)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;

  const { data: stops, error: stopsError } = await supabase
    .from("route_stops")
    .select("*")
    .eq("route_id", data.id)
    .order("sequence", { ascending: true });
  if (stopsError) throw stopsError;

  const orderIds = [...new Set((stops || []).map((s) => s.order_id))];
  const { data: orders } = orderIds.length
    ? await supabase.from("orders").select("id,code").in("id", orderIds)
    : { data: [] as { id: string; code: string }[] };
  const orderMap = new Map((orders || []).map((o) => [o.id, o.code]));

  const { data: driver } = data.driver_user_id
    ? await supabase.from("users").select("name").eq("id", data.driver_user_id).maybeSingle()
    : { data: null };
  const { data: warehouse } = data.warehouse_id
    ? await supabase.from("warehouses").select("name").eq("id", data.warehouse_id).maybeSingle()
    : { data: null };

  return {
    ...(data as DeliveryRoute),
    driver_name: driver?.name || null,
    warehouse_name: warehouse?.name || null,
    stops: ((stops || []) as RouteStop[]).map((stop) => ({
      ...stop,
      order_code: orderMap.get(stop.order_id) || null,
    })),
  };
}

export async function createDeliveryRoute(
  supabase: SupabaseClient,
  input: {
    routeDate: string;
    driverUserId?: string | null;
    warehouseId?: string | null;
    notes?: string | null;
    createdBy?: string | null;
    orderIds: string[];
  }
) {
  if (!input.orderIds.length) throw new Error("Selecciona al menos un pedido");

  const code = generateRouteCode();
  const { data: route, error } = await supabase
    .from("delivery_routes")
    .insert({
      code,
      route_date: input.routeDate,
      driver_user_id: input.driverUserId || null,
      warehouse_id: input.warehouseId || null,
      status: "planificada",
      notes: input.notes || null,
      created_by: input.createdBy || null,
      updated_at: new Date().toISOString(),
    })
    .select("*")
    .single();
  if (error) throw error;

  const { data: orders, error: ordersError } = await supabase
    .from("orders")
    .select("id,code,client_name,city,phone,status,delivery_route_id")
    .in("id", input.orderIds);
  if (ordersError) throw ordersError;

  const stopRows = (orders || []).map((order, index) => {
    if (order.delivery_route_id) {
      throw new Error(`El pedido ${order.code} ya está en otra ruta`);
    }
    if (order.status !== "listo_despacho") {
      throw new Error(`El pedido ${order.code} no está listo para despacho`);
    }
    return {
      route_id: route.id,
      order_id: order.id,
      sequence: index + 1,
      status: "pendiente",
      client_name: order.client_name || null,
      city: order.city || null,
      phone: order.phone || null,
      updated_at: new Date().toISOString(),
    };
  });

  const { error: stopsError } = await supabase.from("route_stops").insert(stopRows);
  if (stopsError) throw stopsError;

  for (const order of orders || []) {
    await supabase
      .from("orders")
      .update({
        delivery_route_id: route.id,
        updated_at: new Date().toISOString(),
      })
      .eq("id", order.id);
  }

  return route as DeliveryRoute;
}

export async function startRoute(
  supabase: SupabaseClient,
  input: { routeId: string; actorId?: string | null }
) {
  const { data: route, error } = await supabase
    .from("delivery_routes")
    .select("*")
    .eq("id", input.routeId)
    .maybeSingle();
  if (error) throw error;
  if (!route) throw new Error("Ruta no encontrada");
  if (route.status !== "planificada") throw new Error("Solo se puede iniciar una ruta planificada");

  const { data: stops, error: stopsError } = await supabase
    .from("route_stops")
    .select("order_id")
    .eq("route_id", route.id);
  if (stopsError) throw stopsError;

  await supabase
    .from("delivery_routes")
    .update({
      status: "en_curso",
      started_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", route.id);

  for (const stop of stops || []) {
    await updateOrderStatus(supabase, {
      orderId: stop.order_id,
      fromStatus: "listo_despacho",
      toStatus: "en_ruta",
      changedBy: input.actorId || null,
      note: `Ruta ${route.code} iniciada`,
    });
    await supabase
      .from("route_stops")
      .update({ status: "en_camino", updated_at: new Date().toISOString() })
      .eq("route_id", route.id)
      .eq("order_id", stop.order_id)
      .eq("status", "pendiente");
  }

  return route as DeliveryRoute;
}

export async function updateStopDelivery(
  supabase: SupabaseClient,
  input: {
    stopId: string;
    status: Extract<StopStatus, "entregado" | "parcial" | "fallido">;
    podNotes?: string | null;
    failedReason?: string | null;
    checkinLat?: number | null;
    checkinLng?: number | null;
    actorId?: string | null;
  }
) {
  const { data: stopRow, error } = await supabase
    .from("route_stops")
    .select("*")
    .eq("id", input.stopId)
    .maybeSingle();
  if (error) throw error;
  if (!stopRow) throw new Error("Parada no encontrada");

  const { error: updateError } = await supabase
    .from("route_stops")
    .update({
      status: input.status,
      pod_notes: input.podNotes || null,
      failed_reason: input.failedReason || null,
      checkin_lat: input.checkinLat ?? null,
      checkin_lng: input.checkinLng ?? null,
      delivered_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.stopId);
  if (updateError) throw updateError;

  const orderStatus: OrderStatus =
    input.status === "entregado" ? "entregado" : input.status === "parcial" ? "parcial" : "fallido";

  const { data: order } = await supabase
    .from("orders")
    .select("status")
    .eq("id", stopRow.order_id)
    .maybeSingle();

  if (order?.status && order.status !== orderStatus) {
    await updateOrderStatus(supabase, {
      orderId: stopRow.order_id,
      fromStatus: order.status as OrderStatus,
      toStatus: orderStatus,
      changedBy: input.actorId || null,
      note: input.podNotes || input.failedReason || `Parada ${input.status}`,
    });
  }
}

export async function applySuggestedStopSequence(
  supabase: SupabaseClient,
  routeId: string
) {
  const { data: stops, error } = await supabase
    .from("route_stops")
    .select("id,order_id,sequence,checkin_lat,checkin_lng,status")
    .eq("route_id", routeId)
    .order("sequence", { ascending: true });
  if (error) throw error;
  if (!stops?.length) throw new Error("La ruta no tiene paradas");

  const orderIds = stops.map((s) => s.order_id);
  const { data: orders } = await supabase
    .from("orders")
    .select("id,customer_id")
    .in("id", orderIds);
  const customerIds = [...new Set((orders || []).map((o) => o.customer_id).filter(Boolean))] as string[];

  const { data: locations } = customerIds.length
    ? await supabase
        .from("customer_locations")
        .select("customer_id,lat,lng,is_primary")
        .in("customer_id", customerIds)
    : { data: [] as Array<{ customer_id: string; lat: number | null; lng: number | null; is_primary: boolean }> };

  const locByCustomer = new Map<string, { lat: number; lng: number }>();
  for (const loc of locations || []) {
    if (loc.lat == null || loc.lng == null) continue;
    const existing = locByCustomer.get(loc.customer_id);
    if (!existing || loc.is_primary) {
      locByCustomer.set(loc.customer_id, { lat: Number(loc.lat), lng: Number(loc.lng) });
    }
  }

  const orderCustomer = new Map((orders || []).map((o) => [o.id, o.customer_id]));
  const enriched = stops.map((stop) => {
    const customerId = orderCustomer.get(stop.order_id);
    const fromCustomer = customerId ? locByCustomer.get(customerId) : null;
    return {
      id: stop.id,
      lat: stop.checkin_lat ?? fromCustomer?.lat ?? null,
      lng: stop.checkin_lng ?? fromCustomer?.lng ?? null,
    };
  });

  const withGeo = enriched.filter((s) => s.lat != null && s.lng != null).length;
  if (withGeo < 2) {
    throw new Error("Se necesitan al menos 2 paradas con coordenadas (ubicaciones de cliente o GPS)");
  }

  const suggested = suggestStopSequence(enriched);
  for (let i = 0; i < suggested.length; i += 1) {
    const { error: updError } = await supabase
      .from("route_stops")
      .update({ sequence: i + 1, updated_at: new Date().toISOString() })
      .eq("id", suggested[i].id);
    if (updError) throw updError;
  }

  return suggested.length;
}

export async function closeRoute(
  supabase: SupabaseClient,
  input: { routeId: string; actorId?: string | null }
) {
  const { data: stops, error } = await supabase
    .from("route_stops")
    .select("status")
    .eq("route_id", input.routeId);
  if (error) throw error;

  const pending = (stops || []).some((s) => s.status === "pendiente" || s.status === "en_camino");
  if (pending) {
    throw new Error("Aún hay paradas pendientes o en camino");
  }

  const { error: updateError } = await supabase
    .from("delivery_routes")
    .update({
      status: "cerrada",
      closed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.routeId);
  if (updateError) throw updateError;
}
