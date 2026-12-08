import type { SupabaseClient } from "@supabase/supabase-js";

export type Warehouse = {
  id: string;
  code: string;
  name: string;
  address?: string | null;
  city?: string | null;
  is_active: boolean;
  is_default: boolean;
  sort_order: number;
  notes?: string | null;
  created_at?: string;
  updated_at?: string;
};

export type WarehouseStockRow = {
  id: string;
  warehouse_id: string;
  product_id: string;
  presentation_id?: string | null;
  qty: number;
  qty_reserved: number;
  updated_at?: string;
};

export type WarehouseWithStats = Warehouse & {
  sku_count: number;
  units_on_hand: number;
};

// No usar solo "relation": PostgREST dice "relationship" en embeds ambiguos (PGRST201).
const MISSING_TABLE =
  /schema cache|PGRST205|does not exist|Could not find the table|relation \"[^\"]+\" does not exist/i;

export function isLogisticsSchemaMissing(error: { message?: string } | null | undefined) {
  return Boolean(error?.message && MISSING_TABLE.test(error.message));
}

export async function fetchWarehouses(supabase: SupabaseClient) {
  const { data, error } = await supabase
    .from("warehouses")
    .select("*")
    .order("sort_order", { ascending: true })
    .order("name", { ascending: true });

  if (error) throw error;
  return (data || []) as Warehouse[];
}

export async function fetchWarehouseStockSummary(
  supabase: SupabaseClient,
  warehouseIds: string[]
) {
  if (warehouseIds.length === 0) return {} as Record<string, { sku_count: number; units_on_hand: number }>;

  const { data, error } = await supabase
    .from("warehouse_stock")
    .select("warehouse_id, qty, presentation_id")
    .in("warehouse_id", warehouseIds)
    .is("presentation_id", null);

  if (error) throw error;

  const summary: Record<string, { sku_count: number; units_on_hand: number }> = {};
  for (const id of warehouseIds) {
    summary[id] = { sku_count: 0, units_on_hand: 0 };
  }
  for (const row of data || []) {
    const id = String(row.warehouse_id);
    if (!summary[id]) summary[id] = { sku_count: 0, units_on_hand: 0 };
    summary[id].sku_count += 1;
    summary[id].units_on_hand += Number(row.qty) || 0;
  }
  return summary;
}

export async function fetchWarehousesWithStats(supabase: SupabaseClient): Promise<WarehouseWithStats[]> {
  const warehouses = await fetchWarehouses(supabase);
  const summary = await fetchWarehouseStockSummary(
    supabase,
    warehouses.map((w) => w.id)
  );
  return warehouses.map((w) => ({
    ...w,
    sku_count: summary[w.id]?.sku_count || 0,
    units_on_hand: summary[w.id]?.units_on_hand || 0,
  }));
}

export async function upsertWarehouse(
  supabase: SupabaseClient,
  input: {
    id?: string;
    code: string;
    name: string;
    address?: string | null;
    city?: string | null;
    is_active?: boolean;
    is_default?: boolean;
    sort_order?: number;
    notes?: string | null;
  }
) {
  const code = input.code.trim().toUpperCase();
  const name = input.name.trim();
  if (!code || !name) throw new Error("Código y nombre son obligatorios");

  if (input.is_default) {
    await supabase.from("warehouses").update({ is_default: false, updated_at: new Date().toISOString() }).eq("is_default", true);
  }

  const payload = {
    code,
    name,
    address: input.address?.trim() || null,
    city: input.city?.trim() || null,
    is_active: input.is_active !== false,
    is_default: Boolean(input.is_default),
    sort_order: Number.isFinite(input.sort_order) ? Number(input.sort_order) : 0,
    notes: input.notes?.trim() || null,
    updated_at: new Date().toISOString(),
  };

  if (input.id) {
    const { data, error } = await supabase
      .from("warehouses")
      .update(payload)
      .eq("id", input.id)
      .select("*")
      .maybeSingle();
    if (error) throw error;
    return data as Warehouse;
  }

  const { data, error } = await supabase.from("warehouses").insert(payload).select("*").maybeSingle();
  if (error) throw error;
  return data as Warehouse;
}

export async function setWarehouseActive(
  supabase: SupabaseClient,
  id: string,
  isActive: boolean
) {
  const { error } = await supabase
    .from("warehouses")
    .update({ is_active: isActive, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
}
