import type { SupabaseClient } from "@supabase/supabase-js";
import {
  fetchOrderById,
  resolveDefaultWarehouseId,
  updateOrderStatus,
  type LogisticsOrder,
  type OrderStatus,
} from "@/lib/logistics/orders";
import { applyWarehouseStockDelta } from "@/lib/logistics/stock";
import { isLogisticsSchemaMissing } from "@/lib/logistics/warehouses";

export { isLogisticsSchemaMissing };

export type PickListStatus = "abierta" | "en_proceso" | "completada" | "cancelada";

export const PICK_STATUS_LABELS: Record<PickListStatus, string> = {
  abierta: "Abierta",
  en_proceso: "En proceso",
  completada: "Completada",
  cancelada: "Cancelada",
};

export type PickListLine = {
  id: string;
  pick_list_id: string;
  order_line_id?: string | null;
  product_id?: string | null;
  presentation_id?: string | null;
  product_name: string;
  brand?: string | null;
  presentation_label?: string | null;
  qty_requested: number;
  qty_picked: number;
  sort_order: number;
};

export type PickList = {
  id: string;
  code: string;
  order_id: string;
  warehouse_id: string;
  status: PickListStatus;
  assigned_to?: string | null;
  notes?: string | null;
  completed_at?: string | null;
  created_by?: string | null;
  created_at: string;
  updated_at: string;
  lines?: PickListLine[];
  order_code?: string | null;
  warehouse_name?: string | null;
  client_name?: string | null;
};

function generatePickCode() {
  const d = new Date();
  const stamp = [
    d.getFullYear().toString().slice(-2),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("");
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `PK-${stamp}-${rand}`;
}

export async function fetchPickLists(supabase: SupabaseClient, status?: PickListStatus | "all") {
  let q = supabase.from("pick_lists").select("*").order("created_at", { ascending: false }).limit(100);
  if (status && status !== "all") q = q.eq("status", status);
  const { data, error } = await q;
  if (error) throw error;
  const lists = (data || []) as PickList[];
  if (!lists.length) return lists;

  const orderIds = [...new Set(lists.map((l) => l.order_id))];
  const warehouseIds = [...new Set(lists.map((l) => l.warehouse_id))];
  const [{ data: orders }, { data: warehouses }] = await Promise.all([
    supabase.from("orders").select("id,code,client_name").in("id", orderIds),
    supabase.from("warehouses").select("id,name").in("id", warehouseIds),
  ]);
  const orderMap = new Map((orders || []).map((o) => [o.id, o]));
  const whMap = new Map((warehouses || []).map((w) => [w.id, w.name]));

  return lists.map((list) => ({
    ...list,
    order_code: orderMap.get(list.order_id)?.code || null,
    client_name: orderMap.get(list.order_id)?.client_name || null,
    warehouse_name: whMap.get(list.warehouse_id) || null,
  }));
}

export async function fetchPickListByCode(supabase: SupabaseClient, code: string) {
  const { data, error } = await supabase.from("pick_lists").select("*").eq("code", code).maybeSingle();
  if (error) throw error;
  if (!data) return null;

  const { data: lines, error: linesError } = await supabase
    .from("pick_list_lines")
    .select("*")
    .eq("pick_list_id", data.id)
    .order("sort_order", { ascending: true });
  if (linesError) throw linesError;

  const { data: order } = await supabase
    .from("orders")
    .select("code,client_name")
    .eq("id", data.order_id)
    .maybeSingle();
  const { data: warehouse } = await supabase
    .from("warehouses")
    .select("name")
    .eq("id", data.warehouse_id)
    .maybeSingle();

  return {
    ...(data as PickList),
    lines: (lines || []) as PickListLine[],
    order_code: order?.code || null,
    client_name: order?.client_name || null,
    warehouse_name: warehouse?.name || null,
  };
}

export async function createPickListFromOrder(
  supabase: SupabaseClient,
  input: { orderId: string; createdBy?: string | null; assignedTo?: string | null }
) {
  const order = await fetchOrderById(supabase, input.orderId);
  if (!order) throw new Error("Pedido no encontrado");
  if (order.pick_list_id) throw new Error("Este pedido ya tiene lista de picking");
  if (order.status === "cancelado" || order.status === "entregado") {
    throw new Error("No se puede preparar un pedido en este estado");
  }

  let warehouseId = order.warehouse_id || null;
  if (!warehouseId) {
    warehouseId = await resolveDefaultWarehouseId(supabase);
    if (!warehouseId) {
      throw new Error(
        "No hay almacén activo. Crea o marca uno por defecto en Admin → Almacenes."
      );
    }
    const { error: whError } = await supabase
      .from("orders")
      .update({
        warehouse_id: warehouseId,
        updated_at: new Date().toISOString(),
      })
      .eq("id", order.id);
    if (whError) throw whError;
  }

  const lines = order.lines || [];
  if (!lines.length) throw new Error("El pedido no tiene líneas");

  const code = generatePickCode();
  const { data: pickList, error } = await supabase
    .from("pick_lists")
    .insert({
      code,
      order_id: order.id,
      warehouse_id: warehouseId,
      status: "abierta",
      assigned_to: input.assignedTo || input.createdBy || null,
      created_by: input.createdBy || null,
      updated_at: new Date().toISOString(),
    })
    .select("*")
    .single();
  if (error) throw error;

  const pickLines = lines.map((line, index) => ({
    pick_list_id: pickList.id,
    order_line_id: line.id || null,
    product_id: line.product_id || null,
    presentation_id: line.presentation_id || null,
    product_name: line.product_name,
    brand: line.brand || null,
    presentation_label: line.presentation_label || null,
    qty_requested: Math.max(1, Math.floor(Number(line.quantity) || 1)),
    qty_picked: 0,
    sort_order: line.sort_order ?? index,
  }));

  const { error: linesError } = await supabase.from("pick_list_lines").insert(pickLines);
  if (linesError) throw linesError;

  await supabase
    .from("orders")
    .update({
      pick_list_id: pickList.id,
      updated_at: new Date().toISOString(),
    })
    .eq("id", order.id);

  if (order.status === "borrador" || order.status === "confirmado") {
    await updateOrderStatus(supabase, {
      orderId: order.id,
      fromStatus: order.status,
      toStatus: "en_preparacion",
      changedBy: input.createdBy || null,
      note: `Picking ${code} creado`,
    });
  }

  return pickList as PickList;
}

export async function updatePickLineQty(
  supabase: SupabaseClient,
  lineId: string,
  qtyPicked: number
) {
  const qty = Math.max(0, Math.floor(Number(qtyPicked) || 0));
  const { data: line, error: readError } = await supabase
    .from("pick_list_lines")
    .select("qty_requested, pick_list_id")
    .eq("id", lineId)
    .maybeSingle();
  if (readError) throw readError;
  if (!line) throw new Error("Línea no encontrada");
  if (qty > Number(line.qty_requested)) {
    throw new Error("Lo pickeado no puede superar lo solicitado");
  }

  const { error } = await supabase
    .from("pick_list_lines")
    .update({ qty_picked: qty })
    .eq("id", lineId);
  if (error) throw error;

  await supabase
    .from("pick_lists")
    .update({ status: "en_proceso", updated_at: new Date().toISOString() })
    .eq("id", line.pick_list_id)
    .eq("status", "abierta");
}

export async function completePickList(
  supabase: SupabaseClient,
  input: { pickListId: string; completedBy?: string | null }
) {
  const { data: pickList, error } = await supabase
    .from("pick_lists")
    .select("*")
    .eq("id", input.pickListId)
    .maybeSingle();
  if (error) throw error;
  if (!pickList) throw new Error("Lista de picking no encontrada");
  if (pickList.status === "completada") throw new Error("La lista ya está completada");
  if (pickList.status === "cancelada") throw new Error("La lista está cancelada");

  const { data: lines, error: linesError } = await supabase
    .from("pick_list_lines")
    .select("*")
    .eq("pick_list_id", pickList.id);
  if (linesError) throw linesError;

  const pickLines = (lines || []) as PickListLine[];
  if (!pickLines.length) throw new Error("La lista no tiene líneas");

  const order = await fetchOrderById(supabase, pickList.order_id);
  const clientLabel = order?.client_name?.trim() || "Cliente";
  const orderCode = order?.code || pickList.order_id;

  for (const line of pickLines) {
    const qty = Number(line.qty_picked) || 0;
    if (qty <= 0) continue;
    if (!line.product_id) {
      throw new Error(`La línea "${line.product_name}" no tiene product_id para descontar stock`);
    }
    await applyWarehouseStockDelta(supabase, {
      warehouseId: pickList.warehouse_id,
      productId: line.product_id,
      presentationId: line.presentation_id,
      delta: -qty,
      // reason estable para filtros de inventario; cliente/pedido van en ref.
      reason: "picking_salida",
      createdBy: input.completedBy || null,
      refType: "order",
      refId: orderCode,
    });
  }

  const outboundNote = `Salida inventario → ${clientLabel} (${orderCode})`;
  const { error: completeError } = await supabase
    .from("pick_lists")
    .update({
      status: "completada",
      completed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      notes: [pickList.notes, outboundNote].filter(Boolean).join(" · "),
    })
    .eq("id", pickList.id);
  if (completeError) throw completeError;

  await supabase.from("audit_events").insert({
    actor_id: input.completedBy || null,
    action: "picking_salida",
    entity_type: "pick_list",
    entity_id: pickList.id,
    payload: {
      order_id: pickList.order_id,
      order_code: orderCode,
      client_name: clientLabel,
      customer_id: order?.customer_id || null,
      warehouse_id: pickList.warehouse_id,
      lines: pickLines
        .filter((line) => (Number(line.qty_picked) || 0) > 0)
        .map((line) => ({
          product_id: line.product_id,
          product_name: line.product_name,
          qty: Number(line.qty_picked) || 0,
        })),
    },
  });
  // Si audit_events no está disponible, se ignora (el descuento ya ocurrió).

  if (order && order.status !== "listo_despacho" && order.status !== "en_ruta" && order.status !== "entregado") {
    await updateOrderStatus(supabase, {
      orderId: order.id,
      fromStatus: order.status as OrderStatus,
      toStatus: "listo_despacho",
      changedBy: input.completedBy || null,
      note: `Picking ${pickList.code} completado · salida a ${clientLabel}`,
    });
  }

  return pickList as PickList;
}

export async function fetchOrdersReadyForPicking(supabase: SupabaseClient) {
  const { data, error } = await supabase
    .from("orders")
    .select("id,code,client_name,status,warehouse_id,total_units,pick_list_id,created_at")
    .in("status", ["confirmado", "en_preparacion"])
    .is("pick_list_id", null)
    .order("created_at", { ascending: true })
    .limit(50);
  if (error) throw error;
  return (data || []) as LogisticsOrder[];
}
