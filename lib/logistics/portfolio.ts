import type { SupabaseClient } from "@supabase/supabase-js";
import type { StaffRole } from "@/lib/admin-permissions";
import {
  assignCustomerSeller,
  crmSheetCapabilities,
  patchCustomerAdminFields,
  type CrmCustomer,
} from "@/lib/logistics/customers";
import { isLogisticsSchemaMissing } from "@/lib/logistics/warehouses";

export type PortfolioAssignment = {
  assignmentId: string;
  customerId: string;
  sellerUserId: string;
  isPrimary: boolean;
  assignedAt: string | null;
  customer: CrmCustomer;
};

export type SellerPortfolioSummary = {
  sellerUserId: string;
  count: number;
};

/**
 * Cartera explícita de un vendedor (`customer_assignments` + datos del local).
 * No usa zona geográfica ni listado completo de la cobertura.
 */
export async function fetchSellerPortfolioAssignments(
  supabase: SupabaseClient,
  sellerUserId: string
): Promise<PortfolioAssignment[]> {
  if (!sellerUserId) return [];

  const { data: assigns, error } = await supabase
    .from("customer_assignments")
    .select("id,customer_id,seller_user_id,is_primary,created_at")
    .eq("seller_user_id", sellerUserId)
    .order("created_at", { ascending: false });

  if (error) {
    if (isLogisticsSchemaMissing(error)) return [];
    throw error;
  }

  const rows = assigns || [];
  if (!rows.length) return [];

  const customerIds = [
    ...new Set(rows.map((row) => String(row.customer_id)).filter(Boolean)),
  ];

  const { data: customers, error: customersError } = await supabase
    .from("customers")
    .select(
      "id,name,contact_name,phone,email,city,zone,notes,document_id,address,photo_url,sheet_extra,workbook_id,is_active,default_seller_id,created_at,updated_at"
    )
    .in("id", customerIds);

  if (customersError) {
    if (isLogisticsSchemaMissing(customersError)) return [];
    // Fallback sin photo_url
    if (/photo_url|schema cache|does not exist/i.test(customersError.message)) {
      const retry = await supabase
        .from("customers")
        .select(
          "id,name,contact_name,phone,email,city,zone,notes,document_id,address,sheet_extra,workbook_id,is_active,default_seller_id,created_at,updated_at"
        )
        .in("id", customerIds);
      if (retry.error) throw retry.error;
      const map = new Map(
        (retry.data || []).map((c) => [
          String(c.id),
          { ...(c as CrmCustomer), photo_url: null },
        ])
      );
      return buildPortfolioRows(rows, map);
    }
    throw customersError;
  }

  const map = new Map(
    (customers || []).map((c) => [String(c.id), c as CrmCustomer])
  );

  return buildPortfolioRows(rows, map);
}

function buildPortfolioRows(
  rows: Array<{
    id: unknown;
    customer_id: unknown;
    seller_user_id: unknown;
    is_primary?: unknown;
    created_at?: unknown;
  }>,
  customers: Map<string, CrmCustomer>
): PortfolioAssignment[] {
  const out: PortfolioAssignment[] = [];
  for (const row of rows) {
    const customer = customers.get(String(row.customer_id));
    if (!customer) continue;
    out.push({
      assignmentId: String(row.id),
      customerId: String(row.customer_id),
      sellerUserId: String(row.seller_user_id),
      isPrimary: Boolean(row.is_primary),
      assignedAt: row.created_at ? String(row.created_at) : null,
      customer,
    });
  }
  out.sort((a, b) =>
    a.customer.name.localeCompare(b.customer.name, "es", {
      sensitivity: "base",
    })
  );
  return out;
}

/** Conteos de cartera por vendedor (para listados). */
export async function fetchPortfolioCountsBySeller(
  supabase: SupabaseClient,
  sellerUserIds: string[]
): Promise<SellerPortfolioSummary[]> {
  const ids = [...new Set(sellerUserIds.filter(Boolean))];
  if (!ids.length) return [];

  const { data, error } = await supabase
    .from("customer_assignments")
    .select("seller_user_id,customer_id")
    .in("seller_user_id", ids);

  if (error) {
    if (isLogisticsSchemaMissing(error)) return [];
    throw error;
  }

  const counts = new Map<string, Set<string>>();
  for (const row of data || []) {
    const seller = String(row.seller_user_id || "");
    const customer = String(row.customer_id || "");
    if (!seller || !customer) continue;
    const set = counts.get(seller) || new Set<string>();
    set.add(customer);
    counts.set(seller, set);
  }

  return ids.map((sellerUserId) => ({
    sellerUserId,
    count: counts.get(sellerUserId)?.size || 0,
  }));
}

/**
 * Añade locales a la cartera del vendedor (solo `customer_assignments`).
 * Opcionalmente fija `default_seller_id` si el local aún no tiene principal.
 */
export async function addCustomersToSellerPortfolio(
  supabase: SupabaseClient,
  input: {
    sellerUserId: string;
    customerIds: string[];
    assignedBy?: string | null;
    role: StaffRole;
    setDefaultIfEmpty?: boolean;
  }
): Promise<{ assigned: number; skipped: number; failed: string[] }> {
  const caps = crmSheetCapabilities(input.role);
  if (!caps.canAssignSeller) {
    throw new Error("Solo administradores o supervisores pueden asignar cartera");
  }

  const ids = [...new Set(input.customerIds.filter(Boolean))];
  if (!ids.length) throw new Error("Elige al menos un establecimiento.");

  let assigned = 0;
  let skipped = 0;
  const failed: string[] = [];

  const existing = await fetchSellerPortfolioAssignments(
    supabase,
    input.sellerUserId
  );
  const already = new Set(existing.map((row) => row.customerId));

  for (const customerId of ids) {
    if (already.has(customerId)) {
      skipped += 1;
      continue;
    }
    try {
      if (input.setDefaultIfEmpty !== false) {
        const { data: customer } = await supabase
          .from("customers")
          .select("id,default_seller_id,name")
          .eq("id", customerId)
          .maybeSingle();
        if (customer && !customer.default_seller_id) {
          await patchCustomerAdminFields(supabase, {
            id: customerId,
            default_seller_id: input.sellerUserId,
            setDefaultSeller: true,
          });
        }
      }

      await assignCustomerSeller(
        supabase,
        {
          customerId,
          sellerUserId: input.sellerUserId,
          assignedBy: input.assignedBy || null,
          setDefault: false,
        },
        { role: input.role }
      );
      assigned += 1;
      already.add(customerId);
    } catch (caught) {
      const err = caught as { message?: string };
      failed.push(err.message || customerId);
    }
  }

  if (assigned === 0 && failed.length) {
    throw new Error(failed[0] || "No se pudo asignar la cartera.");
  }

  return { assigned, skipped, failed };
}

/** Quita un local de la cartera del vendedor (no borra el establecimiento). */
export async function removeCustomerFromSellerPortfolio(
  supabase: SupabaseClient,
  input: {
    sellerUserId: string;
    customerId: string;
    role: StaffRole;
  }
) {
  const caps = crmSheetCapabilities(input.role);
  if (!caps.canAssignSeller) {
    throw new Error("Solo administradores o supervisores pueden quitar cartera");
  }

  const { error } = await supabase
    .from("customer_assignments")
    .delete()
    .eq("seller_user_id", input.sellerUserId)
    .eq("customer_id", input.customerId);

  if (error) throw error;
}
