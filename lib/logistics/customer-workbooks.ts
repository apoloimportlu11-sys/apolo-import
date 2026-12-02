import type { SupabaseClient } from "@supabase/supabase-js";
import {
  BUILTIN_COLUMNS,
  DEFAULT_VISIBLE_KEYS,
  type SheetColumn,
} from "@/lib/logistics/customers-sheet";

export const DEFAULT_WORKBOOK_ID = "00000000-0000-4000-8000-000000000001";

export type CustomerWorkbook = {
  id: string;
  name: string;
  description?: string | null;
  custom_columns: Array<{ id: string; key: string; label: string }>;
  visible_ids: string[];
  is_active?: boolean | null;
  created_by?: string | null;
  created_at?: string;
  updated_at?: string;
};

function parseCustomColumns(raw: unknown): Array<{ id: string; key: string; label: string }> {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((item) => {
      const row = item as { id?: string; key?: string; label?: string };
      if (!row?.key || !row?.label) return null;
      return {
        id: row.id || `custom-${row.key}`,
        key: String(row.key),
        label: String(row.label).toUpperCase(),
      };
    })
    .filter(Boolean) as Array<{ id: string; key: string; label: string }>;
}

function parseVisibleIds(raw: unknown): string[] {
  if (!Array.isArray(raw) || raw.length === 0) return [...DEFAULT_VISIBLE_KEYS];
  return raw.map(String);
}

export function workbookToColumns(workbook: CustomerWorkbook): {
  columns: SheetColumn[];
  visibleIds: string[];
} {
  const custom = workbook.custom_columns
    .filter((c) => !BUILTIN_COLUMNS.some((b) => b.key === c.key || b.id === c.id))
    .map((c) => ({
      id: c.id,
      key: c.key,
      label: c.label.toUpperCase(),
      builtin: false as const,
      width: "min-w-[150px]",
    }));
  const columns = [...BUILTIN_COLUMNS, ...custom];
  let visibleIds = workbook.visible_ids.filter((id) => columns.some((c) => c.id === id));
  if (!visibleIds.includes("name")) visibleIds.unshift("name");
  if (!visibleIds.includes("zone")) {
    const docIdx = visibleIds.indexOf("document_id");
    if (docIdx >= 0) visibleIds.splice(docIdx, 0, "zone");
    else visibleIds.push("zone");
  }
  if (visibleIds.length === 0) visibleIds = [...DEFAULT_VISIBLE_KEYS];
  return { columns, visibleIds };
}

export async function fetchCustomerWorkbooks(supabase: SupabaseClient) {
  const { data, error } = await supabase
    .from("customer_workbooks")
    .select("id,name,description,custom_columns,visible_ids,is_active,created_by,created_at,updated_at")
    .eq("is_active", true)
    .order("updated_at", { ascending: false });
  if (error) throw error;

  const rows = (data || []).map((row) => ({
    id: String(row.id),
    name: String(row.name || "Sin nombre"),
    description: row.description,
    custom_columns: parseCustomColumns(row.custom_columns),
    visible_ids: parseVisibleIds(row.visible_ids),
    is_active: row.is_active,
    created_by: row.created_by,
    created_at: row.created_at,
    updated_at: row.updated_at,
  })) as CustomerWorkbook[];

  if (rows.length === 0) {
    const created = await createCustomerWorkbook(supabase, {
      name: "Clientes principal",
      description: "Libro por defecto",
      id: DEFAULT_WORKBOOK_ID,
    });
    return [created];
  }
  return rows;
}

export async function createCustomerWorkbook(
  supabase: SupabaseClient,
  input: {
    name: string;
    description?: string;
    id?: string;
    createdBy?: string | null;
    copyFrom?: CustomerWorkbook | null;
  }
) {
  const name = input.name.trim();
  if (!name) throw new Error("El nombre del libro es obligatorio");

  const payload = {
    ...(input.id ? { id: input.id } : {}),
    name,
    description: input.description?.trim() || null,
    custom_columns: input.copyFrom?.custom_columns || [],
    visible_ids: input.copyFrom?.visible_ids || [...DEFAULT_VISIBLE_KEYS],
    is_active: true,
    created_by: input.createdBy || null,
    updated_at: new Date().toISOString(),
  };

  const { data, error } = await supabase
    .from("customer_workbooks")
    .insert(payload)
    .select("id,name,description,custom_columns,visible_ids,is_active,created_by,created_at,updated_at")
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("No se pudo crear el libro");

  return {
    id: String(data.id),
    name: String(data.name),
    description: data.description,
    custom_columns: parseCustomColumns(data.custom_columns),
    visible_ids: parseVisibleIds(data.visible_ids),
    is_active: data.is_active,
    created_by: data.created_by,
    created_at: data.created_at,
    updated_at: data.updated_at,
  } as CustomerWorkbook;
}

export async function updateCustomerWorkbook(
  supabase: SupabaseClient,
  input: {
    id: string;
    name?: string;
    description?: string | null;
    columns?: SheetColumn[];
    visibleIds?: string[];
  }
) {
  const payload: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (input.name != null) payload.name = input.name.trim();
  if (input.description !== undefined) payload.description = input.description?.trim() || null;
  if (input.columns) {
    payload.custom_columns = input.columns
      .filter((c) => !c.builtin)
      .map((c) => ({ id: c.id, key: c.key, label: c.label }));
  }
  if (input.visibleIds) payload.visible_ids = input.visibleIds;

  const { data, error } = await supabase
    .from("customer_workbooks")
    .update(payload)
    .eq("id", input.id)
    .select("id,name,description,custom_columns,visible_ids,is_active,created_by,created_at,updated_at")
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("Libro no encontrado");

  return {
    id: String(data.id),
    name: String(data.name),
    description: data.description,
    custom_columns: parseCustomColumns(data.custom_columns),
    visible_ids: parseVisibleIds(data.visible_ids),
    is_active: data.is_active,
    created_by: data.created_by,
    created_at: data.created_at,
    updated_at: data.updated_at,
  } as CustomerWorkbook;
}

export async function archiveCustomerWorkbook(supabase: SupabaseClient, id: string) {
  if (id === DEFAULT_WORKBOOK_ID) {
    throw new Error("No se puede archivar el libro principal");
  }
  const { error } = await supabase
    .from("customer_workbooks")
    .update({ is_active: false, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
}
