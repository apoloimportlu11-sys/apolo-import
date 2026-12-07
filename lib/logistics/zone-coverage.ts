import type { SupabaseClient } from "@supabase/supabase-js";
import type { StaffRole } from "@/lib/admin-permissions";
import {
  assignCustomerSeller,
  patchCustomerAdminFields,
  type CrmCustomer,
} from "@/lib/logistics/customers";
import { createFieldRoute, updateFieldRouteStatus, type FieldRoute } from "@/lib/logistics/field-routes";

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
  const buckets = new Map<string, ZoneBucket & { labels: Map<string, number> }>();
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
      const label = [...bucket.labels.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0], "es"))[0]?.[0] || bucket.label;
      return { key: bucket.key, label, count: bucket.count, customerIds: bucket.customerIds };
    })
    .sort((a, b) => b.count - a.count || a.label.localeCompare(b.label, "es"));
}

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
    onProgress?: (done: number, total: number) => void;
  }
) {
  const chosen = input.customers.filter((customer) => input.zone.customerIds.includes(customer.id));
  if (!chosen.length) throw new Error("Esa zona no tiene establecimientos.");

  let done = 0;
  const pending = chosen.slice();
  const failures: string[] = [];

  async function take() {
    const customer = pending.shift();
    if (!customer) return;
    try {
      if (customer.default_seller_id === input.sellerUserId) {
        done += 1;
      } else if (!customer.default_seller_id) {
        await patchCustomerAdminFields(supabase, {
          id: customer.id,
          default_seller_id: input.sellerUserId,
          setDefaultSeller: true,
        });
        done += 1;
      } else {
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
      }
    } catch (caught) {
      const err = caught as { message?: string };
      failures.push(err.message || customer.name || customer.id);
    }
    input.onProgress?.(done, chosen.length);
    await take();
  }

  await Promise.all(Array.from({ length: Math.min(4, chosen.length) }, () => take()));
  if (done === 0) {
    throw new Error(failures[0] || "No se pudo asignar la cartera de esa zona.");
  }

  const created = await createFieldRoute(supabase, {
    routeDate: input.routeDate,
    sellerUserId: input.sellerUserId,
    notes: `Cobertura ${input.zone.label}`,
    customerIds: chosen.map((customer) => customer.id),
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

  return { code: created.code, assigned: done, total: chosen.length, failed: failures.length };
}
