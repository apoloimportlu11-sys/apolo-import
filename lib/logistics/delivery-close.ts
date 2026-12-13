import type { SupabaseClient } from "@supabase/supabase-js";
import { checkDeliveryGeofence } from "@/lib/logistics/delivery-geofence";
import { applyDeliveryStockForStop } from "@/lib/logistics/delivery-stock";
import {
  updateOrderStatus,
  type OrderStatus,
} from "@/lib/logistics/orders";
import type { CollectionMethod } from "@/lib/logistics/routes";

export type CloseDeliveryInput = {
  stopId: string;
  actorId: string;
  actorRole: string;
  status: "entregado" | "parcial" | "fallido";
  actorLat?: number | null;
  actorLng?: number | null;
  /** Destino ya resuelto en la app (fallback si la parada no tiene dest_*). */
  hintDestLat?: number | null;
  hintDestLng?: number | null;
  receivedByName?: string | null;
  receivedByDoc?: string | null;
  receivedByRelation?: string | null;
  collectionMethod?: CollectionMethod | null;
  collectionAmount?: number | null;
  bounceReason?: string | null;
  podNotes?: string | null;
  /** Admin/supervisor pueden cerrar fuera de radio. */
  bypassGeofence?: boolean;
};

export type CloseDeliveryResult = {
  stopId: string;
  status: string;
  arrivalMeters: number | null;
  stock: { applied: boolean; skippedReason: string | null; lines: number; warning?: string };
};

type RouteForClose = {
  id: string;
  driver_user_id: string | null;
  status: string;
  pickup_confirmed_at?: string | null;
  vehicle_reported_at?: string | null;
};

/** Si falta el SQL 025, solo se exige que la ruta esté en curso. */
async function loadRouteForClose(
  client: SupabaseClient,
  routeId: string,
): Promise<{ route: RouteForClose; shiftEnabled: boolean }> {
  const full = await client
    .from("delivery_routes")
    .select("id,driver_user_id,status,pickup_confirmed_at,vehicle_reported_at")
    .eq("id", routeId)
    .maybeSingle();

  const missingShift =
    full.error &&
    /pickup_confirmed_at|vehicle_reported_at|schema cache|does not exist/i.test(
      full.error.message || "",
    );

  if (missingShift) {
    const legacy = await client
      .from("delivery_routes")
      .select("id,driver_user_id,status")
      .eq("id", routeId)
      .maybeSingle();
    if (legacy.error) throw legacy.error;
    if (!legacy.data) throw new Error("Ruta no encontrada");
    return { route: legacy.data, shiftEnabled: false };
  }

  if (full.error) throw full.error;
  if (!full.data) throw new Error("Ruta no encontrada");
  return { route: full.data, shiftEnabled: true };
}

async function resolveStopDestination(
  client: SupabaseClient,
  stop: {
    order_id: string;
    dest_lat?: number | null;
    dest_lng?: number | null;
  }
): Promise<{ destLat: number | null; destLng: number | null }> {
  if (stop.dest_lat != null && stop.dest_lng != null) {
    return { destLat: Number(stop.dest_lat), destLng: Number(stop.dest_lng) };
  }

  const { data: order } = await client
    .from("orders")
    .select("customer_id")
    .eq("id", stop.order_id)
    .maybeSingle();
  if (!order?.customer_id) {
    return { destLat: null, destLng: null };
  }

  const { data: locations } = await client
    .from("customer_locations")
    .select("lat,lng,is_primary")
    .eq("customer_id", order.customer_id);
  let best: { lat: number; lng: number } | null = null;
  for (const loc of locations || []) {
    if (loc.lat == null || loc.lng == null) continue;
    if (!best || loc.is_primary) {
      best = { lat: Number(loc.lat), lng: Number(loc.lng) };
    }
  }
  return {
    destLat: best?.lat ?? null,
    destLng: best?.lng ?? null,
  };
}

export async function closeDeliveryStop(
  userClient: SupabaseClient,
  adminClient: SupabaseClient,
  input: CloseDeliveryInput
): Promise<CloseDeliveryResult> {
  const { data: stop, error } = await userClient
    .from("route_stops")
    .select(
      "id,route_id,order_id,status,dest_lat,dest_lng,checkin_lat,checkin_lng,client_name"
    )
    .eq("id", input.stopId)
    .maybeSingle();
  if (error) throw error;
  if (!stop) throw new Error("Parada no encontrada");

  const { route, shiftEnabled } = await loadRouteForClose(
    userClient,
    stop.route_id,
  );

  const isManager =
    input.actorRole === "admin" ||
    input.actorRole === "supervisor" ||
    input.actorRole === "almacen";
  if (!isManager && route.driver_user_id !== input.actorId) {
    throw new Error("Esta ruta no está asignada a tu usuario");
  }

  const open =
    stop.status === "pendiente" ||
    stop.status === "en_camino" ||
    stop.status === "parcial";
  if (!open && stop.status !== input.status) {
    throw new Error(`La parada ya está cerrada (${stop.status})`);
  }

  if (route.status !== "en_curso") {
    throw new Error(
      "La ruta todavía no está en curso. Pide a logística que la inicie.",
    );
  }
  if (shiftEnabled && !route.pickup_confirmed_at) {
    throw new Error("Confirma el recojo en agencia antes de cerrar una parada.");
  }
  if (shiftEnabled && !route.vehicle_reported_at) {
    throw new Error(
      "Registra la placa y la foto del transporte antes de cerrar una parada.",
    );
  }

  let dest = await resolveStopDestination(userClient, stop);
  if (
    (dest.destLat == null || dest.destLng == null) &&
    input.hintDestLat != null &&
    input.hintDestLng != null
  ) {
    dest = {
      destLat: Number(input.hintDestLat),
      destLng: Number(input.hintDestLng),
    };
  }
  const enforceGeofence =
    !input.bypassGeofence && !isManager && input.actorRole === "repartidor";

  const geo = checkDeliveryGeofence({
    destLat: dest.destLat,
    destLng: dest.destLng,
    actorLat: input.actorLat,
    actorLng: input.actorLng,
    enforce: enforceGeofence,
  });
  if (!geo.ok) {
    throw new Error(geo.message || "Fuera del radio del establecimiento");
  }

  if (input.status === "fallido" && !String(input.bounceReason || "").trim()) {
    throw new Error("Indica el motivo del rebote");
  }
  if (
    (input.status === "entregado" || input.status === "parcial") &&
    !String(input.receivedByName || "").trim()
  ) {
    throw new Error("Indica a quién se entregó");
  }

  const payload: Record<string, unknown> = {
    status: input.status,
    checkin_lat: input.actorLat ?? null,
    checkin_lng: input.actorLng ?? null,
    delivered_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    pod_notes: input.podNotes || null,
    failed_reason:
      input.status === "fallido" ? input.bounceReason || null : null,
  };

  if (geo.meters != null) {
    payload.arrival_meters = geo.meters;
  }

  if (input.status !== "fallido") {
    payload.received_by_name = input.receivedByName || null;
    payload.received_by_doc = input.receivedByDoc || null;
    payload.received_by_relation = input.receivedByRelation || null;
    payload.collection_method = input.collectionMethod || null;
    payload.collection_amount =
      input.collectionAmount == null || Number.isNaN(input.collectionAmount)
        ? null
        : input.collectionAmount;
    payload.bounce_reason = null;
  } else {
    payload.bounce_reason = input.bounceReason || null;
    payload.collection_method = "ninguno";
    payload.collection_amount = null;
    payload.received_by_name = null;
    payload.received_by_doc = null;
    payload.received_by_relation = null;
  }

  let { error: updateError } = await userClient
    .from("route_stops")
    .update(payload)
    .eq("id", input.stopId);

  if (
    updateError &&
    /received_by|collection_method|bounce_reason|arrival_meters|schema cache|does not exist/i.test(
      updateError.message || ""
    )
  ) {
    const fallback = { ...payload };
    delete fallback.received_by_name;
    delete fallback.received_by_doc;
    delete fallback.received_by_relation;
    delete fallback.collection_method;
    delete fallback.collection_amount;
    delete fallback.bounce_reason;
    delete fallback.arrival_meters;
    const retry = await userClient
      .from("route_stops")
      .update(fallback)
      .eq("id", input.stopId);
    updateError = retry.error;
  }
  if (updateError) throw updateError;

  const orderStatus: OrderStatus =
    input.status === "entregado"
      ? "entregado"
      : input.status === "parcial"
        ? "parcial"
        : "fallido";

  const { data: order } = await userClient
    .from("orders")
    .select("status")
    .eq("id", stop.order_id)
    .maybeSingle();

  if (order?.status && order.status !== orderStatus) {
    try {
      await updateOrderStatus(userClient, {
        orderId: stop.order_id,
        fromStatus: order.status as OrderStatus,
        toStatus: orderStatus,
        changedBy: input.actorId,
        note:
          input.podNotes ||
          input.bounceReason ||
          `Parada ${input.status}`,
      });
    } catch {
      await userClient
        .from("orders")
        .update({
          status: orderStatus,
          updated_at: new Date().toISOString(),
        })
        .eq("id", stop.order_id);
    }
  }

  let stock: CloseDeliveryResult["stock"] = {
    applied: false,
    skippedReason: "rebote",
    lines: 0,
  };

  if (input.status === "entregado" || input.status === "parcial") {
    // Service role: el repartidor no puede escribir warehouse_stock por RLS.
    try {
      stock = await applyDeliveryStockForStop(adminClient, {
        stopId: input.stopId,
        actorId: input.actorId,
      });
    } catch (error) {
      // La entrega ya está guardada: no se le muestra un error al repartidor.
      // Queda sin stock_applied_at para que logística lo regularice.
      const warning = error instanceof Error ? error.message : "No se pudo descontar el stock";
      stock = { applied: false, skippedReason: "stock_pendiente", lines: 0, warning };
      await adminClient.from("audit_events").insert({
        actor_id: input.actorId || null,
        action: "delivery_stock_pendiente",
        entity_type: "route_stop",
        entity_id: input.stopId,
        payload: { message: warning },
      });
    }
  }

  return {
    stopId: input.stopId,
    status: input.status,
    arrivalMeters: geo.meters,
    stock,
  };
}
