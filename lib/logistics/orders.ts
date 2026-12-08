import type { SupabaseClient } from "@supabase/supabase-js";
import type { StaffRole } from "@/lib/admin-permissions";
import type { QuoteItem } from "@/lib/quote-context";
import type { QuoteRow } from "@/lib/quotes";
import { isLogisticsSchemaMissing } from "@/lib/logistics/warehouses";
import { fetchWarehouses, type Warehouse } from "@/lib/logistics/warehouses";

export { isLogisticsSchemaMissing };

export type OrderStatus =
  | "borrador"
  | "confirmado"
  | "en_preparacion"
  | "listo_despacho"
  | "en_ruta"
  | "entregado"
  | "parcial"
  | "fallido"
  | "cancelado";

export const ORDER_STATUS_LABELS: Record<OrderStatus, string> = {
  borrador: "Borrador",
  confirmado: "Confirmado",
  en_preparacion: "En preparación",
  listo_despacho: "Listo despacho",
  en_ruta: "En ruta",
  entregado: "Entregado",
  parcial: "Parcial",
  fallido: "Fallido",
  cancelado: "Cancelado",
};

export const ORDER_STATUS_FLOW: OrderStatus[] = [
  "borrador",
  "confirmado",
  "en_preparacion",
  "listo_despacho",
  "en_ruta",
  "entregado",
  "parcial",
  "fallido",
  "cancelado",
];

export type OrderLine = {
  id?: string;
  order_id?: string;
  product_id?: string | null;
  presentation_id?: string | null;
  product_name: string;
  brand?: string | null;
  presentation_label?: string | null;
  quantity: number;
  sort_order?: number;
};

export type LogisticsOrder = {
  id: string;
  code: string;
  customer_id?: string | null;
  quote_id?: string | null;
  seller_user_id?: string | null;
  warehouse_id?: string | null;
  pick_list_id?: string | null;
  delivery_route_id?: string | null;
  status: OrderStatus;
  client_name?: string | null;
  phone?: string | null;
  city?: string | null;
  notes?: string | null;
  total_units: number;
  created_at: string;
  updated_at: string;
  lines?: OrderLine[];
  seller_name?: string | null;
  warehouse_name?: string | null;
};

export type OrderStatusEvent = {
  id: string;
  order_id: string;
  from_status?: string | null;
  to_status: string;
  changed_by?: string | null;
  note?: string | null;
  created_at: string;
};

export function generateOrderCode() {
  const d = new Date();
  const stamp = [
    d.getFullYear().toString().slice(-2),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("");
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `PED-${stamp}-${rand}`;
}

function linesFromQuoteItems(items: QuoteItem[]): OrderLine[] {
  return (items || []).map((item, index) => ({
    product_id: item.id || null,
    presentation_id: item.presentationId || null,
    product_name: item.name || "Producto",
    brand: item.brand || null,
    presentation_label: item.presentation || null,
    quantity: Math.max(1, Math.floor(Number(item.quantity) || 1)),
    sort_order: index,
  }));
}

export async function resolveDefaultWarehouseId(supabase: SupabaseClient) {
  try {
    const warehouses = await fetchWarehouses(supabase);
    const preferred =
      warehouses.find((w) => w.is_default && w.is_active) ||
      warehouses.find((w) => w.is_active) ||
      warehouses[0];
    return preferred?.id || null;
  } catch {
    return null;
  }
}

async function insertStatusHistory(
  supabase: SupabaseClient,
  input: {
    orderId: string;
    fromStatus?: string | null;
    toStatus: string;
    changedBy?: string | null;
    note?: string | null;
  }
) {
  await supabase.from("order_status_history").insert({
    order_id: input.orderId,
    from_status: input.fromStatus || null,
    to_status: input.toStatus,
    changed_by: input.changedBy || null,
    note: input.note || null,
  });
}

export async function fetchOrders(
  supabase: SupabaseClient,
  options?: { role?: StaffRole | null; userId?: string | null; status?: OrderStatus | "all" }
) {
  let q = supabase.from("orders").select("*").order("created_at", { ascending: false }).limit(150);
  if (options?.status && options.status !== "all") q = q.eq("status", options.status);
  if (options?.role === "vendor" && options.userId) q = q.eq("seller_user_id", options.userId);

  const { data, error } = await q;
  if (error) throw error;
  const orders = (data || []) as LogisticsOrder[];
  if (orders.length === 0) return orders;

  const sellerIds = [...new Set(orders.map((o) => o.seller_user_id).filter(Boolean))] as string[];
  const warehouseIds = [...new Set(orders.map((o) => o.warehouse_id).filter(Boolean))] as string[];

  const [sellersRes, warehousesRes] = await Promise.all([
    sellerIds.length
      ? supabase.from("users").select("id,name").in("id", sellerIds)
      : Promise.resolve({ data: [] as { id: string; name: string }[] }),
    warehouseIds.length
      ? supabase.from("warehouses").select("id,name").in("id", warehouseIds)
      : Promise.resolve({ data: [] as { id: string; name: string }[] }),
  ]);

  const sellerMap = new Map((sellersRes.data || []).map((s) => [s.id, s.name]));
  const warehouseMap = new Map((warehousesRes.data || []).map((w) => [w.id, w.name]));

  return orders.map((o) => ({
    ...o,
    seller_name: o.seller_user_id ? sellerMap.get(o.seller_user_id) || null : null,
    warehouse_name: o.warehouse_id ? warehouseMap.get(o.warehouse_id) || null : null,
  }));
}

export async function fetchOrderById(supabase: SupabaseClient, id: string) {
  const { data, error } = await supabase.from("orders").select("*").eq("id", id).maybeSingle();
  if (error) throw error;
  if (!data) return null;

  const { data: lines, error: linesError } = await supabase
    .from("order_lines")
    .select("*")
    .eq("order_id", id)
    .order("sort_order", { ascending: true });
  if (linesError) throw linesError;

  return { ...(data as LogisticsOrder), lines: (lines || []) as OrderLine[] };
}

export async function fetchOrderByCode(supabase: SupabaseClient, code: string) {
  const { data, error } = await supabase.from("orders").select("*").eq("code", code).maybeSingle();
  if (error) throw error;
  if (!data) return null;
  return fetchOrderById(supabase, data.id);
}

export async function fetchOrderHistory(supabase: SupabaseClient, orderId: string) {
  const { data, error } = await supabase
    .from("order_status_history")
    .select("*")
    .eq("order_id", orderId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data || []) as OrderStatusEvent[];
}

export async function createOrder(
  supabase: SupabaseClient,
  input: {
    customer_id?: string | null;
    quote_id?: string | null;
    seller_user_id?: string | null;
    warehouse_id?: string | null;
    status?: OrderStatus;
    client_name?: string | null;
    phone?: string | null;
    city?: string | null;
    notes?: string | null;
    lines: OrderLine[];
    changed_by?: string | null;
  }
) {
  if (!input.lines.length) throw new Error("El pedido necesita al menos una línea");

  const warehouse_id = input.warehouse_id || (await resolveDefaultWarehouseId(supabase));
  const total_units = input.lines.reduce((sum, line) => sum + (Number(line.quantity) || 0), 0);
  const status = input.status || "confirmado";
  const code = generateOrderCode();

  const { data: order, error } = await supabase
    .from("orders")
    .insert({
      code,
      customer_id: input.customer_id || null,
      quote_id: input.quote_id || null,
      seller_user_id: input.seller_user_id || null,
      warehouse_id,
      status,
      client_name: input.client_name || null,
      phone: input.phone || null,
      city: input.city || null,
      notes: input.notes || null,
      total_units,
      updated_at: new Date().toISOString(),
    })
    .select("*")
    .single();
  if (error) throw error;

  const lineRows = input.lines.map((line, index) => ({
    order_id: order.id,
    product_id: line.product_id || null,
    presentation_id: line.presentation_id || null,
    product_name: line.product_name,
    brand: line.brand || null,
    presentation_label: line.presentation_label || null,
    quantity: Math.max(1, Math.floor(Number(line.quantity) || 1)),
    sort_order: line.sort_order ?? index,
  }));

  const { error: linesError } = await supabase.from("order_lines").insert(lineRows);
  if (linesError) throw linesError;

  await insertStatusHistory(supabase, {
    orderId: order.id,
    fromStatus: null,
    toStatus: status,
    changedBy: input.changed_by || input.seller_user_id || null,
    note: input.quote_id ? "Creado desde cotización" : "Pedido creado",
  });

  return order as LogisticsOrder;
}

export async function convertQuoteToOrder(
  supabase: SupabaseClient,
  quote: QuoteRow,
  options?: { sellerUserId?: string | null; warehouseId?: string | null }
) {
  if (quote.converted_order_id) {
    throw new Error("Esta cotización ya fue convertida a pedido");
  }

  const items = Array.isArray(quote.items) ? quote.items : [];
  const lines = linesFromQuoteItems(items);
  if (!lines.length) throw new Error("La cotización no tiene ítems para convertir");

  const order = await createOrder(supabase, {
    customer_id: quote.customer_id || null,
    quote_id: quote.id,
    seller_user_id: options?.sellerUserId || null,
    warehouse_id: options?.warehouseId || null,
    status: "confirmado",
    client_name: quote.client_name || null,
    phone: quote.phone || null,
    city: quote.city || null,
    notes: quote.notes || null,
    lines,
    changed_by: options?.sellerUserId || null,
  });

  const { error: quoteError } = await supabase
    .from("quotes")
    .update({
      converted_order_id: order.id,
      status: "cerrada",
      updated_at: new Date().toISOString(),
    })
    .eq("id", quote.id);
  if (quoteError) throw quoteError;

  return order;
}

export async function updateOrderStatus(
  supabase: SupabaseClient,
  input: {
    orderId: string;
    fromStatus: OrderStatus;
    toStatus: OrderStatus;
    changedBy?: string | null;
    note?: string | null;
  }
) {
  const { error } = await supabase
    .from("orders")
    .update({ status: input.toStatus, updated_at: new Date().toISOString() })
    .eq("id", input.orderId);
  if (error) throw error;

  await insertStatusHistory(supabase, {
    orderId: input.orderId,
    fromStatus: input.fromStatus,
    toStatus: input.toStatus,
    changedBy: input.changedBy || null,
    note: input.note || null,
  });
}

export async function listActiveWarehouses(supabase: SupabaseClient): Promise<Warehouse[]> {
  try {
    const rows = await fetchWarehouses(supabase);
    return rows.filter((w) => w.is_active !== false);
  } catch (error) {
    if (isLogisticsSchemaMissing(error as { message?: string })) return [];
    throw error;
  }
}
