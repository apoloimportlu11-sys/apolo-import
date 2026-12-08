import type { SupabaseClient } from "@supabase/supabase-js";
import type { StaffRole } from "@/lib/admin-permissions";
import {
  assignCustomerSeller,
  patchCustomerAdminFields,
  type CrmCustomer,
} from "@/lib/logistics/customers";
import {
  createFieldRoute,
  updateFieldRouteStatus,
  type FieldRoute,
} from "@/lib/logistics/field-routes";

export function zoneKey(value: string) {
  return value
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .trim()
    .replace(/^el\s+/, "");
}

export type ZoneBucket = {
  key: string;
  label: string;
  count: number;
  customerIds: string[];
};

export function groupCustomersByZone(customers: CrmCustomer[]): ZoneBucket[] {
  const buckets = new Map<
    string,
    ZoneBucket & { labels: Map<string, number> }
  >();
  for (const customer of customers) {
    const raw = (customer.zone || "").trim();
    if (!raw) continue;
    const key = zoneKey(raw);
    if (!key) continue;
    const current = buckets.get(key) || {
      key,
      label: raw,
      count: 0,
      customerIds: [],
      labels: new Map<string, number>(),
    };
    current.count += 1;
    current.customerIds.push(customer.id);
    current.labels.set(raw, (current.labels.get(raw) || 0) + 1);
    buckets.set(key, current);
  }
  return [...buckets.values()]
    .map((bucket) => {
      const label =
        [...bucket.labels.entries()].sort(
          (a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "es")
        )[0]?.[0] || bucket.label;
      return {
        key: bucket.key,
        label,
        count: bucket.count,
        customerIds: bucket.customerIds,
      };
    })
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "es"));
}

/**
 * Asigna SOLO los locales elegidos (orden = paradas).
 * No asigna toda la zona: zona geográfica ≠ cartera.
 */
export async function assignSelectedCoverage(
  supabase: SupabaseClient,
  input: {
    sellerUserId: string;
    zoneLabel: string;
    /** Orden de visita */
    customerIds: string[];
    customers: CrmCustomer[];
    routeDate: string;
    createdBy: string;
    role: StaffRole;
    existingRoutes: FieldRoute[];
    addToPortfolio?: boolean;
    onProgress?: (done: number, total: number) => void;
  }
) {
  const orderedIds = [...new Set(input.customerIds.filter(Boolean))];
  if (!orderedIds.length) {
    throw new Error("Elige al menos un establecimiento.");
  }

  const byId = new Map(input.customers.map((c) => [c.id, c]));
  const chosen = orderedIds
    .map((id) => byId.get(id))
    .filter((c): c is CrmCustomer => Boolean(c));
  if (!chosen.length) {
    throw new Error("Los locales elegidos no están disponibles.");
  }

  const addToPortfolio = input.addToPortfolio !== false;
  let done = 0;
  const failures: string[] = [];

  if (addToPortfolio) {
    for (const customer of chosen) {
      try {
        if (!customer.default_seller_id) {
          await patchCustomerAdminFields(supabase, {
            id: customer.id,
            default_seller_id: input.sellerUserId,
            setDefaultSeller: true,
          });
        }
        // Fila en customer_assignments (la app móvil lee solo esto).
        await assignCustomerSeller(
          supabase,
          {
            customerId: customer.id,
            sellerUserId: input.sellerUserId,
            assignedBy: input.createdBy,
            setDefault: false,
          },
          { role: input.role }
        );
        done += 1;
      } catch (caught) {
        const err = caught as { message?: string };
        failures.push(err.message || customer.name || customer.id);
      }
      input.onProgress?.(done, chosen.length);
    }
    if (done === 0) {
      throw new Error(failures[0] || "No se pudo asignar la cartera seleccionada.");
    }
  }

  const created = await createFieldRoute(supabase, {
    routeDate: input.routeDate,
    sellerUserId: input.sellerUserId,
    notes: `Ruta ${input.zoneLabel} · ${chosen.length} paradas`,
    customerIds: chosen.map((c) => c.id),
    createdBy: input.createdBy,
  });

  const previous = input.existingRoutes.filter(
    (route) =>
      route.id !== created.id &&
      route.seller_user_id === input.sellerUserId &&
      (route.status === "planificada" || route.status === "en_curso")
  );
  for (const route of previous) {
    await updateFieldRouteStatus(supabase, route.id, "cancelada");
  }

  return {
    code: created.code,
    assigned: addToPortfolio ? done : 0,
    total: chosen.length,
    failed: failures.length,
  };
}

/** @deprecated Usar assignSelectedCoverage con customerIds explícitos. */
export async function assignZoneCoverage(
  supabase: SupabaseClient,
  input: {
    sellerUserId: string;
    zone: ZoneBucket;
    customers: CrmCustomer[];
    routeDate: string;
    createdBy: string;
    role: StaffRole;
    existingRoutes: FieldRoute[];
    customerIds?: string[];
    onProgress?: (done: number, total: number) => void;
  }
) {
  return assignSelectedCoverage(supabase, {
    sellerUserId: input.sellerUserId,
    zoneLabel: input.zone.label,
    customerIds: input.customerIds?.length
      ? input.customerIds
      : input.zone.customerIds,
    customers: input.customers,
    routeDate: input.routeDate,
    createdBy: input.createdBy,
    role: input.role,
    existingRoutes: input.existingRoutes,
    onProgress: input.onProgress,
  });
}
