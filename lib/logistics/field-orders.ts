import type { SupabaseClient } from "@supabase/supabase-js";
import { isLogisticsSchemaMissing } from "@/lib/logistics/warehouses";

/** Marcador en `orders.notes` para pedidos creados desde la app de campo. */
export const FIELD_ORDER_MARKER = "[movil_campo]";

export type FieldOrderLineSummary = {
  productName: string;
  brand: string | null;
  presentationLabel: string | null;
  quantity: number;
};

export type FieldOrderFeedItem = {
  id: string;
  code: string;
  customerId: string | null;
  clientName: string;
  sellerUserId: string | null;
  sellerName: string | null;
  status: string;
  totalUnits: number;
  notes: string | null;
  createdAt: string;
  lines: FieldOrderLineSummary[];
  productSummary: string;
};

function daysAgoIso(days: number) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - (days - 1));
  return d.toISOString();
}

function isFieldOrderNotes(notes: string | null | undefined) {
  const raw = (notes || "").toLowerCase();
  return (
    raw.includes("[movil_campo]") ||
    raw.includes("origen:movil_campo") ||
    raw.includes("registrado en la app")
  );
}

function summarizeLines(lines: FieldOrderLineSummary[]) {
  if (!lines.length) return "Sin líneas";
  return lines
    .map((line) => {
      const name = [line.brand, line.productName].filter(Boolean).join(" ");
      const pack = line.presentationLabel ? ` · ${line.presentationLabel}` : "";
      return `${line.quantity}× ${name}${pack}`;
    })
    .join(" · ");
}

/**
 * Pedidos recientes de campo (móvil) para el hub `/logistica`.
 * Filtra por marcador en notes; si no hay marcados, muestra confirmados con seller (fallback).
 */
export async function fetchFieldOrdersFeed(
  supabase: SupabaseClient,
  options?: { days?: number; limit?: number }
): Promise<FieldOrderFeedItem[]> {
  const days = options?.days ?? 7;
  const limit = options?.limit ?? 40;
  const since = daysAgoIso(days);

  const { data, error } = await supabase
    .from("orders")
    .select(
      "id,code,customer_id,client_name,seller_user_id,status,total_units,notes,created_at"
    )
    .gte("created_at", since)
    .order("created_at", { ascending: false })
    .limit(120);

  if (error) {
    if (isLogisticsSchemaMissing(error)) return [];
    throw error;
  }

  const rows = data || [];
  const tagged = rows.filter((row) => isFieldOrderNotes(row.notes as string | null));
  const pool = tagged.length
    ? tagged
    : rows.filter(
        (row) =>
          Boolean(row.seller_user_id) &&
          String(row.status || "") !== "borrador" &&
          String(row.status || "") !== "cancelado"
      );

  const sliced = pool.slice(0, limit);
  if (!sliced.length) return [];

  const orderIds = sliced.map((row) => String(row.id));
  const sellerIds = [
    ...new Set(
      sliced
        .map((row) => row.seller_user_id as string | null)
        .filter((id): id is string => Boolean(id))
    ),
  ];

  const [{ data: lines }, { data: sellers }] = await Promise.all([
    supabase
      .from("order_lines")
      .select(
        "order_id,product_name,brand,presentation_label,quantity,sort_order"
      )
      .in("order_id", orderIds)
      .order("sort_order", { ascending: true }),
    sellerIds.length
      ? supabase.from("users").select("id,name").in("id", sellerIds)
      : Promise.resolve({ data: [] as Array<{ id: string; name: string | null }> }),
  ]);

  const linesByOrder = new Map<string, FieldOrderLineSummary[]>();
  for (const line of lines || []) {
    const orderId = String(line.order_id);
    const list = linesByOrder.get(orderId) || [];
    list.push({
      productName: String(line.product_name || "Producto"),
      brand: (line.brand as string | null) || null,
      presentationLabel: (line.presentation_label as string | null) || null,
      quantity: Number(line.quantity) || 0,
    });
    linesByOrder.set(orderId, list);
  }

  const sellerName = new Map<string, string>();
  for (const row of sellers || []) {
    sellerName.set(String(row.id), String(row.name || "Vendedor"));
  }

  return sliced.map((row) => {
    const id = String(row.id);
    const orderLines = linesByOrder.get(id) || [];
    return {
      id,
      code: String(row.code),
      customerId: row.customer_id ? String(row.customer_id) : null,
      clientName: String(row.client_name || "Establecimiento"),
      sellerUserId: row.seller_user_id ? String(row.seller_user_id) : null,
      sellerName: row.seller_user_id
        ? sellerName.get(String(row.seller_user_id)) || null
        : null,
      status: String(row.status || ""),
      totalUnits: Number(row.total_units) || 0,
      notes: (row.notes as string | null) || null,
      createdAt: String(row.created_at),
      lines: orderLines,
      productSummary: summarizeLines(orderLines),
    };
  });
}

export type CustomerFieldProductRow = {
  orderId: string;
  orderCode: string;
  createdAt: string;
  sellerName: string | null;
  productName: string;
  brand: string | null;
  presentationLabel: string | null;
  quantity: number;
};

/** Productos pedidos por vendedores para un establecimiento (ficha logística). */
export async function fetchCustomerFieldProducts(
  supabase: SupabaseClient,
  customerId: string,
  options?: { limit?: number }
): Promise<CustomerFieldProductRow[]> {
  if (!customerId) return [];
  const { data: orders, error } = await supabase
    .from("orders")
    .select("id,code,seller_user_id,created_at,status")
    .eq("customer_id", customerId)
    .neq("status", "cancelado")
    .order("created_at", { ascending: false })
    .limit(options?.limit ?? 30);
  if (error) {
    if (isLogisticsSchemaMissing(error)) return [];
    throw error;
  }
  const list = orders || [];
  if (!list.length) return [];

  const orderIds = list.map((row) => String(row.id));
  const sellerIds = [
    ...new Set(
      list
        .map((row) => row.seller_user_id as string | null)
        .filter((id): id is string => Boolean(id))
    ),
  ];

  const [{ data: lines }, { data: sellers }] = await Promise.all([
    supabase
      .from("order_lines")
      .select(
        "order_id,product_name,brand,presentation_label,quantity,sort_order"
      )
      .in("order_id", orderIds)
      .order("sort_order", { ascending: true }),
    sellerIds.length
      ? supabase.from("users").select("id,name").in("id", sellerIds)
      : Promise.resolve({ data: [] as Array<{ id: string; name: string | null }> }),
  ]);

  const sellerName = new Map<string, string>();
  for (const row of sellers || []) {
    sellerName.set(String(row.id), String(row.name || "Vendedor"));
  }
  const orderMeta = new Map(
    list.map((row) => [
      String(row.id),
      {
        code: String(row.code),
        createdAt: String(row.created_at),
        sellerName: row.seller_user_id
          ? sellerName.get(String(row.seller_user_id)) || null
          : null,
      },
    ])
  );

  const rows: CustomerFieldProductRow[] = [];
  for (const line of lines || []) {
    const meta = orderMeta.get(String(line.order_id));
    if (!meta) continue;
    rows.push({
      orderId: String(line.order_id),
      orderCode: meta.code,
      createdAt: meta.createdAt,
      sellerName: meta.sellerName,
      productName: String(line.product_name || "Producto"),
      brand: (line.brand as string | null) || null,
      presentationLabel: (line.presentation_label as string | null) || null,
      quantity: Number(line.quantity) || 0,
    });
  }
  return rows;
}
