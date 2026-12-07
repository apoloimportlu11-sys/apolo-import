import type { SupabaseClient } from "@supabase/supabase-js";
import type { StaffRole } from "@/lib/admin-permissions";

export type FieldRouteStatus = "planificada" | "en_curso" | "cerrada" | "cancelada";
export type FieldStopStatus = "pendiente" | "visitado" | "omitido" | "fallido";

export const FIELD_ROUTE_STATUS_LABEL: Record<FieldRouteStatus, string> = {
  planificada: "Planificada",
  en_curso: "En curso",
  cerrada: "Cerrada",
  cancelada: "Cancelada",
};

export const FIELD_STOP_STATUS_LABEL: Record<FieldStopStatus, string> = {
  pendiente: "Pendiente",
  visitado: "Visitado",
  omitido: "Omitido",
  fallido: "Fallido",
};

export type FieldRouteStop = {
  id: string;
  route_id: string;
  customer_id: string;
  sequence: number;
  status: FieldStopStatus;
  notes: string | null;
  customer_name: string;
};

export type FieldRoute = {
  id: string;
  code: string;
  route_date: string;
  seller_user_id: string;
  seller_name: string;
  status: FieldRouteStatus;
  notes: string | null;
  created_at: string;
  stops: FieldRouteStop[];
};

type RouteRow = {
  id: string;
  code: string;
  route_date: string;
  seller_user_id: string;
  status: FieldRouteStatus;
  notes: string | null;
  created_at: string;
};

type StopRow = {
  id: string;
  route_id: string;
  customer_id: string;
  sequence: number;
  status: FieldStopStatus;
  notes: string | null;
};

function routeCode(date: string) {
  const compact = date.replace(/-/g, "");
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `RC-${compact}-${suffix}`;
}

export async function fetchFieldRoutes(
  supabase: SupabaseClient,
  options: { date: string; role?: StaffRole | null; userId?: string | null }
) {
  let query = supabase
    .from("field_routes")
    .select("id,code,route_date,seller_user_id,status,notes,created_at")
    .eq("route_date", options.date)
    .order("code");
  if (options.role === "vendor" && options.userId) {
    query = query.eq("seller_user_id", options.userId);
  }
  const { data, error } = await query;
  if (error) throw error;
  const routes = (data || []) as RouteRow[];
  if (!routes.length) return [] as FieldRoute[];

  const routeIds = routes.map((route) => route.id);
  const sellerIds = [...new Set(routes.map((route) => route.seller_user_id))];
  const [stopsRes, sellersRes] = await Promise.all([
    supabase
      .from("field_route_stops")
      .select("id,route_id,customer_id,sequence,status,notes")
      .in("route_id", routeIds)
      .order("sequence"),
    supabase.from("users").select("id,name,email").in("id", sellerIds),
  ]);
  if (stopsRes.error) throw stopsRes.error;

  const stops = (stopsRes.data || []) as StopRow[];
  const customerIds = [...new Set(stops.map((stop) => stop.customer_id))];
  const customersRes = customerIds.length
    ? await supabase.from("customers").select("id,name").in("id", customerIds)
    : { data: [], error: null };
  if (customersRes.error) throw customersRes.error;

  const sellerMap = new Map(
    ((sellersRes.data || []) as Array<{ id: string; name: string | null; email: string | null }>).map((seller) => [
      seller.id,
      seller.name || seller.email || "Vendedor",
    ])
  );
  const customerMap = new Map(
    ((customersRes.data || []) as Array<{ id: string; name: string | null }>).map((customer) => [
      customer.id,
      customer.name || "Establecimiento",
    ])
  );
  const stopsByRoute = new Map<string, FieldRouteStop[]>();
  for (const stop of stops) {
    const list = stopsByRoute.get(stop.route_id) || [];
    list.push({
      ...stop,
      customer_name: customerMap.get(stop.customer_id) || "Establecimiento",
    });
    stopsByRoute.set(stop.route_id, list);
  }

  return routes.map((route) => ({
    ...route,
    seller_name: sellerMap.get(route.seller_user_id) || "Vendedor",
    stops: stopsByRoute.get(route.id) || [],
  }));
}

export async function createFieldRoute(
  supabase: SupabaseClient,
  input: {
    routeDate: string;
    sellerUserId: string;
    notes: string | null;
    customerIds: string[];
    createdBy: string;
  }
) {
  const customerIds = [...new Set(input.customerIds)];
  if (!customerIds.length) throw new Error("Agrega al menos un establecimiento.");
  const code = routeCode(input.routeDate);
  const { data, error } = await supabase
    .from("field_routes")
    .insert({
      code,
      route_date: input.routeDate,
      seller_user_id: input.sellerUserId,
      notes: input.notes,
      created_by: input.createdBy,
      status: "planificada",
    })
    .select("id")
    .single();
  if (error) throw error;
  const routeId = String(data.id);
  const { error: stopsError } = await supabase.from("field_route_stops").insert(
    customerIds.map((customerId, index) => ({
      route_id: routeId,
      customer_id: customerId,
      sequence: index + 1,
      status: "pendiente",
    }))
  );
  if (stopsError) {
    await supabase.from("field_routes").delete().eq("id", routeId);
    throw stopsError;
  }
  return { id: routeId, code };
}

export async function updateFieldRouteStatus(
  supabase: SupabaseClient,
  routeId: string,
  status: FieldRouteStatus
) {
  const { error } = await supabase
    .from("field_routes")
    .update({ status, updated_at: new Date().toISOString() })
    .eq("id", routeId);
  if (error) throw error;
}
