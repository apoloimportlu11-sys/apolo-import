import type { SupabaseClient } from "@supabase/supabase-js";
import type { BouncedStopRow, RouteStatus, RouteStop } from "@/lib/logistics/routes";

export type ReportTotals = {
  routes: number;
  routesClosed: number;
  stops: number;
  entregado: number;
  parcial: number;
  fallido: number;
  abiertas: number;
  efectivo: number;
  yape: number;
  transferencia: number;
  iap: number;
  total: number;
  pickupIssues: number;
  stockPending: number;
};

export type ReportDriverRow = ReportTotals & {
  driverId: string | null;
  driverName: string;
};

export type ReportRouteRow = ReportTotals & {
  id: string;
  code: string;
  routeDate: string;
  status: RouteStatus;
  driverId: string | null;
  driverName: string;
  vehiclePlate: string | null;
};

export type DeliveryReport = {
  from: string;
  to: string;
  drivers: ReportDriverRow[];
  routes: ReportRouteRow[];
  bounces: BouncedStopRow[];
  totals: ReportTotals;
};

function emptyTotals(): ReportTotals {
  return {
    routes: 0,
    routesClosed: 0,
    stops: 0,
    entregado: 0,
    parcial: 0,
    fallido: 0,
    abiertas: 0,
    efectivo: 0,
    yape: 0,
    transferencia: 0,
    iap: 0,
    total: 0,
    pickupIssues: 0,
    stockPending: 0,
  };
}

const TOTAL_KEYS = Object.keys(emptyTotals()) as Array<keyof ReportTotals>;

function addTotals(into: ReportTotals, from: ReportTotals) {
  // Solo las claves numéricas: `into` puede traer también nombre/id del repartidor.
  for (const key of TOTAL_KEYS) into[key] += from[key];
}

async function selectInChunks<T>(
  ids: string[],
  run: (chunk: string[]) => PromiseLike<{ data: T[] | null; error: { message: string } | null }>,
  options?: { ignoreError?: boolean }
) {
  const out: T[] = [];
  for (let i = 0; i < ids.length; i += 80) {
    const { data, error } = await run(ids.slice(i, i + 80));
    if (error) {
      if (options?.ignoreError) return out;
      throw new Error(error.message);
    }
    out.push(...(data || []));
  }
  return out;
}

/** Reporte consolidado de reparto por rango de fechas (y repartidor opcional). */
export async function fetchDeliveryReport(
  supabase: SupabaseClient,
  input: { from: string; to: string; driverId?: string | null }
): Promise<DeliveryReport> {
  let routeQuery = supabase
    .from("delivery_routes")
    .select("id,code,route_date,status,driver_user_id,vehicle_plate")
    .gte("route_date", input.from)
    .lte("route_date", input.to)
    .neq("status", "cancelada")
    .order("route_date", { ascending: false })
    .limit(500);
  if (input.driverId) routeQuery = routeQuery.eq("driver_user_id", input.driverId);

  const { data: routeData, error: routeError } = await routeQuery;
  if (routeError) throw routeError;
  const routes = (routeData || []) as Array<{
    id: string;
    code: string;
    route_date: string;
    status: RouteStatus;
    driver_user_id: string | null;
    vehicle_plate: string | null;
  }>;

  if (!routes.length) {
    return { from: input.from, to: input.to, drivers: [], routes: [], bounces: [], totals: emptyTotals() };
  }

  const routeIds = routes.map((route) => route.id);
  const driverIds = [
    ...new Set(routes.map((route) => route.driver_user_id).filter(Boolean)),
  ] as string[];

  const [stops, pickupLines, drivers] = await Promise.all([
    selectInChunks<RouteStop>(routeIds, (chunk) =>
      supabase.from("route_stops").select("*").in("route_id", chunk)
    ),
    // Sin SQL 025 la tabla no existe: se ignora y no hay diferencias de recojo.
    selectInChunks<{ route_id: string; expected_qty: number; received_qty: number }>(
      routeIds,
      (chunk) =>
        supabase
          .from("delivery_pickup_lines")
          .select("route_id,expected_qty,received_qty")
          .in("route_id", chunk),
      { ignoreError: true }
    ),
    selectInChunks<{ id: string; name: string | null; email: string | null }>(
      driverIds,
      (chunk) => supabase.from("users").select("id,name,email").in("id", chunk),
      { ignoreError: true }
    ),
  ]);

  const driverNames = new Map(
    drivers.map((driver) => [driver.id, String(driver.name || driver.email || driver.id.slice(0, 8))])
  );

  const perRoute = new Map<string, ReportTotals>();
  for (const route of routes) perRoute.set(route.id, { ...emptyTotals(), routes: 1, routesClosed: route.status === "cerrada" ? 1 : 0 });

  for (const stop of stops) {
    const bag = perRoute.get(stop.route_id);
    if (!bag) continue;
    bag.stops += 1;
    if (stop.status === "entregado") bag.entregado += 1;
    else if (stop.status === "parcial") bag.parcial += 1;
    else if (stop.status === "fallido") bag.fallido += 1;
    else bag.abiertas += 1;

    if (stop.status === "entregado" || stop.status === "parcial") {
      if (!stop.stock_applied_at) bag.stockPending += 1;
      const amount = Number(stop.collection_amount) || 0;
      const method = stop.collection_method;
      if (method === "efectivo" || method === "yape" || method === "transferencia" || method === "iap") {
        bag[method] += amount;
        bag.total += amount;
      }
    }
  }

  for (const line of pickupLines) {
    if (Number(line.expected_qty) === Number(line.received_qty)) continue;
    const bag = perRoute.get(line.route_id);
    if (bag) bag.pickupIssues += 1;
  }

  const routeRows: ReportRouteRow[] = routes.map((route) => ({
    ...(perRoute.get(route.id) || emptyTotals()),
    id: route.id,
    code: route.code,
    routeDate: route.route_date,
    status: route.status,
    driverId: route.driver_user_id,
    driverName: route.driver_user_id
      ? driverNames.get(route.driver_user_id) || "Repartidor"
      : "Sin repartidor",
    vehiclePlate: route.vehicle_plate,
  }));

  const perDriver = new Map<string, ReportDriverRow>();
  const totals = emptyTotals();
  for (const row of routeRows) {
    const key = row.driverId || "none";
    const bag =
      perDriver.get(key) ||
      ({ ...emptyTotals(), driverId: row.driverId, driverName: row.driverName } as ReportDriverRow);
    addTotals(bag, row);
    perDriver.set(key, bag);
    addTotals(totals, row);
  }

  const bouncedStops = stops.filter((stop) => stop.status === "fallido");
  const orderIds = [...new Set(bouncedStops.map((stop) => stop.order_id))];
  const orders = await selectInChunks<{ id: string; code: string }>(
    orderIds,
    (chunk) => supabase.from("orders").select("id,code").in("id", chunk),
    { ignoreError: true }
  );
  const orderCodes = new Map(orders.map((order) => [order.id, order.code]));
  const routeById = new Map(routeRows.map((row) => [row.id, row]));

  const bounces: BouncedStopRow[] = bouncedStops
    .map((stop) => {
      const route = routeById.get(stop.route_id);
      return {
        ...stop,
        order_code: orderCodes.get(stop.order_id) || null,
        route_code: route?.code || null,
        route_date: route?.routeDate || null,
        driver_name: route?.driverName || null,
      } as BouncedStopRow;
    })
    .sort((a, b) => String(b.delivered_at || "").localeCompare(String(a.delivered_at || "")));

  return {
    from: input.from,
    to: input.to,
    drivers: [...perDriver.values()].sort((a, b) => b.total - a.total || b.stops - a.stops),
    routes: routeRows,
    bounces,
    totals,
  };
}

function csvCell(value: unknown) {
  const text = String(value ?? "");
  return /[",\n;]/.test(text) ? `"${text.replace(/"/g, '""')}"` : text;
}

/** CSV (UTF-8 con BOM para Excel) con una fila por ruta. */
export function deliveryReportCsv(report: DeliveryReport) {
  const header = [
    "Fecha",
    "Ruta",
    "Estado",
    "Repartidor",
    "Placa",
    "Paradas",
    "Entregadas",
    "Parciales",
    "Rebotadas",
    "Abiertas",
    "Efectivo",
    "Yape",
    "Transferencia",
    "IAP",
    "Total cobrado",
    "Diferencias recojo",
    "Stock sin descontar",
  ];
  const lines = report.routes.map((row) =>
    [
      row.routeDate,
      row.code,
      row.status,
      row.driverName,
      row.vehiclePlate || "",
      row.stops,
      row.entregado,
      row.parcial,
      row.fallido,
      row.abiertas,
      row.efectivo.toFixed(2),
      row.yape.toFixed(2),
      row.transferencia.toFixed(2),
      row.iap.toFixed(2),
      row.total.toFixed(2),
      row.pickupIssues,
      row.stockPending,
    ]
      .map(csvCell)
      .join(";")
  );
  return `\uFEFF${[header.join(";"), ...lines].join("\r\n")}`;
}
