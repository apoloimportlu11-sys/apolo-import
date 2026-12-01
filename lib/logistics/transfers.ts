import type { SupabaseClient } from "@supabase/supabase-js";
import { applyWarehouseStockDelta } from "@/lib/logistics/stock";
import { isLogisticsSchemaMissing } from "@/lib/logistics/warehouses";

export { isLogisticsSchemaMissing };

export type TransferStatus = "borrador" | "confirmada" | "cancelada";

export const TRANSFER_STATUS_LABELS: Record<TransferStatus, string> = {
  borrador: "Borrador",
  confirmada: "Confirmada",
  cancelada: "Cancelada",
};

export type StockTransferLine = {
  id?: string;
  transfer_id?: string;
  product_id: string;
  presentation_id?: string | null;
  product_name: string;
  quantity: number;
  sort_order?: number;
};

export type StockTransfer = {
  id: string;
  code: string;
  from_warehouse_id: string;
  to_warehouse_id: string;
  status: TransferStatus;
  notes?: string | null;
  created_by?: string | null;
  confirmed_at?: string | null;
  created_at: string;
  updated_at: string;
  lines?: StockTransferLine[];
  from_warehouse_name?: string | null;
  to_warehouse_name?: string | null;
};

function generateTransferCode() {
  const d = new Date();
  const stamp = [
    d.getFullYear().toString().slice(-2),
    String(d.getMonth() + 1).padStart(2, "0"),
    String(d.getDate()).padStart(2, "0"),
  ].join("");
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `TR-${stamp}-${rand}`;
}

export async function fetchTransfers(supabase: SupabaseClient) {
  const { data, error } = await supabase
    .from("stock_transfers")
    .select("*")
    .order("created_at", { ascending: false })
    .limit(80);
  if (error) throw error;
  const rows = (data || []) as StockTransfer[];
  if (!rows.length) return rows;

  const whIds = [
    ...new Set(rows.flatMap((r) => [r.from_warehouse_id, r.to_warehouse_id])),
  ];
  const { data: warehouses } = await supabase.from("warehouses").select("id,name").in("id", whIds);
  const map = new Map((warehouses || []).map((w) => [w.id, w.name]));

  return rows.map((row) => ({
    ...row,
    from_warehouse_name: map.get(row.from_warehouse_id) || null,
    to_warehouse_name: map.get(row.to_warehouse_id) || null,
  }));
}

export async function fetchTransferByCode(supabase: SupabaseClient, code: string) {
  const { data, error } = await supabase
    .from("stock_transfers")
    .select("*")
    .eq("code", code)
    .maybeSingle();
  if (error) throw error;
  if (!data) return null;

  const { data: lines, error: linesError } = await supabase
    .from("stock_transfer_lines")
    .select("*")
    .eq("transfer_id", data.id)
    .order("sort_order", { ascending: true });
  if (linesError) throw linesError;

  const { data: warehouses } = await supabase
    .from("warehouses")
    .select("id,name")
    .in("id", [data.from_warehouse_id, data.to_warehouse_id]);
  const map = new Map((warehouses || []).map((w) => [w.id, w.name]));

  return {
    ...(data as StockTransfer),
    lines: (lines || []) as StockTransferLine[],
    from_warehouse_name: map.get(data.from_warehouse_id) || null,
    to_warehouse_name: map.get(data.to_warehouse_id) || null,
  };
}

export async function createTransfer(
  supabase: SupabaseClient,
  input: {
    fromWarehouseId: string;
    toWarehouseId: string;
    notes?: string | null;
    createdBy?: string | null;
    lines: StockTransferLine[];
  }
) {
  if (input.fromWarehouseId === input.toWarehouseId) {
    throw new Error("Origen y destino deben ser distintos");
  }
  if (!input.lines.length) throw new Error("Agrega al menos una línea");

  const code = generateTransferCode();
  const { data: transfer, error } = await supabase
    .from("stock_transfers")
    .insert({
      code,
      from_warehouse_id: input.fromWarehouseId,
      to_warehouse_id: input.toWarehouseId,
      status: "borrador",
      notes: input.notes || null,
      created_by: input.createdBy || null,
      updated_at: new Date().toISOString(),
    })
    .select("*")
    .single();
  if (error) throw error;

  const rows = input.lines.map((line, index) => ({
    transfer_id: transfer.id,
    product_id: line.product_id,
    presentation_id: line.presentation_id || null,
    product_name: line.product_name,
    quantity: Math.max(1, Math.floor(Number(line.quantity) || 1)),
    sort_order: index,
  }));
  const { error: linesError } = await supabase.from("stock_transfer_lines").insert(rows);
  if (linesError) throw linesError;

  return transfer as StockTransfer;
}

export async function confirmTransfer(
  supabase: SupabaseClient,
  input: { transferId: string; confirmedBy?: string | null }
) {
  const { data: transfer, error } = await supabase
    .from("stock_transfers")
    .select("*")
    .eq("id", input.transferId)
    .maybeSingle();
  if (error) throw error;
  if (!transfer) throw new Error("Transferencia no encontrada");
  if (transfer.status === "confirmada") throw new Error("Ya está confirmada");
  if (transfer.status === "cancelada") throw new Error("Está cancelada");

  const { data: lines, error: linesError } = await supabase
    .from("stock_transfer_lines")
    .select("*")
    .eq("transfer_id", transfer.id);
  if (linesError) throw linesError;

  for (const line of lines || []) {
    const qty = Math.max(1, Math.floor(Number(line.quantity) || 1));
    await applyWarehouseStockDelta(supabase, {
      warehouseId: transfer.from_warehouse_id,
      productId: line.product_id,
      presentationId: line.presentation_id,
      delta: -qty,
      reason: "transferencia_salida",
      createdBy: input.confirmedBy || null,
      refType: "stock_transfer",
      refId: transfer.id,
    });
    await applyWarehouseStockDelta(supabase, {
      warehouseId: transfer.to_warehouse_id,
      productId: line.product_id,
      presentationId: line.presentation_id,
      delta: qty,
      reason: "transferencia_entrada",
      createdBy: input.confirmedBy || null,
      refType: "stock_transfer",
      refId: transfer.id,
    });
  }

  const { error: updateError } = await supabase
    .from("stock_transfers")
    .update({
      status: "confirmada",
      confirmed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", transfer.id);
  if (updateError) throw updateError;

  return transfer as StockTransfer;
}

export async function searchProductsForTransfer(supabase: SupabaseClient, query: string) {
  const q = query.trim();
  if (q.length < 2) return [] as Array<{ id: string; name: string; brand?: string | null; stock: number }>;
  const { data, error } = await supabase
    .from("products")
    .select("id,name,brand,stock")
    .eq("is_active", true)
    .ilike("name", `%${q}%`)
    .order("name")
    .limit(20);
  if (error) throw error;
  return data || [];
}
