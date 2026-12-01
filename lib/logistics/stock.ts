import type { SupabaseClient } from "@supabase/supabase-js";

/**
 * Ajusta warehouse_stock y refleja el delta en products / presentaciones + inventory_movements.
 * Dual-write: mantiene catálogo legacy alineado con la suma de almacenes a nivel producto.
 */
export async function applyWarehouseStockDelta(
  supabase: SupabaseClient,
  input: {
    warehouseId: string;
    productId: string;
    presentationId?: string | null;
    delta: number;
    reason: string;
    createdBy?: string | null;
    refType?: string | null;
    refId?: string | null;
  }
) {
  const delta = Math.trunc(Number(input.delta) || 0);
  if (!input.productId || delta === 0) return;

  const presentationId = input.presentationId || null;

  let stockQuery = supabase
    .from("warehouse_stock")
    .select("id, qty, qty_reserved")
    .eq("warehouse_id", input.warehouseId)
    .eq("product_id", input.productId);

  stockQuery = presentationId
    ? stockQuery.eq("presentation_id", presentationId)
    : stockQuery.is("presentation_id", null);

  const { data: existing, error: readError } = await stockQuery.maybeSingle();
  if (readError) throw readError;

  const prevQty = Number(existing?.qty) || 0;
  const nextQty = prevQty + delta;
  if (nextQty < 0) {
    throw new Error(
      `Stock insuficiente en almacén para ${input.productId} (disponible ${prevQty}, delta ${delta})`
    );
  }

  if (existing?.id) {
    const { error } = await supabase
      .from("warehouse_stock")
      .update({ qty: nextQty, updated_at: new Date().toISOString() })
      .eq("id", existing.id);
    if (error) throw error;
  } else {
    if (delta < 0) {
      throw new Error(`Sin registro de stock en almacén para ${input.productId}`);
    }
    const { error } = await supabase.from("warehouse_stock").insert({
      warehouse_id: input.warehouseId,
      product_id: input.productId,
      presentation_id: presentationId,
      qty: nextQty,
      qty_reserved: 0,
      updated_at: new Date().toISOString(),
    });
    if (error) throw error;
  }

  // Reflejar en stock legacy (producto / presentación)
  if (presentationId) {
    const { data: presentation, error: pRead } = await supabase
      .from("product_presentations")
      .select("stock")
      .eq("id", presentationId)
      .maybeSingle();
    if (pRead) throw pRead;
    const nextPresentation = Math.max(0, (Number(presentation?.stock) || 0) + delta);
    const { error: pWrite } = await supabase
      .from("product_presentations")
      .update({ stock: nextPresentation, updated_at: new Date().toISOString() })
      .eq("id", presentationId);
    if (pWrite) throw pWrite;

    const { data: siblings, error: siblingsError } = await supabase
      .from("product_presentations")
      .select("stock, is_active")
      .eq("product_id", input.productId);
    if (siblingsError) throw siblingsError;
    const productStock = (siblings || [])
      .filter((row) => row.is_active !== false)
      .reduce((sum, row) => sum + (Number(row.stock) || 0), 0);
    const { error: productWrite } = await supabase
      .from("products")
      .update({ stock: productStock, updated_at: new Date().toISOString() })
      .eq("id", input.productId);
    if (productWrite) throw productWrite;
  } else {
    const { data: product, error: productRead } = await supabase
      .from("products")
      .select("stock")
      .eq("id", input.productId)
      .maybeSingle();
    if (productRead) throw productRead;
    const nextProduct = Math.max(0, (Number(product?.stock) || 0) + delta);
    const { error: productWrite } = await supabase
      .from("products")
      .update({ stock: nextProduct, updated_at: new Date().toISOString() })
      .eq("id", input.productId);
    if (productWrite) throw productWrite;
  }

  const movement: Record<string, unknown> = {
    product_id: input.productId,
    delta,
    reason: input.reason,
    created_by: input.createdBy || null,
    warehouse_id: input.warehouseId,
    ref_type: input.refType || null,
    ref_id: input.refId || null,
  };
  if (presentationId) movement.presentation_id = presentationId;

  const { error: moveError } = await supabase.from("inventory_movements").insert(movement);
  if (moveError) {
    if (presentationId && /presentation_id|schema cache|does not exist/i.test(moveError.message)) {
      const { presentation_id: _ignored, ...legacy } = movement;
      const retry = await supabase.from("inventory_movements").insert(legacy);
      if (retry.error) throw retry.error;
      return;
    }
    if (/warehouse_id|ref_type|ref_id|schema cache|does not exist/i.test(moveError.message)) {
      const legacy = {
        product_id: input.productId,
        delta,
        reason: input.reason,
        created_by: input.createdBy || null,
        ...(presentationId ? { presentation_id: presentationId } : {}),
      };
      const retry = await supabase.from("inventory_movements").insert(legacy);
      if (retry.error) throw retry.error;
      return;
    }
    throw moveError;
  }
}
