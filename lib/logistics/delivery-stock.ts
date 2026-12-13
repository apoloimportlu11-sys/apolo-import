import type { SupabaseClient } from "@supabase/supabase-js";
import { applyWarehouseStockDelta } from "@/lib/logistics/stock";
import { resolveDefaultWarehouseId } from "@/lib/logistics/orders";

export type DeliveryStockResult = {
  applied: boolean;
  skippedReason: string | null;
  lines: number;
};

/**
 * Descuenta inventario al confirmar entrega/parcial.
 * Omite si ya se aplicó o si el picking del pedido ya salió stock.
 */
export async function applyDeliveryStockForStop(
  supabase: SupabaseClient,
  input: {
    stopId: string;
    actorId?: string | null;
  }
): Promise<DeliveryStockResult> {
  const { data: stop, error } = await supabase
    .from("route_stops")
    .select(
      "id,order_id,status,stock_applied_at,route_id"
    )
    .eq("id", input.stopId)
    .maybeSingle();

  if (error) {
    if (/stock_applied_at|schema cache|does not exist/i.test(error.message || "")) {
      return applyDeliveryStockForStopLegacy(supabase, input);
    }
    throw error;
  }
  if (!stop) throw new Error("Parada no encontrada");

  if (stop.status !== "entregado" && stop.status !== "parcial") {
    return { applied: false, skippedReason: "status_no_entrega", lines: 0 };
  }
  if (stop.stock_applied_at) {
    return { applied: false, skippedReason: "ya_aplicado", lines: 0 };
  }

  const { data: picking } = await supabase
    .from("pick_lists")
    .select("id,status")
    .eq("order_id", stop.order_id)
    .eq("status", "completada")
    .limit(1)
    .maybeSingle();

  if (picking?.id) {
    await markStockApplied(supabase, stop.id);
    return { applied: false, skippedReason: "picking_previo", lines: 0 };
  }

  const { data: order, error: orderError } = await supabase
    .from("orders")
    .select("id,code,warehouse_id,client_name")
    .eq("id", stop.order_id)
    .maybeSingle();
  if (orderError) throw orderError;
  if (!order) throw new Error("Pedido de la parada no encontrado");

  const { data: lines, error: linesError } = await supabase
    .from("order_lines")
    .select("id,product_id,presentation_id,product_name,quantity")
    .eq("order_id", stop.order_id);
  if (linesError) throw linesError;

  const deductable = (lines || []).filter(
    (line) => line.product_id && (Number(line.quantity) || 0) > 0
  );
  if (!deductable.length) {
    await markStockApplied(supabase, stop.id);
    return { applied: false, skippedReason: "sin_product_id", lines: 0 };
  }

  let warehouseId = order.warehouse_id ? String(order.warehouse_id) : null;
  if (!warehouseId) {
    const { data: route } = await supabase
      .from("delivery_routes")
      .select("warehouse_id")
      .eq("id", stop.route_id)
      .maybeSingle();
    warehouseId = route?.warehouse_id ? String(route.warehouse_id) : null;
  }
  if (!warehouseId) {
    warehouseId = await resolveDefaultWarehouseId(supabase);
  }
  if (!warehouseId) {
    throw new Error("No hay almacén para descontar stock de la entrega");
  }

  const orderCode = String(order.code || order.id);
  let appliedLines = 0;

  // Revisa todas las líneas antes de tocar nada: así un pedido nunca queda descontado a medias.
  await assertWarehouseCoversLines(supabase, warehouseId, deductable);

  for (const line of deductable) {
    const qty = Math.trunc(Number(line.quantity) || 0);
    if (qty <= 0 || !line.product_id) continue;
    await applyWarehouseStockDelta(supabase, {
      warehouseId,
      productId: String(line.product_id),
      presentationId: line.presentation_id ? String(line.presentation_id) : null,
      delta: -qty,
      reason: "delivery_salida",
      createdBy: input.actorId || null,
      refType: "order",
      refId: orderCode,
    });
    appliedLines += 1;
  }

  await markStockApplied(supabase, stop.id);

  await supabase.from("audit_events").insert({
    actor_id: input.actorId || null,
    action: "delivery_salida",
    entity_type: "route_stop",
    entity_id: stop.id,
    payload: {
      order_id: stop.order_id,
      order_code: orderCode,
      warehouse_id: warehouseId,
      lines: appliedLines,
      client_name: order.client_name || null,
    },
  });

  return { applied: true, skippedReason: null, lines: appliedLines };
}

type StockLine = {
  product_id?: string | null;
  presentation_id?: string | null;
  product_name?: string | null;
  quantity?: number | string | null;
};

/** Falla antes de descontar si el almacén no cubre alguna línea (sin tocar stock). */
async function assertWarehouseCoversLines(
  supabase: SupabaseClient,
  warehouseId: string,
  lines: StockLine[]
) {
  const needed = new Map<string, { line: StockLine; qty: number }>();
  for (const line of lines) {
    const qty = Math.trunc(Number(line.quantity) || 0);
    if (!line.product_id || qty <= 0) continue;
    const key = `${line.product_id}|${line.presentation_id || ""}`;
    const prev = needed.get(key);
    needed.set(key, { line, qty: (prev?.qty || 0) + qty });
  }

  const shortages: string[] = [];
  for (const { line, qty } of needed.values()) {
    let query = supabase
      .from("warehouse_stock")
      .select("qty")
      .eq("warehouse_id", warehouseId)
      .eq("product_id", String(line.product_id));
    query = line.presentation_id
      ? query.eq("presentation_id", String(line.presentation_id))
      : query.is("presentation_id", null);
    const { data, error } = await query.maybeSingle();
    if (error) throw error;
    const available = Number(data?.qty) || 0;
    if (available < qty) {
      shortages.push(`${line.product_name || line.product_id} (hay ${available}, necesita ${qty})`);
    }
  }

  if (shortages.length) {
    throw new DeliveryStockShortageError(
      `Stock insuficiente en el almacén: ${shortages.join("; ")}`
    );
  }
}

export class DeliveryStockShortageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "DeliveryStockShortageError";
  }
}

async function markStockApplied(supabase: SupabaseClient, stopId: string) {
  const { error } = await supabase
    .from("route_stops")
    .update({
      stock_applied_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", stopId);
  if (error && !/stock_applied_at|schema cache|does not exist/i.test(error.message || "")) {
    throw error;
  }
}

/** Fallback si aún no se aplicó SQL 024 (sin stock_applied_at). */
async function applyDeliveryStockForStopLegacy(
  supabase: SupabaseClient,
  input: { stopId: string; actorId?: string | null }
): Promise<DeliveryStockResult> {
  const { data: stop, error } = await supabase
    .from("route_stops")
    .select("id,order_id,status,route_id")
    .eq("id", input.stopId)
    .maybeSingle();
  if (error) throw error;
  if (!stop) throw new Error("Parada no encontrada");
  if (stop.status !== "entregado" && stop.status !== "parcial") {
    return { applied: false, skippedReason: "status_no_entrega", lines: 0 };
  }

  // Sin columna de marca: si ya hay picking, no tocar.
  const { data: picking } = await supabase
    .from("pick_lists")
    .select("id")
    .eq("order_id", stop.order_id)
    .eq("status", "completada")
    .limit(1)
    .maybeSingle();
  if (picking?.id) {
    return { applied: false, skippedReason: "picking_previo", lines: 0 };
  }

  const { data: order } = await supabase
    .from("orders")
    .select("id,code,warehouse_id")
    .eq("id", stop.order_id)
    .maybeSingle();
  if (!order) throw new Error("Pedido no encontrado");

  const { data: existing } = await supabase
    .from("inventory_movements")
    .select("id")
    .eq("reason", "delivery_salida")
    .eq("ref_id", order.code)
    .limit(1);
  if (existing?.length) {
    return { applied: false, skippedReason: "ya_aplicado", lines: 0 };
  }

  const { data: lines } = await supabase
    .from("order_lines")
    .select("product_id,presentation_id,quantity")
    .eq("order_id", stop.order_id);

  let warehouseId = order.warehouse_id ? String(order.warehouse_id) : null;
  if (!warehouseId) warehouseId = await resolveDefaultWarehouseId(supabase);
  if (!warehouseId) throw new Error("No hay almacén para descontar stock");

  let appliedLines = 0;
  await assertWarehouseCoversLines(
    supabase,
    warehouseId,
    (lines || []).filter((line) => line.product_id && (Number(line.quantity) || 0) > 0)
  );
  for (const line of lines || []) {
    const qty = Math.trunc(Number(line.quantity) || 0);
    if (!line.product_id || qty <= 0) continue;
    await applyWarehouseStockDelta(supabase, {
      warehouseId,
      productId: String(line.product_id),
      presentationId: line.presentation_id ? String(line.presentation_id) : null,
      delta: -qty,
      reason: "delivery_salida",
      createdBy: input.actorId || null,
      refType: "order",
      refId: String(order.code || order.id),
    });
    appliedLines += 1;
  }
  return {
    applied: appliedLines > 0,
    skippedReason: appliedLines > 0 ? null : "sin_product_id",
    lines: appliedLines,
  };
}
