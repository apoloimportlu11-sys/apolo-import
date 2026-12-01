import type { SupabaseClient } from "@supabase/supabase-js";
import { isLogisticsSchemaMissing } from "@/lib/logistics/warehouses";

export { isLogisticsSchemaMissing };

export type ReportRange = 7 | 30 | 90;

export type LogisticsKpis = {
  rangeDays: ReportRange;
  ordersTotal: number;
  ordersByStatus: Record<string, number>;
  ordersDelivered: number;
  ordersFailed: number;
  ordersPartial: number;
  deliverySuccessRate: number | null;
  quotesConverted: number;
  quotesTotal: number;
  conversionRate: number | null;
  visitsTotal: number;
  visitsBySeller: Array<{ sellerId: string; sellerName: string; count: number }>;
  routesTotal: number;
  routesClosed: number;
  routesInProgress: number;
  stopsTotal: number;
  stopsDelivered: number;
  pickListsCompleted: number;
  pickListsOpen: number;
  transfersConfirmed: number;
  warehouseUnits: Array<{ warehouseId: string; name: string; code: string; units: number; skus: number }>;
};

function sinceIso(days: ReportRange) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - (days - 1));
  return d.toISOString();
}

function rate(part: number, whole: number) {
  if (!whole) return null;
  return Math.round((part / whole) * 1000) / 10;
}

export async function fetchLogisticsKpis(
  supabase: SupabaseClient,
  rangeDays: ReportRange = 30
): Promise<LogisticsKpis> {
  const since = sinceIso(rangeDays);

  const [
    ordersRes,
    quotesRes,
    visitsRes,
    routesRes,
    stopsRes,
    picksRes,
    transfersRes,
    warehousesRes,
    stockRes,
  ] = await Promise.all([
    supabase.from("orders").select("id,status,created_at").gte("created_at", since).limit(2000),
    supabase
      .from("quotes")
      .select("id,converted_order_id,created_at")
      .gte("created_at", since)
      .limit(2000),
    supabase
      .from("sales_visits")
      .select("id,seller_user_id,visited_at")
      .gte("visited_at", since)
      .limit(2000),
    supabase
      .from("delivery_routes")
      .select("id,status,created_at")
      .gte("created_at", since)
      .limit(1000),
    supabase
      .from("route_stops")
      .select("id,status,created_at")
      .gte("created_at", since)
      .limit(5000),
    supabase
      .from("pick_lists")
      .select("id,status,created_at")
      .gte("created_at", since)
      .limit(1000),
    supabase
      .from("stock_transfers")
      .select("id,status,created_at")
      .gte("created_at", since)
      .limit(1000),
    supabase.from("warehouses").select("id,name,code,is_active").order("sort_order"),
    supabase
      .from("warehouse_stock")
      .select("warehouse_id,qty,presentation_id")
      .is("presentation_id", null)
      .limit(5000),
  ]);

  for (const res of [
    ordersRes,
    quotesRes,
    visitsRes,
    routesRes,
    stopsRes,
    picksRes,
    transfersRes,
    warehousesRes,
    stockRes,
  ]) {
    if (res.error) throw res.error;
  }

  const orders = ordersRes.data || [];
  const ordersByStatus: Record<string, number> = {};
  for (const order of orders) {
    const key = String(order.status || "desconocido");
    ordersByStatus[key] = (ordersByStatus[key] || 0) + 1;
  }

  const ordersDelivered = ordersByStatus.entregado || 0;
  const ordersFailed = ordersByStatus.fallido || 0;
  const ordersPartial = ordersByStatus.parcial || 0;
  const deliveryDenom = ordersDelivered + ordersFailed + ordersPartial;

  const quotes = quotesRes.data || [];
  const quotesConverted = quotes.filter((q) => q.converted_order_id).length;

  const visits = visitsRes.data || [];
  const sellerIds = [...new Set(visits.map((v) => v.seller_user_id).filter(Boolean))] as string[];
  const { data: sellers } = sellerIds.length
    ? await supabase.from("users").select("id,name").in("id", sellerIds)
    : { data: [] as { id: string; name: string }[] };
  const sellerMap = new Map((sellers || []).map((s) => [s.id, s.name]));
  const visitsCount = new Map<string, number>();
  for (const visit of visits) {
    const id = String(visit.seller_user_id || "");
    if (!id) continue;
    visitsCount.set(id, (visitsCount.get(id) || 0) + 1);
  }
  const visitsBySeller = [...visitsCount.entries()]
    .map(([sellerId, count]) => ({
      sellerId,
      sellerName: sellerMap.get(sellerId) || "Vendedor",
      count,
    }))
    .sort((a, b) => b.count - a.count);

  const routes = routesRes.data || [];
  const stops = stopsRes.data || [];
  const picks = picksRes.data || [];
  const transfers = transfersRes.data || [];

  const stockByWh = new Map<string, { units: number; skus: number }>();
  for (const row of stockRes.data || []) {
    const id = String(row.warehouse_id);
    const current = stockByWh.get(id) || { units: 0, skus: 0 };
    current.units += Number(row.qty) || 0;
    current.skus += 1;
    stockByWh.set(id, current);
  }

  const warehouseUnits = (warehousesRes.data || [])
    .filter((w) => w.is_active !== false)
    .map((w) => ({
      warehouseId: w.id,
      name: w.name,
      code: w.code,
      units: stockByWh.get(w.id)?.units || 0,
      skus: stockByWh.get(w.id)?.skus || 0,
    }));

  return {
    rangeDays,
    ordersTotal: orders.length,
    ordersByStatus,
    ordersDelivered,
    ordersFailed,
    ordersPartial,
    deliverySuccessRate: rate(ordersDelivered, deliveryDenom),
    quotesConverted,
    quotesTotal: quotes.length,
    conversionRate: rate(quotesConverted, quotes.length),
    visitsTotal: visits.length,
    visitsBySeller,
    routesTotal: routes.length,
    routesClosed: routes.filter((r) => r.status === "cerrada").length,
    routesInProgress: routes.filter((r) => r.status === "en_curso").length,
    stopsTotal: stops.length,
    stopsDelivered: stops.filter((s) => s.status === "entregado").length,
    pickListsCompleted: picks.filter((p) => p.status === "completada").length,
    pickListsOpen: picks.filter((p) => p.status === "abierta" || p.status === "en_proceso").length,
    transfersConfirmed: transfers.filter((t) => t.status === "confirmada").length,
    warehouseUnits,
  };
}

/** Distancia Haversine en km. */
export function haversineKm(a: { lat: number; lng: number }, b: { lat: number; lng: number }) {
  const toRad = (n: number) => (n * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Nearest-neighbor: ordena paradas con coordenadas desde un origen.
 * Paradas sin coords quedan al final en su orden original.
 */
export function suggestStopSequence<T extends { id: string; lat?: number | null; lng?: number | null }>(
  stops: T[],
  origin?: { lat: number; lng: number } | null
): T[] {
  const withCoords = stops.filter(
    (s) => s.lat != null && s.lng != null && Number.isFinite(Number(s.lat)) && Number.isFinite(Number(s.lng))
  );
  const withoutCoords = stops.filter((s) => !withCoords.includes(s));
  if (withCoords.length <= 1) return [...stops];

  const remaining = [...withCoords];
  const ordered: T[] = [];
  let current = origin
    ? { lat: origin.lat, lng: origin.lng }
    : { lat: Number(remaining[0].lat), lng: Number(remaining[0].lng) };

  if (!origin) {
    ordered.push(remaining.shift()!);
    current = { lat: Number(ordered[0].lat), lng: Number(ordered[0].lng) };
  }

  while (remaining.length) {
    let bestIdx = 0;
    let bestDist = Number.POSITIVE_INFINITY;
    for (let i = 0; i < remaining.length; i += 1) {
      const dist = haversineKm(current, {
        lat: Number(remaining[i].lat),
        lng: Number(remaining[i].lng),
      });
      if (dist < bestDist) {
        bestDist = dist;
        bestIdx = i;
      }
    }
    const next = remaining.splice(bestIdx, 1)[0];
    ordered.push(next);
    current = { lat: Number(next.lat), lng: Number(next.lng) };
  }

  return [...ordered, ...withoutCoords];
}
