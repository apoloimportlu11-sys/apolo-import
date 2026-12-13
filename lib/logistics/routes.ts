import type { SupabaseClient } from "@supabase/supabase-js";
import type { StaffRole } from "@/lib/admin-permissions";
import {
  updateOrderStatus,
  type OrderStatus,
} from "@/lib/logistics/orders";
import { isLogisticsSchemaMissing } from "@/lib/logistics/warehouses";
import { mapsUrl, readBrowserPosition } from "@/lib/logistics/customers";
import { suggestStopSequence } from "@/lib/logistics/reports";
import { applyDeliveryStockForStop } from "@/lib/logistics/delivery-stock";
import { getSupabaseAdmin } from "@/lib/supabase-admin";

export { isLogisticsSchemaMissing, mapsUrl, readBrowserPosition, suggestStopSequence };

export type DispatchBoardOrderLine = {
  product_name: string;
  quantity: number;
  presentation_label: string | null;
  brand: string | null;
};

export type DispatchBoardOrder = {
  id: string;
  code: string;
  client_name: string | null;
  city: string | null;
  phone: string | null;
  status: OrderStatus;
  total_units: number | null;
  seller_user_id: string | null;
  seller_name: string | null;
  notes: string | null;
  created_at: string;
  lines: DispatchBoardOrderLine[];
  is_field: boolean;
};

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
  pickup_confirmed_at?: string | null;
  pickup_notes?: string | null;
  vehicle_plate?: string | null;
  vehicle_photo_path?: string | null;
  vehicle_reported_at?: string | null;
  /** Líneas del recojo donde lo recibido no coincide con lo esperado. */
  pickup_issues?: number;
  collections?: {
    efectivo: number;
    yape: number;
    transferencia: number;
  };
};

export type PickupLine = {
  id: string;
  route_id: string;
  product_name: string;
  presentation_label?: string | null;
  expected_qty: number;
  received_qty: number;
  note?: string | null;
};

export type ProductTotal = {
  key: string;
  name: string;
  presentation: string | null;
  quantity: number;
};

export type RouteShiftDetail = {
  pickupLines: PickupLine[];
  vehiclePhotoUrl: string | null;
  delivered: ProductTotal[];
  partial: ProductTotal[];
  bounced: ProductTotal[];
};

/**
 * Motivo por el que el repartidor aún no puede cerrar paradas, o null si puede.
 * Si faltan las columnas del SQL 025 (`pickup_confirmed_at` undefined) solo exige ruta en curso.
 */
export function routeShiftBlockReason(
  route: Pick<
    DeliveryRoute,
    "status" | "pickup_confirmed_at" | "vehicle_reported_at"
  >
): string | null {
  if (route.status !== "en_curso") {
    return "La ruta todavía no está en curso.";
  }
  const shiftEnabled =
    route.pickup_confirmed_at !== undefined ||
    route.vehicle_reported_at !== undefined;
  if (shiftEnabled && !route.pickup_confirmed_at) {
    return "El repartidor aún no confirmó el recojo en agencia.";
  }
  if (shiftEnabled && !route.vehicle_reported_at) {
    return "El repartidor aún no registró la placa y la foto del transporte.";
  }
  return null;
}

export type CollectionMethod = "efectivo" | "transferencia" | "yape" | "iap" | "ninguno";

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
  received_by_name?: string | null;
  received_by_doc?: string | null;
  received_by_relation?: string | null;
  collection_method?: CollectionMethod | null;
  collection_amount?: number | null;
  bounce_reason?: string | null;
  evidence_count?: number;
  stock_applied_at?: string | null;
  arrival_meters?: number | null;
  dest_lat?: number | null;
  dest_lng?: number | null;
  evidences?: RouteStopEvidence[];
};

export type RouteStopEvidence = {
  id: string;
  stop_id: string;
  storage_path: string;
  content_type: string;
  created_at: string;
  signed_url?: string | null;
};

export const COLLECTION_METHOD_LABELS: Record<CollectionMethod, string> = {
  efectivo: "Efectivo",
  transferencia: "Transferencia",
  yape: "Yape",
  iap: "IAP",
  ninguno: "Sin cobro",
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

function isFieldOrderNotes(notes: string | null | undefined) {
  const raw = (notes || "").toLowerCase();
  return (
    raw.includes("[movil_campo]") ||
    raw.includes("origen:movil_campo") ||
    raw.includes("registrado en la app")
  );
}

/**
 * Cola operativa de despacho: pedidos de campo/confirmados aún sin ruta.
 * Incluye confirmado / en_preparacion / listo_despacho.
 */
export async function fetchDispatchBoardOrders(
  supabase: SupabaseClient,
  options?: { limit?: number }
): Promise<DispatchBoardOrder[]> {
  const limit = options?.limit ?? 120;
  const { data, error } = await supabase
    .from("orders")
    .select(
      "id,code,client_name,city,phone,status,total_units,seller_user_id,notes,created_at,delivery_route_id"
    )
    .in("status", ["confirmado", "en_preparacion", "listo_despacho"])
    .is("delivery_route_id", null)
    .order("created_at", { ascending: true })
    .limit(limit);
  if (error) throw error;
  const rows = data || [];
  if (!rows.length) return [];

  const orderIds = rows.map((r) => String(r.id));
  const sellerIds = [
    ...new Set(
      rows
        .map((r) => (r.seller_user_id ? String(r.seller_user_id) : null))
        .filter(Boolean) as string[]
    ),
  ];

  const [linesRes, sellersRes] = await Promise.all([
    supabase
      .from("order_lines")
      .select("order_id,product_name,quantity,presentation_label,brand,sort_order")
      .in("order_id", orderIds)
      .order("sort_order", { ascending: true }),
    sellerIds.length
      ? supabase.from("users").select("id,name").in("id", sellerIds)
      : Promise.resolve({ data: [] as { id: string; name: string }[] }),
  ]);

  const sellerMap = new Map(
    (sellersRes.data || []).map((s) => [String(s.id), String(s.name)])
  );
  const linesByOrder = new Map<string, DispatchBoardOrderLine[]>();
  for (const line of linesRes.data || []) {
    const oid = String(line.order_id);
    const list = linesByOrder.get(oid) || [];
    list.push({
      product_name: String(line.product_name || "Producto"),
      quantity: Number(line.quantity || 0),
      presentation_label: line.presentation_label
        ? String(line.presentation_label)
        : null,
      brand: line.brand ? String(line.brand) : null,
    });
    linesByOrder.set(oid, list);
  }

  return rows.map((row) => ({
    id: String(row.id),
    code: String(row.code),
    client_name: (row.client_name as string | null) || null,
    city: (row.city as string | null) || null,
    phone: (row.phone as string | null) || null,
    status: row.status as OrderStatus,
    total_units: row.total_units == null ? null : Number(row.total_units),
    seller_user_id: row.seller_user_id ? String(row.seller_user_id) : null,
    seller_name: row.seller_user_id
      ? sellerMap.get(String(row.seller_user_id)) || null
      : null,
    notes: (row.notes as string | null) || null,
    created_at: String(row.created_at),
    lines: linesByOrder.get(String(row.id)) || [],
    is_field: isFieldOrderNotes(row.notes as string | null),
  }));
}

/** Pasa confirmado/en_preparacion → listo_despacho para poder armar ruta desde el hub. */
export async function markOrdersReadyForDispatch(
  supabase: SupabaseClient,
  input: { orderIds: string[]; actorId?: string | null }
) {
  if (!input.orderIds.length) return { updated: 0 };

  const { data: orders, error } = await supabase
    .from("orders")
    .select("id,code,status")
    .in("id", input.orderIds);
  if (error) throw error;

  let updated = 0;
  for (const order of orders || []) {
    const status = String(order.status) as OrderStatus;
    if (status === "listo_despacho") continue;
    if (status !== "confirmado" && status !== "en_preparacion") {
      throw new Error(
        `El pedido ${order.code} está en ${status} y no se puede alistar desde reparto.`
      );
    }
    await updateOrderStatus(supabase, {
      orderId: String(order.id),
      fromStatus: status,
      toStatus: "listo_despacho",
      changedBy: input.actorId || null,
      note: "[despacho_hub] Listo para ruta sin picking (hub logística/reparto)",
    });
    updated += 1;
  }
  return { updated };
}

export async function assignRouteDriver(
  supabase: SupabaseClient,
  input: { routeId: string; driverUserId: string | null }
) {
  const { error } = await supabase
    .from("delivery_routes")
    .update({
      driver_user_id: input.driverUserId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.routeId);
  if (error) throw error;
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

  const [driversRes, warehousesRes, stopsFirst, pickupRes] = await Promise.all([
    driverIds.length
      ? supabase.from("users").select("id,name").in("id", driverIds)
      : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    warehouseIds.length
      ? supabase.from("warehouses").select("id,name").in("id", warehouseIds)
      : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    supabase
      .from("route_stops")
      .select("route_id,status,collection_method,collection_amount")
      .in("route_id", routeIds),
    // Sin SQL 025 la tabla no existe: se ignora el error y no hay alertas.
    supabase
      .from("delivery_pickup_lines")
      .select("route_id,expected_qty,received_qty")
      .in("route_id", routeIds),
  ]);

  const pickupIssues = new Map<string, number>();
  for (const line of pickupRes.error ? [] : pickupRes.data || []) {
    if (Number(line.expected_qty) === Number(line.received_qty)) continue;
    pickupIssues.set(line.route_id, (pickupIssues.get(line.route_id) || 0) + 1);
  }

  let stopRows = stopsFirst.data || [];
  if (
    stopsFirst.error &&
    /collection_method|collection_amount|schema cache|does not exist/i.test(
      stopsFirst.error.message || ""
    )
  ) {
    const fallback = await supabase
      .from("route_stops")
      .select("route_id,status")
      .in("route_id", routeIds);
    if (fallback.error) throw fallback.error;
    stopRows = (fallback.data || []) as typeof stopRows;
  } else if (stopsFirst.error) {
    throw stopsFirst.error;
  }

  const driverMap = new Map((driversRes.data || []).map((d) => [d.id, d.name]));
  const whMap = new Map((warehousesRes.data || []).map((w) => [w.id, w.name]));
  const stopStats = new Map<string, { total: number; done: number }>();
  const collections = new Map<
    string,
    { efectivo: number; yape: number; transferencia: number }
  >();
  for (const stop of stopRows) {
    const current = stopStats.get(stop.route_id) || { total: 0, done: 0 };
    current.total += 1;
    if (stop.status === "entregado" || stop.status === "parcial" || stop.status === "fallido") {
      current.done += 1;
    }
    stopStats.set(stop.route_id, current);

    const method = (stop as { collection_method?: string | null }).collection_method;
    const amount = Number((stop as { collection_amount?: number | null }).collection_amount || 0);
    if (method === "efectivo" || method === "yape" || method === "transferencia") {
      const bag = collections.get(stop.route_id) || {
        efectivo: 0,
        yape: 0,
        transferencia: 0,
      };
      bag[method] += amount;
      collections.set(stop.route_id, bag);
    }
  }

  return routes.map((route) => ({
    ...route,
    driver_name: route.driver_user_id ? driverMap.get(route.driver_user_id) || null : null,
    warehouse_name: route.warehouse_id ? whMap.get(route.warehouse_id) || null : null,
    stops_count: stopStats.get(route.id)?.total || 0,
    stops_done: stopStats.get(route.id)?.done || 0,
    pickup_issues: pickupIssues.get(route.id) || 0,
    collections: collections.get(route.id) || {
      efectivo: 0,
      yape: 0,
      transferencia: 0,
    },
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
    /** Si true, confirma/en_preparacion → listo_despacho antes de armar la ruta. */
    promoteToReady?: boolean;
  }
) {
  if (!input.orderIds.length) throw new Error("Selecciona al menos un pedido");

  if (input.promoteToReady !== false) {
    await markOrdersReadyForDispatch(supabase, {
      orderIds: input.orderIds,
      actorId: input.createdBy || null,
    });
  }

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
    .select(
      "id,code,client_name,city,phone,status,delivery_route_id,customer_id"
    )
    .in("id", input.orderIds);
  if (ordersError) throw ordersError;

  const customerIds = [
    ...new Set(
      (orders || [])
        .map((o) => (o.customer_id ? String(o.customer_id) : null))
        .filter(Boolean) as string[]
    ),
  ];

  const [{ data: customers }, { data: locations }] = await Promise.all([
    customerIds.length
      ? supabase
          .from("customers")
          .select("id,name,address,zone,city")
          .in("id", customerIds)
      : Promise.resolve({
          data: [] as Array<{
            id: string;
            name: string | null;
            address: string | null;
            zone: string | null;
            city: string | null;
          }>,
        }),
    customerIds.length
      ? supabase
          .from("customer_locations")
          .select("customer_id,lat,lng,address,is_primary")
          .in("customer_id", customerIds)
      : Promise.resolve({
          data: [] as Array<{
            customer_id: string;
            lat: number | null;
            lng: number | null;
            address: string | null;
            is_primary: boolean;
          }>,
        }),
  ]);

  const customerMap = new Map(
    (customers || []).map((c) => [String(c.id), c])
  );
  const locByCustomer = new Map<string, { lat: number; lng: number; address: string | null }>();
  for (const loc of locations || []) {
    if (loc.lat == null || loc.lng == null) continue;
    const cid = String(loc.customer_id);
    const existing = locByCustomer.get(cid);
    if (!existing || loc.is_primary) {
      locByCustomer.set(cid, {
        lat: Number(loc.lat),
        lng: Number(loc.lng),
        address: loc.address ? String(loc.address) : null,
      });
    }
  }

  const stopRows = (orders || []).map((order, index) => {
    if (order.delivery_route_id) {
      throw new Error(`El pedido ${order.code} ya está en otra ruta`);
    }
    if (order.status !== "listo_despacho") {
      throw new Error(
        `El pedido ${order.code} no está listo para despacho (${order.status})`
      );
    }
    const customerId = order.customer_id ? String(order.customer_id) : null;
    const customer = customerId ? customerMap.get(customerId) : null;
    const loc = customerId ? locByCustomer.get(customerId) : null;
    const address =
      loc?.address ||
      (customer?.address as string | null) ||
      null;
    const city =
      (order.city as string | null) ||
      (customer?.city as string | null) ||
      (customer?.zone as string | null) ||
      null;
    const base: Record<string, unknown> = {
      route_id: route.id,
      order_id: order.id,
      sequence: index + 1,
      status: "pendiente",
      client_name: order.client_name || customer?.name || null,
      address,
      city,
      phone: order.phone || null,
      updated_at: new Date().toISOString(),
    };
    if (loc) {
      base.dest_lat = loc.lat;
      base.dest_lng = loc.lng;
      // Compatibilidad si aún no aplicaron SQL 023: también llena checkin_*
      base.checkin_lat = loc.lat;
      base.checkin_lng = loc.lng;
    }
    return base;
  });

  let { error: stopsError } = await supabase.from("route_stops").insert(stopRows);
  if (
    stopsError &&
    /dest_lat|dest_lng|schema cache|does not exist/i.test(stopsError.message || "")
  ) {
    const legacyRows = stopRows.map((row) => {
      const next = { ...row };
      delete next.dest_lat;
      delete next.dest_lng;
      return next;
    });
    const retry = await supabase.from("route_stops").insert(legacyRows);
    stopsError = retry.error;
  }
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

  // Completa GPS faltante (geocode ciudad/dirección) para mapa del repartidor
  await enrichRouteStopDestinations(supabase, String(route.id));

  return route as DeliveryRoute;
}

async function nominatimFromBrowser(input: {
  address?: string | null;
  zone?: string | null;
  city?: string | null;
  name?: string | null;
  customerId?: string | null;
}) {
  try {
    const response = await fetch("/api/logistica/geocode", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(input),
    });
    if (!response.ok) return null;
    const payload = (await response.json()) as {
      lat?: number;
      lng?: number;
    };
    if (payload.lat == null || payload.lng == null) return null;
    return { lat: Number(payload.lat), lng: Number(payload.lng) };
  } catch {
    return null;
  }
}

/** Rellena dest_lat/dest_lng (o checkin_*) en paradas sin GPS. */
export async function enrichRouteStopDestinations(
  supabase: SupabaseClient,
  routeId: string
) {
  const { data: stops, error } = await supabase
    .from("route_stops")
    .select(
      "id,order_id,client_name,address,city,dest_lat,dest_lng,checkin_lat,checkin_lng"
    )
    .eq("route_id", routeId);
  if (error) {
    // sin columnas dest: leer solo checkin
    if (/dest_lat|schema cache|does not exist/i.test(error.message)) {
      const legacy = await supabase
        .from("route_stops")
        .select("id,order_id,client_name,address,city,checkin_lat,checkin_lng")
        .eq("route_id", routeId);
      if (legacy.error) return { updated: 0 };
      return enrichStopsList(supabase, legacy.data || [], true);
    }
    return { updated: 0 };
  }
  return enrichStopsList(supabase, stops || [], false);
}

async function enrichStopsList(
  supabase: SupabaseClient,
  stops: Array<Record<string, unknown>>,
  legacyOnly: boolean
) {
  const missing = stops.filter((stop) => {
    const destLat = stop.dest_lat ?? stop.checkin_lat;
    const destLng = stop.dest_lng ?? stop.checkin_lng;
    return destLat == null || destLng == null;
  });
  if (!missing.length) return { updated: 0 };

  const orderIds = [
    ...new Set(missing.map((s) => String(s.order_id))),
  ];
  const { data: orders } = await supabase
    .from("orders")
    .select("id,customer_id,client_name,city")
    .in("id", orderIds);
  const orderMap = new Map(
    (orders || []).map((o) => [String(o.id), o])
  );
  const customerIds = [
    ...new Set(
      (orders || [])
        .map((o) => (o.customer_id ? String(o.customer_id) : null))
        .filter(Boolean) as string[]
    ),
  ];
  const { data: customers } = customerIds.length
    ? await supabase
        .from("customers")
        .select("id,name,address,zone,city")
        .in("id", customerIds)
    : { data: [] as Array<{ id: string; name: string | null; address: string | null; zone: string | null; city: string | null }> };
  const customerMap = new Map(
    (customers || []).map((c) => [String(c.id), c])
  );

  let updated = 0;
  for (const stop of missing) {
    const order = orderMap.get(String(stop.order_id));
    const customer = order?.customer_id
      ? customerMap.get(String(order.customer_id))
      : null;
    const geo = await nominatimFromBrowser({
      address:
        (stop.address as string | null) ||
        (customer?.address as string | null) ||
        null,
      zone: (customer?.zone as string | null) || null,
      city:
        (stop.city as string | null) ||
        (order?.city as string | null) ||
        (customer?.city as string | null) ||
        null,
      name:
        (stop.client_name as string | null) ||
        (customer?.name as string | null) ||
        null,
      customerId: order?.customer_id ? String(order.customer_id) : null,
    });
    if (!geo) continue;

    const payload: Record<string, unknown> = {
      checkin_lat: geo.lat,
      checkin_lng: geo.lng,
      updated_at: new Date().toISOString(),
    };
    if (!legacyOnly) {
      payload.dest_lat = geo.lat;
      payload.dest_lng = geo.lng;
    }
    if (!stop.address && customer?.address) {
      payload.address = customer.address;
    }

    let { error: updError } = await supabase
      .from("route_stops")
      .update(payload)
      .eq("id", String(stop.id));
    if (
      updError &&
      /dest_lat|dest_lng|schema cache|does not exist/i.test(updError.message || "")
    ) {
      const retry = await supabase
        .from("route_stops")
        .update({
          checkin_lat: geo.lat,
          checkin_lng: geo.lng,
          updated_at: new Date().toISOString(),
        })
        .eq("id", String(stop.id));
      updError = retry.error;
    }
    if (!updError) updated += 1;
  }
  return { updated };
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
    receivedByName?: string | null;
    receivedByDoc?: string | null;
    receivedByRelation?: string | null;
    collectionMethod?: CollectionMethod | null;
    collectionAmount?: number | null;
    bounceReason?: string | null;
    /** Repartidor: exige ruta en curso con recojo y transporte hechos. */
    enforceShift?: boolean;
  }
) {
  const { data: stopRow, error } = await supabase
    .from("route_stops")
    .select("*")
    .eq("id", input.stopId)
    .maybeSingle();
  if (error) throw error;
  if (!stopRow) throw new Error("Parada no encontrada");

  if (input.enforceShift) {
    let routeRes = await supabase
      .from("delivery_routes")
      .select("status,pickup_confirmed_at,vehicle_reported_at")
      .eq("id", stopRow.route_id)
      .maybeSingle();
    if (
      routeRes.error &&
      /pickup_confirmed_at|vehicle_reported_at|schema cache|does not exist/i.test(
        routeRes.error.message || ""
      )
    ) {
      routeRes = (await supabase
        .from("delivery_routes")
        .select("status")
        .eq("id", stopRow.route_id)
        .maybeSingle()) as typeof routeRes;
    }
    if (routeRes.error) throw routeRes.error;
    if (!routeRes.data) throw new Error("Ruta no encontrada");
    const blocked = routeShiftBlockReason(routeRes.data as DeliveryRoute);
    if (blocked) throw new Error(blocked);
  }

  const payload: Record<string, unknown> = {
    status: input.status,
    pod_notes: input.podNotes || null,
    failed_reason: input.failedReason || input.bounceReason || null,
    checkin_lat: input.checkinLat ?? null,
    checkin_lng: input.checkinLng ?? null,
    delivered_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    received_by_name: input.receivedByName || null,
    received_by_doc: input.receivedByDoc || null,
    received_by_relation: input.receivedByRelation || null,
    collection_method: input.collectionMethod || null,
    collection_amount:
      input.collectionAmount == null || Number.isNaN(input.collectionAmount)
        ? null
        : input.collectionAmount,
    bounce_reason: input.bounceReason || input.failedReason || null,
  };

  let { error: updateError } = await supabase
    .from("route_stops")
    .update(payload)
    .eq("id", input.stopId);

  if (
    updateError &&
    /received_by|collection_method|bounce_reason|schema cache|does not exist/i.test(
      updateError.message || ""
    )
  ) {
    const fallback = await supabase
      .from("route_stops")
      .update({
        status: input.status,
        pod_notes: input.podNotes || null,
        failed_reason: input.failedReason || input.bounceReason || null,
        checkin_lat: input.checkinLat ?? null,
        checkin_lng: input.checkinLng ?? null,
        delivered_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .eq("id", input.stopId);
    updateError = fallback.error;
  }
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

  if (input.status === "entregado" || input.status === "parcial") {
    try {
      const stockClient = (() => {
        try {
          return getSupabaseAdmin();
        } catch {
          return supabase;
        }
      })();
      await applyDeliveryStockForStop(stockClient, {
        stopId: input.stopId,
        actorId: input.actorId || null,
      });
    } catch (stockError) {
      console.error("[delivery-stock]", stockError);
      throw new Error(
        stockError instanceof Error
          ? `Entrega guardada, pero falló el descuento de stock: ${stockError.message}`
          : "Entrega guardada, pero falló el descuento de stock"
      );
    }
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

export async function fetchRouteStopsDetail(
  supabase: SupabaseClient,
  routeId: string
) {
  const { data: stops, error } = await supabase
    .from("route_stops")
    .select("*")
    .eq("route_id", routeId)
    .order("sequence", { ascending: true });
  if (error) throw error;

  const rows = (stops || []) as RouteStop[];
  const orderIds = [...new Set(rows.map((s) => s.order_id))];
  const stopIds = rows.map((s) => s.id);

  const [{ data: orders }, { data: evidences }] = await Promise.all([
    orderIds.length
      ? supabase.from("orders").select("id,code").in("id", orderIds)
      : Promise.resolve({ data: [] as { id: string; code: string }[] }),
    stopIds.length
      ? supabase
          .from("route_stop_evidences")
          .select("id,stop_id,storage_path,content_type,created_at")
          .in("stop_id", stopIds)
      : Promise.resolve({ data: [] as RouteStopEvidence[] }),
  ]);

  const orderMap = new Map((orders || []).map((o) => [o.id, o.code]));
  const evidencesByStop = new Map<string, RouteStopEvidence[]>();
  for (const ev of evidences || []) {
    const row = ev as RouteStopEvidence;
    const sid = String(row.stop_id);
    const list = evidencesByStop.get(sid) || [];
    list.push(row);
    evidencesByStop.set(sid, list);
  }

  const withUrls: RouteStop[] = [];
  for (const stop of rows) {
    const stopEvs = evidencesByStop.get(stop.id) || [];
    const signed: RouteStopEvidence[] = [];
    for (const ev of stopEvs.slice(0, 6)) {
      const signedUrl = await supabase.storage
        .from("delivery-evidences")
        .createSignedUrl(ev.storage_path, 60 * 20);
      signed.push({
        ...ev,
        signed_url: signedUrl.data?.signedUrl || null,
      });
    }
    withUrls.push({
      ...stop,
      order_code: orderMap.get(stop.order_id) || null,
      evidence_count: stopEvs.length,
      evidences: signed,
    });
  }
  return withUrls;
}

function sumProducts(
  stops: RouteStop[],
  statuses: StopStatus[],
  linesByOrder: Map<
    string,
    { product_name: string; presentation_label: string | null; quantity: number }[]
  >
): ProductTotal[] {
  const totals = new Map<string, ProductTotal>();
  for (const stop of stops) {
    if (!statuses.includes(stop.status)) continue;
    for (const line of linesByOrder.get(stop.order_id) || []) {
      const key = `${line.product_name.trim().toLowerCase()}|${(line.presentation_label || "").trim().toLowerCase()}`;
      const current = totals.get(key) || {
        key,
        name: line.product_name,
        presentation: line.presentation_label,
        quantity: 0,
      };
      current.quantity += line.quantity;
      totals.set(key, current);
    }
  }
  return [...totals.values()].sort((a, b) => a.name.localeCompare(b.name, "es"));
}

/**
 * Detalle de la jornada de una ruta: recojo verificado, foto del vehículo
 * y productos entregados / parciales / rebotados. Tolera que falte el SQL 025.
 */
export async function fetchRouteShiftDetail(
  supabase: SupabaseClient,
  route: Pick<DeliveryRoute, "id" | "vehicle_photo_path">,
  stops: RouteStop[]
): Promise<RouteShiftDetail> {
  const orderIds = [...new Set(stops.map((s) => s.order_id))];

  const [pickupRes, linesRes, photoRes] = await Promise.all([
    supabase
      .from("delivery_pickup_lines")
      .select("id,route_id,product_name,presentation_label,expected_qty,received_qty,note")
      .eq("route_id", route.id)
      .order("product_name", { ascending: true }),
    orderIds.length
      ? supabase
          .from("order_lines")
          .select("order_id,product_name,presentation_label,quantity")
          .in("order_id", orderIds)
      : Promise.resolve({
          data: [] as {
            order_id: string;
            product_name: string | null;
            presentation_label: string | null;
            quantity: number | null;
          }[],
          error: null,
        }),
    route.vehicle_photo_path
      ? supabase.storage
          .from("delivery-evidences")
          .createSignedUrl(route.vehicle_photo_path, 60 * 20)
      : Promise.resolve({ data: null, error: null }),
  ]);

  if (linesRes.error) throw linesRes.error;

  const linesByOrder = new Map<
    string,
    { product_name: string; presentation_label: string | null; quantity: number }[]
  >();
  for (const line of linesRes.data || []) {
    const list = linesByOrder.get(line.order_id) || [];
    list.push({
      product_name: String(line.product_name || "Producto"),
      presentation_label: line.presentation_label
        ? String(line.presentation_label)
        : null,
      quantity: Number(line.quantity || 0),
    });
    linesByOrder.set(line.order_id, list);
  }

  return {
    pickupLines: pickupRes.error ? [] : ((pickupRes.data || []) as PickupLine[]),
    vehiclePhotoUrl: photoRes.data?.signedUrl || null,
    delivered: sumProducts(stops, ["entregado"], linesByOrder),
    partial: sumProducts(stops, ["parcial"], linesByOrder),
    bounced: sumProducts(stops, ["fallido"], linesByOrder),
  };
}

export type BouncedStopRow = RouteStop & {
  route_code?: string | null;
  driver_name?: string | null;
  route_date?: string | null;
};

export async function fetchBouncedStops(
  supabase: SupabaseClient,
  options?: { days?: number; limit?: number }
): Promise<BouncedStopRow[]> {
  const days = options?.days ?? 14;
  const limit = options?.limit ?? 80;
  const since = new Date();
  since.setDate(since.getDate() - days);
  const sinceIso = since.toISOString().slice(0, 10);

  const { data: routes, error: routesError } = await supabase
    .from("delivery_routes")
    .select("id,code,route_date,driver_user_id,status")
    .gte("route_date", sinceIso)
    .neq("status", "cancelada")
    .order("route_date", { ascending: false })
    .limit(120);
  if (routesError) throw routesError;
  if (!routes?.length) return [];

  const routeIds = routes.map((r) => r.id);
  const routeMap = new Map(routes.map((r) => [r.id, r]));
  const driverIds = [
    ...new Set(routes.map((r) => r.driver_user_id).filter(Boolean)),
  ] as string[];

  const [{ data: stops, error }, { data: drivers }] = await Promise.all([
    supabase
      .from("route_stops")
      .select("*")
      .in("route_id", routeIds)
      .eq("status", "fallido")
      .order("delivered_at", { ascending: false })
      .limit(limit),
    driverIds.length
      ? supabase.from("users").select("id,name,email").in("id", driverIds)
      : Promise.resolve({
          data: [] as Array<{ id: string; name?: string; email?: string }>,
        }),
  ]);
  if (error) throw error;

  const driverMap = new Map(
    (drivers || []).map((d) => [
      d.id,
      String(d.name || d.email || d.id.slice(0, 8)),
    ])
  );

  const orderIds = [...new Set((stops || []).map((s) => s.order_id))];
  const { data: orders } = orderIds.length
    ? await supabase.from("orders").select("id,code").in("id", orderIds)
    : { data: [] as { id: string; code: string }[] };
  const orderMap = new Map((orders || []).map((o) => [o.id, o.code]));

  return (stops || []).map((stop) => {
    const route = routeMap.get(stop.route_id);
    return {
      ...(stop as RouteStop),
      order_code: orderMap.get(stop.order_id) || null,
      route_code: route?.code || null,
      route_date: route?.route_date || null,
      driver_name: route?.driver_user_id
        ? driverMap.get(route.driver_user_id) || null
        : null,
    };
  });
}

export async function listRouteStopEvidences(
  supabase: SupabaseClient,
  stopId: string
): Promise<RouteStopEvidence[]> {
  const { data, error } = await supabase
    .from("route_stop_evidences")
    .select("id,stop_id,storage_path,content_type,created_at")
    .eq("stop_id", stopId)
    .order("created_at", { ascending: true });
  if (error) {
    if (/schema cache|PGRST205|does not exist/i.test(error.message)) return [];
    throw error;
  }

  const rows = (data || []) as RouteStopEvidence[];
  const withUrls: RouteStopEvidence[] = [];
  for (const row of rows) {
    const signed = await supabase.storage
      .from("delivery-evidences")
      .createSignedUrl(row.storage_path, 60 * 20);
    withUrls.push({
      ...row,
      signed_url: signed.data?.signedUrl || null,
    });
  }
  return withUrls;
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
