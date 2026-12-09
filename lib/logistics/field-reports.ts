import type { SupabaseClient } from "@supabase/supabase-js";
import { VISIT_OUTCOME_LABELS, type VisitOutcome } from "@/lib/logistics/customers";
import { haversineMeters } from "@/lib/logistics/geo";
import {
  PRESENCE_RADIUS_METERS,
  deriveVisitPresence,
  type VisitPresenceStatus,
} from "@/lib/logistics/visit-presence";
import { isLogisticsSchemaMissing } from "@/lib/logistics/warehouses";

export type SellerProductivity = {
  id: string;
  name: string;
  orders: number;
  units: number;
  visits: number;
};

export type OutcomeBucket = {
  outcome: string;
  label: string;
  count: number;
};

export type NamedCount = {
  key: string;
  label: string;
  count: number;
};

export type DayCount = {
  day: string;
  label: string;
  count: number;
};

export type FieldReportsBundle = {
  sellers: SellerProductivity[];
  outcomes: OutcomeBucket[];
  visitsBySeller: NamedCount[];
  visitsByZone: NamedCount[];
  visitsByDay: DayCount[];
  validation: NamedCount[];
  presence: NamedCount[];
  photoCompliance: NamedCount[];
  filters: {
    zones: string[];
    sellers: Array<{ id: string; name: string }>;
  };
  geo: {
    establishmentsActive: number;
    withGps: number;
    coveragePct: number | null;
  };
  today: {
    visitsToday: number;
    sellersActiveToday: number;
  };
  meta: {
    visitSample: number;
    radiusMeters: number;
  };
};

const CONFIRMED = new Set([
  "confirmado",
  "en_preparacion",
  "listo_despacho",
  "en_ruta",
  "entregado",
  "parcial",
]);

const emptyBundle = (): FieldReportsBundle => ({
  sellers: [],
  outcomes: [],
  visitsBySeller: [],
  visitsByZone: [],
  visitsByDay: [],
  validation: [],
  presence: [],
  photoCompliance: [],
  filters: { zones: [], sellers: [] },
  geo: { establishmentsActive: 0, withGps: 0, coveragePct: null },
  today: { visitsToday: 0, sellersActiveToday: 0 },
  meta: { visitSample: 0, radiusMeters: PRESENCE_RADIUS_METERS },
});

function sinceIso(days: number) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date.toISOString();
}

function startOfTodayIso() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

function dayKey(iso: string) {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  return d.toISOString().slice(0, 10);
}

function dayLabel(key: string) {
  try {
    return new Intl.DateTimeFormat("es-PE", {
      day: "2-digit",
      month: "short",
    }).format(new Date(`${key}T12:00:00`));
  } catch {
    return key;
  }
}

function isFiniteCoord(lat: unknown, lng: unknown): boolean {
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    !(lat === 0 && lng === 0)
  );
}

function bump(map: Map<string, number>, key: string, by = 1) {
  map.set(key, (map.get(key) || 0) + by);
}

export async function fetchFieldReportsBundle(
  supabase: SupabaseClient,
  options?: {
    days?: number;
    focusSellerId?: string | null;
    zone?: string | null;
  }
): Promise<FieldReportsBundle> {
  const days = options?.days ?? 30;
  const since = sinceIso(days);
  const todayStart = startOfTodayIso();
  const focusSeller = options?.focusSellerId?.trim() || null;
  const zoneFilter = options?.zone?.trim() || null;

  const [staff, orders, visitsPrimary, customers, locations] = await Promise.all([
    supabase
      .from("users")
      .select("id,name,role")
      .in("role", ["vendor", "supervisor", "repartidor"])
      .order("name"),
    supabase
      .from("orders")
      .select("seller_user_id,total_units,status,created_at")
      .gte("created_at", since)
      .limit(3000),
    supabase
      .from("sales_visits")
      .select(
        "id,customer_id,seller_user_id,outcome,visited_at,checkin_lat,checkin_lng,validation_status,evidence_count,presence_override,notes"
      )
      .gte("visited_at", since)
      .limit(3000),
    supabase
      .from("customers")
      .select("id,name,zone,is_active")
      .neq("is_active", false)
      .limit(5000),
    supabase
      .from("customer_locations")
      .select("customer_id,lat,lng,is_primary")
      .not("lat", "is", null)
      .not("lng", "is", null)
      .limit(5000),
  ]);

  for (const res of [staff, orders, customers, locations]) {
    if (res.error) {
      if (isLogisticsSchemaMissing(res.error)) return emptyBundle();
      throw res.error;
    }
  }

  type VisitRow = {
    id: string;
    customer_id: string;
    seller_user_id: string | null;
    outcome: string | null;
    visited_at: string;
    checkin_lat: number | null;
    checkin_lng: number | null;
    validation_status: string | null;
    evidence_count: number | null;
    presence_override?: boolean | null;
    notes?: string | null;
  };

  let visitRows: VisitRow[] = [];
  if (visitsPrimary.error) {
    if (isLogisticsSchemaMissing(visitsPrimary.error)) return emptyBundle();
    if (
      /validation_status|evidence_count|checkin_|presence_override|notes/i.test(
        visitsPrimary.error.message || ""
      )
    ) {
      const fallback = await supabase
        .from("sales_visits")
        .select(
          "id,customer_id,seller_user_id,outcome,visited_at,checkin_lat,checkin_lng,notes"
        )
        .gte("visited_at", since)
        .limit(3000);
      if (fallback.error) {
        if (isLogisticsSchemaMissing(fallback.error)) return emptyBundle();
        throw fallback.error;
      }
      visitRows = (fallback.data || []).map((row) => ({
        ...(row as Omit<
          VisitRow,
          "validation_status" | "evidence_count" | "presence_override"
        >),
        validation_status: "pendiente",
        evidence_count: 0,
        presence_override: false,
      }));
    } else {
      throw visitsPrimary.error;
    }
  } else {
    visitRows = (visitsPrimary.data || []) as VisitRow[];
  }

  const staffRows = staff.data || [];
  const customerRows = customers.data || [];
  const customerById = new Map(
    customerRows.map((c) => [
      String(c.id),
      {
        id: String(c.id),
        zone: (c.zone as string | null)?.trim() || "Sin zona",
        active: c.is_active !== false,
      },
    ])
  );

  const zones = [
    ...new Set(
      customerRows
        .map((c) => (c.zone as string | null)?.trim() || "")
        .filter(Boolean)
    ),
  ].sort((a, b) => a.localeCompare(b, "es"));

  const locBest = new Map<string, { lat: number; lng: number }>();
  for (const loc of locations.data || []) {
    const id = String(loc.customer_id || "");
    const lat = Number(loc.lat);
    const lng = Number(loc.lng);
    if (!id || !isFiniteCoord(lat, lng)) continue;
    if (!locBest.has(id) || loc.is_primary) {
      locBest.set(id, { lat, lng });
    }
  }

  const reports = new Map<string, SellerProductivity>();
  for (const person of staffRows) {
    reports.set(String(person.id), {
      id: String(person.id),
      name: String(person.name || "Sin nombre"),
      orders: 0,
      units: 0,
      visits: 0,
    });
  }

  for (const order of orders.data || []) {
    if (!CONFIRMED.has(String(order.status))) continue;
    const sellerId = order.seller_user_id as string | null;
    if (!sellerId) continue;
    if (focusSeller && sellerId !== focusSeller) continue;
    const current =
      reports.get(sellerId) || {
        id: sellerId,
        name: "Vendedor",
        orders: 0,
        units: 0,
        visits: 0,
      };
    current.orders += 1;
    current.units += Number(order.total_units) || 0;
    reports.set(sellerId, current);
  }

  const outcomeCounts = new Map<string, number>();
  const bySeller = new Map<string, number>();
  const byZone = new Map<string, number>();
  const byDay = new Map<string, number>();
  const byValidation = new Map<string, number>();
  const byPresence = new Map<string, number>();
  const byPhoto = new Map<string, number>();
  const sellersToday = new Set<string>();
  let visitsToday = 0;
  let visitSample = 0;

  for (const visit of visitRows) {
    const sellerId = visit.seller_user_id ? String(visit.seller_user_id) : null;
    const customerId = visit.customer_id ? String(visit.customer_id) : "";
    const customer = customerId ? customerById.get(customerId) : null;
    const zoneName = customer?.zone || "Sin zona";

    if (focusSeller && sellerId !== focusSeller) continue;
    if (zoneFilter && zoneName !== zoneFilter) continue;

    visitSample += 1;

    if (sellerId) {
      const current =
        reports.get(sellerId) || {
          id: sellerId,
          name: "Vendedor",
          orders: 0,
          units: 0,
          visits: 0,
        };
      current.visits += 1;
      reports.set(sellerId, current);
      bump(bySeller, sellerId);
    }

    bump(byZone, zoneName);

    const outcome = String(visit.outcome || "realizada");
    bump(outcomeCounts, outcome);

    const visitedAt = String(visit.visited_at || "");
    const day = dayKey(visitedAt);
    if (day) bump(byDay, day);

    if (visitedAt >= todayStart) {
      visitsToday += 1;
      if (sellerId) sellersToday.add(sellerId);
    }

    const validation = String(visit.validation_status || "pendiente");
    bump(
      byValidation,
      validation === "aprobada" || validation === "rechazada"
        ? validation
        : "pendiente"
    );

    const local = customerId ? locBest.get(customerId) : undefined;
    const checkinLat =
      visit.checkin_lat != null ? Number(visit.checkin_lat) : null;
    const checkinLng =
      visit.checkin_lng != null ? Number(visit.checkin_lng) : null;
    let distanceMeters: number | null = null;
    if (isFiniteCoord(checkinLat, checkinLng) && local) {
      const meters = haversineMeters(
        { lat: checkinLat as number, lng: checkinLng as number },
        local
      );
      distanceMeters = Number.isFinite(meters) ? Math.round(meters) : null;
    }
    const presence = deriveVisitPresence({
      checkinLat,
      checkinLng,
      localLat: local?.lat ?? null,
      localLng: local?.lng ?? null,
      distanceMeters,
      unverifiedOverride: Boolean(visit.presence_override),
      notes: visit.notes,
    });
    bump(byPresence, presence.status);

    const photos = Number(visit.evidence_count) || 0;
    if (photos === 0) bump(byPhoto, "sin_fotos");
    else if (photos < 3) bump(byPhoto, "menos_de_3");
    else bump(byPhoto, "ok_3_plus");
  }

  let sellers = [...reports.values()].sort(
    (a, b) =>
      b.visits - a.visits ||
      b.orders - a.orders ||
      a.name.localeCompare(b.name, "es")
  );
  if (focusSeller) {
    sellers = sellers.filter((s) => s.id === focusSeller);
  }

  const sellerName = (id: string) =>
    reports.get(id)?.name || staffRows.find((s) => String(s.id) === id)?.name || "Vendedor";

  const visitsBySeller: NamedCount[] = [...bySeller.entries()]
    .map(([key, count]) => ({
      key,
      label: String(sellerName(key) || "Vendedor"),
      count,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 12);

  const visitsByZone: NamedCount[] = [...byZone.entries()]
    .map(([key, count]) => ({ key, label: key, count }))
    .sort((a, b) => b.count - a.count);

  const visitsByDay: DayCount[] = [...byDay.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([day, count]) => ({
      day,
      label: dayLabel(day),
      count,
    }));

  const validationLabels: Record<string, string> = {
    pendiente: "Pendiente",
    aprobada: "Aprobada",
    rechazada: "Rechazada",
  };
  const validation: NamedCount[] = ["aprobada", "rechazada", "pendiente"].map(
    (key) => ({
      key,
      label: validationLabels[key],
      count: byValidation.get(key) || 0,
    })
  );

  const presenceLabels: Record<VisitPresenceStatus, string> = {
    en_radio: "GPS verificado",
    fuera_de_radio: "Fuera de radio",
    sin_verificacion: "Sin verificación",
  };
  const presence: NamedCount[] = (
    ["en_radio", "fuera_de_radio", "sin_verificacion"] as VisitPresenceStatus[]
  ).map((key) => ({
    key,
    label: presenceLabels[key],
    count: byPresence.get(key) || 0,
  }));

  const photoCompliance: NamedCount[] = [
    {
      key: "ok_3_plus",
      label: "≥ 3 fotos",
      count: byPhoto.get("ok_3_plus") || 0,
    },
    {
      key: "menos_de_3",
      label: "Menos de 3",
      count: byPhoto.get("menos_de_3") || 0,
    },
    {
      key: "sin_fotos",
      label: "Sin fotos",
      count: byPhoto.get("sin_fotos") || 0,
    },
  ];

  const outcomes: OutcomeBucket[] = [...outcomeCounts.entries()]
    .map(([outcome, count]) => ({
      outcome,
      label: VISIT_OUTCOME_LABELS[outcome as VisitOutcome] || outcome,
      count,
    }))
    .sort((a, b) => b.count - a.count);

  const activeIds = new Set(
    customerRows.map((c) => String(c.id)).filter(Boolean)
  );
  const withGps = new Set<string>();
  for (const [id] of locBest) {
    if (activeIds.has(id)) withGps.add(id);
  }
  const establishmentsActive = activeIds.size;
  const gpsCount = withGps.size;

  return {
    sellers,
    outcomes,
    visitsBySeller,
    visitsByZone,
    visitsByDay,
    validation,
    presence,
    photoCompliance,
    filters: {
      zones,
      sellers: staffRows.map((s) => ({
        id: String(s.id),
        name: String(s.name || "Sin nombre"),
      })),
    },
    geo: {
      establishmentsActive,
      withGps: gpsCount,
      coveragePct:
        establishmentsActive > 0
          ? Math.round((gpsCount / establishmentsActive) * 100)
          : null,
    },
    today: {
      visitsToday,
      sellersActiveToday: sellersToday.size,
    },
    meta: {
      visitSample,
      radiusMeters: PRESENCE_RADIUS_METERS,
    },
  };
}
