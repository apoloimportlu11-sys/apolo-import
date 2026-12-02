import type { SupabaseClient } from "@supabase/supabase-js";
import type { StaffRole } from "@/lib/admin-permissions";
import { isLogisticsSchemaMissing } from "@/lib/logistics/warehouses";

export { isLogisticsSchemaMissing };

export type CrmCustomer = {
  id: string;
  name: string;
  contact_name?: string | null;
  phone?: string | null;
  email?: string | null;
  city?: string | null;
  zone?: string | null;
  notes?: string | null;
  document_id?: string | null;
  address?: string | null;
  sheet_extra?: Record<string, string> | null;
  workbook_id?: string | null;
  is_active?: boolean | null;
  default_seller_id?: string | null;
  created_at?: string;
  updated_at?: string;
};

export type CustomerSheetFields = {
  name: string;
  contact_name?: string | null;
  phone?: string | null;
  address?: string | null;
  zone?: string | null;
  document_id?: string | null;
  email?: string | null;
  city?: string | null;
  notes?: string | null;
  sheet_extra?: Record<string, string> | null;
};

export type CustomerLocation = {
  id: string;
  customer_id: string;
  label: string;
  address?: string | null;
  city?: string | null;
  reference_note?: string | null;
  lat?: number | null;
  lng?: number | null;
  is_primary: boolean;
};

export type SellerOption = {
  id: string;
  name: string;
  email: string;
  role: string;
};

export type VisitOutcome =
  | "programada"
  | "realizada"
  | "no_encontrado"
  | "interes"
  | "pedido"
  | "cancelada";

export const VISIT_OUTCOME_LABELS: Record<VisitOutcome, string> = {
  programada: "Programada",
  realizada: "Realizada",
  no_encontrado: "No encontrado",
  interes: "Con interés",
  pedido: "Generó pedido",
  cancelada: "Cancelada",
};

export type SalesVisit = {
  id: string;
  customer_id: string;
  seller_user_id: string;
  location_id?: string | null;
  visited_at: string;
  checkin_lat?: number | null;
  checkin_lng?: number | null;
  outcome: VisitOutcome;
  notes?: string | null;
  created_at?: string;
  customer?: Pick<CrmCustomer, "id" | "name" | "city" | "phone"> | null;
  seller?: Pick<SellerOption, "id" | "name" | "email"> | null;
};

export function mapsUrl(lat: number, lng: number) {
  return `https://www.google.com/maps?q=${lat},${lng}`;
}

export async function fetchSellers(supabase: SupabaseClient) {
  const { data, error } = await supabase
    .from("users")
    .select("id,name,email,role")
    .eq("is_active", true)
    .in("role", ["vendor", "supervisor", "admin"])
    .order("name");
  if (error) throw error;
  return (data || []) as SellerOption[];
}

const CUSTOMER_SELECT =
  "id,name,contact_name,phone,email,city,zone,notes,document_id,address,sheet_extra,workbook_id,is_active,default_seller_id,created_at,updated_at";

export async function fetchCrmCustomers(
  supabase: SupabaseClient,
  options?: {
    role?: StaffRole | null;
    userId?: string | null;
    query?: string;
    limit?: number;
    activeOnly?: boolean;
    workbookId?: string | null;
  }
) {
  let queryBuilder = supabase
    .from("customers")
    .select(CUSTOMER_SELECT)
    .order("name", { ascending: true })
    .limit(options?.limit || 2000);

  if (options?.workbookId) {
    queryBuilder = queryBuilder.eq("workbook_id", options.workbookId);
  }

  const { data, error } = await queryBuilder;
  if (error) throw error;
  let rows = (data || []) as CrmCustomer[];

  if (options?.activeOnly !== false) {
    rows = rows.filter((c) => c.is_active !== false);
  }

  if (options?.role === "vendor" && options.userId) {
    const { data: assigns, error: assignError } = await supabase
      .from("customer_assignments")
      .select("customer_id")
      .eq("seller_user_id", options.userId);
    if (assignError && !isLogisticsSchemaMissing(assignError)) throw assignError;
    const assigned = new Set((assigns || []).map((a) => String(a.customer_id)));
    rows = rows.filter(
      (c) => c.default_seller_id === options.userId || assigned.has(c.id)
    );
  }

  const query = options?.query?.trim().toLowerCase();
  if (query) {
    rows = rows.filter((c) => {
      const blob = [
        c.name,
        c.contact_name,
        c.phone,
        c.email,
        c.city,
        c.zone,
        c.document_id,
        c.address,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return blob.includes(query);
    });
  }

  return rows;
}

export async function upsertCrmCustomer(
  supabase: SupabaseClient,
  input: {
    id?: string;
    name: string;
    contact_name?: string | null;
    phone?: string | null;
    email?: string | null;
    city?: string | null;
    zone?: string | null;
    notes?: string | null;
    document_id?: string | null;
    address?: string | null;
    is_active?: boolean;
    default_seller_id?: string | null;
  }
) {
  const name = input.name.trim();
  if (!name) throw new Error("El nombre del establecimiento es obligatorio");

  const payload = {
    name,
    contact_name: input.contact_name?.trim() || null,
    phone: input.phone?.trim() || null,
    email: input.email?.trim() || null,
    city: input.city?.trim() || null,
    zone: input.zone?.trim() || null,
    notes: input.notes?.trim() || null,
    document_id: input.document_id?.trim() || null,
    address: input.address?.trim() || null,
    is_active: input.is_active !== false,
    default_seller_id: input.default_seller_id || null,
    updated_at: new Date().toISOString(),
  };

  if (input.id) {
    const { data, error } = await supabase
      .from("customers")
      .update(payload)
      .eq("id", input.id)
      .select("*")
      .maybeSingle();
    if (error) throw error;
    return data as CrmCustomer;
  }

  const { data, error } = await supabase.from("customers").insert(payload).select("*").maybeSingle();
  if (error) throw error;
  return data as CrmCustomer;
}

export type SheetUpsertResult = {
  localId?: string;
  customer: CrmCustomer;
};

export type SheetUpsertSkipped = {
  localId?: string;
  name: string;
  reason: string;
  matchedId?: string;
  matchedName?: string;
};

export type SheetUpsertBatchResult = {
  saved: SheetUpsertResult[];
  skipped: SheetUpsertSkipped[];
};

export async function upsertCrmCustomerSheetRows(
  supabase: SupabaseClient,
  rows: Array<CustomerSheetFields & { id?: string; localId?: string }>,
  options?: {
    workbookId?: string | null;
    /** Evita altas duplicadas contra BD y dentro del lote (por defecto true). */
    skipDuplicates?: boolean;
  }
): Promise<SheetUpsertBatchResult> {
  const { splitUniqueAndDuplicates } = await import("@/lib/logistics/customers-sheet");
  const now = new Date().toISOString();
  const workbookId = options?.workbookId || null;
  const skipDuplicates = options?.skipDuplicates !== false;

  const cleaned = rows
    .map((row) => {
      const extra = row.sheet_extra || {};
      const cleanedExtra: Record<string, string> = {};
      Object.entries(extra).forEach(([key, value]) => {
        const v = String(value || "").trim();
        if (v) cleanedExtra[key] = v;
      });
      return {
        localId: row.localId,
        id: row.id,
        name: (row.name || "").trim(),
        contact_name: (row.contact_name || "").trim() || null,
        phone: (row.phone || "").trim() || null,
        address: (row.address || "").trim() || null,
        document_id: (row.document_id || "").trim() || null,
        email: (row.email || "").trim() || null,
        city: (row.city || "").trim() || null,
        zone: (row.zone || "").trim() || null,
        notes: (row.notes || "").trim() || null,
        sheet_extra: cleanedExtra,
        workbook_id: workbookId,
        is_active: true,
        updated_at: now,
      };
    })
    .filter((row) => row.name);

  if (cleaned.length === 0) {
    throw new Error("No hay filas válidas para guardar (falta nombre de establecimiento)");
  }

  const results: SheetUpsertResult[] = [];
  const skipped: SheetUpsertSkipped[] = [];
  const chunkSize = 40;

  // Actualizaciones: se preserva localId ↔ id
  const toUpdate = cleaned.filter((r) => r.id);
  for (let i = 0; i < toUpdate.length; i += chunkSize) {
    const chunk = toUpdate.slice(i, i + chunkSize);
    const payload = chunk.map(({ localId: _localId, ...rest }) => rest);
    const { data, error } = await supabase
      .from("customers")
      .upsert(payload, { onConflict: "id" })
      .select(CUSTOMER_SELECT);
    if (error) throw error;
    const byId = new Map(((data || []) as CrmCustomer[]).map((c) => [c.id, c]));
    chunk.forEach((row) => {
      const customer = row.id ? byId.get(row.id) : undefined;
      if (customer) results.push({ localId: row.localId, customer });
    });
  }

  // Altas con control de duplicados
  let toInsert = cleaned.filter((r) => !r.id);
  if (skipDuplicates && toInsert.length > 0) {
    let existingQuery = supabase
      .from("customers")
      .select(CUSTOMER_SELECT)
      .neq("is_active", false)
      .limit(8000);
    if (workbookId) existingQuery = existingQuery.eq("workbook_id", workbookId);
    const { data: existingData, error: existingError } = await existingQuery;
    if (existingError) throw existingError;

    const existing = ((existingData || []) as CrmCustomer[]).map((c) => ({
      id: c.id,
      name: c.name,
      contact_name: c.contact_name,
      phone: c.phone,
      address: c.address,
      zone: c.zone,
      document_id: c.document_id,
      email: c.email,
      city: c.city,
      notes: c.notes,
      sheet_extra: c.sheet_extra || {},
    }));

    const { unique, duplicates } = splitUniqueAndDuplicates(toInsert, existing);
    duplicates.forEach((dup) => {
      skipped.push({
        localId: dup.row.localId,
        name: dup.row.name || "Sin nombre",
        reason: dup.message,
        matchedId: dup.matchedId,
        matchedName: dup.matchedName,
      });
    });
    toInsert = unique;
  }

  for (let i = 0; i < toInsert.length; i += chunkSize) {
    const chunk = toInsert.slice(i, i + chunkSize);
    const payload = chunk.map(({ localId: _localId, id: _id, ...rest }) => rest);
    const { data, error } = await supabase.from("customers").insert(payload).select(CUSTOMER_SELECT);
    if (error) throw error;
    const inserted = (data || []) as CrmCustomer[];
    chunk.forEach((row, idx) => {
      const customer = inserted[idx];
      if (customer) results.push({ localId: row.localId, customer });
    });
  }

  return { saved: results, skipped };
}

export async function softDeleteCrmCustomer(supabase: SupabaseClient, id: string) {
  const { error } = await supabase
    .from("customers")
    .update({ is_active: false, updated_at: new Date().toISOString() })
    .eq("id", id);
  if (error) throw error;
}

export async function assignCustomerSeller(
  supabase: SupabaseClient,
  input: {
    customerId: string;
    sellerUserId: string;
    assignedBy?: string | null;
    setDefault?: boolean;
  }
) {
  const { error } = await supabase.from("customer_assignments").upsert(
    {
      customer_id: input.customerId,
      seller_user_id: input.sellerUserId,
      is_primary: true,
      assigned_by: input.assignedBy || null,
    },
    { onConflict: "customer_id,seller_user_id" }
  );
  if (error) throw error;

  if (input.setDefault !== false) {
    const { error: defError } = await supabase
      .from("customers")
      .update({
        default_seller_id: input.sellerUserId,
        updated_at: new Date().toISOString(),
      })
      .eq("id", input.customerId);
    if (defError) throw defError;
  }
}

export async function fetchCustomerLocations(supabase: SupabaseClient, customerId: string) {
  const { data, error } = await supabase
    .from("customer_locations")
    .select("*")
    .eq("customer_id", customerId)
    .order("is_primary", { ascending: false })
    .order("created_at", { ascending: false });
  if (error) throw error;
  return (data || []) as CustomerLocation[];
}

export async function upsertCustomerLocation(
  supabase: SupabaseClient,
  input: {
    id?: string;
    customer_id: string;
    label?: string;
    address?: string | null;
    city?: string | null;
    reference_note?: string | null;
    lat?: number | null;
    lng?: number | null;
    is_primary?: boolean;
  }
) {
  if (input.is_primary) {
    await supabase
      .from("customer_locations")
      .update({ is_primary: false, updated_at: new Date().toISOString() })
      .eq("customer_id", input.customer_id)
      .eq("is_primary", true);
  }

  const payload = {
    customer_id: input.customer_id,
    label: input.label?.trim() || "Principal",
    address: input.address?.trim() || null,
    city: input.city?.trim() || null,
    reference_note: input.reference_note?.trim() || null,
    lat: input.lat ?? null,
    lng: input.lng ?? null,
    is_primary: Boolean(input.is_primary),
    updated_at: new Date().toISOString(),
  };

  if (input.id) {
    const { data, error } = await supabase
      .from("customer_locations")
      .update(payload)
      .eq("id", input.id)
      .select("*")
      .maybeSingle();
    if (error) throw error;
    return data as CustomerLocation;
  }

  const { data, error } = await supabase
    .from("customer_locations")
    .insert(payload)
    .select("*")
    .maybeSingle();
  if (error) throw error;
  return data as CustomerLocation;
}

export async function fetchSalesVisits(
  supabase: SupabaseClient,
  options?: { role?: StaffRole | null; userId?: string | null; limit?: number }
) {
  let q = supabase
    .from("sales_visits")
    .select(
      "id,customer_id,seller_user_id,location_id,visited_at,checkin_lat,checkin_lng,outcome,notes,created_at"
    )
    .order("visited_at", { ascending: false })
    .limit(options?.limit || 100);

  if (options?.role === "vendor" && options.userId) {
    q = q.eq("seller_user_id", options.userId);
  }

  const { data, error } = await q;
  if (error) throw error;
  const visits = (data || []) as SalesVisit[];
  if (visits.length === 0) return visits;

  const customerIds = [...new Set(visits.map((v) => v.customer_id))];
  const sellerIds = [...new Set(visits.map((v) => v.seller_user_id))];

  const [{ data: customers }, { data: sellers }] = await Promise.all([
    supabase.from("customers").select("id,name,city,phone").in("id", customerIds),
    supabase.from("users").select("id,name,email").in("id", sellerIds),
  ]);

  const customerMap = new Map((customers || []).map((c) => [c.id, c]));
  const sellerMap = new Map((sellers || []).map((s) => [s.id, s]));

  return visits.map((v) => ({
    ...v,
    customer: customerMap.get(v.customer_id) || null,
    seller: sellerMap.get(v.seller_user_id) || null,
  }));
}

export async function createSalesVisit(
  supabase: SupabaseClient,
  input: {
    customer_id: string;
    seller_user_id: string;
    location_id?: string | null;
    visited_at?: string;
    checkin_lat?: number | null;
    checkin_lng?: number | null;
    outcome?: VisitOutcome;
    notes?: string | null;
  }
) {
  const { data, error } = await supabase
    .from("sales_visits")
    .insert({
      customer_id: input.customer_id,
      seller_user_id: input.seller_user_id,
      location_id: input.location_id || null,
      visited_at: input.visited_at || new Date().toISOString(),
      checkin_lat: input.checkin_lat ?? null,
      checkin_lng: input.checkin_lng ?? null,
      outcome: input.outcome || "realizada",
      notes: input.notes?.trim() || null,
      updated_at: new Date().toISOString(),
    })
    .select("*")
    .maybeSingle();
  if (error) throw error;
  return data as SalesVisit;
}

export function readBrowserPosition(): Promise<{ lat: number; lng: number }> {
  return new Promise((resolve, reject) => {
    if (typeof navigator === "undefined" || !navigator.geolocation) {
      reject(new Error("Geolocalización no disponible en este dispositivo"));
      return;
    }
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude });
      },
      () => reject(new Error("No se pudo obtener la ubicación. Revisa permisos del navegador.")),
      { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 }
    );
  });
}
