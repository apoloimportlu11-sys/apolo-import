import type { SupabaseClient } from "@supabase/supabase-js";
import type { StaffRole } from "@/lib/admin-permissions";
import {
  VISIT_OUTCOME_LABELS,
  fetchCrmCustomers,
  fetchSalesVisits,
  mapsUrl,
  sheetExtraToStringMap,
  type CrmCustomer,
  type CustomerLocation,
  type SalesVisit,
  type VisitOutcome,
} from "@/lib/logistics/customers";
import { isLogisticsSchemaMissing } from "@/lib/logistics/warehouses";
import {
  isValidMapCoord,
  parseGeoPrecisionNote,
  type GeoPrecision,
} from "@/lib/logistics/map-geo";

export { VISIT_OUTCOME_LABELS, isLogisticsSchemaMissing, mapsUrl };
export type { CrmCustomer, CustomerLocation, SalesVisit, VisitOutcome };
export type { GeoPrecision };

export type FieldReadScope = {
  role?: StaffRole | null;
  userId?: string | null;
};

/** Señal visual en mapa / listados: alta reciente, venta, o normal. */
export type FieldEstablishmentSignal = "nuevo" | "venta" | "normal";

export type FieldMapPoint = {
  locationId: string;
  customerId: string;
  customerName: string;
  label: string;
  address?: string | null;
  city?: string | null;
  zone?: string | null;
  lat: number;
  lng: number;
  isPrimary: boolean;
  mapsUrl: string;
  geoPrecision: GeoPrecision;
  photoUrl?: string | null;
  referencePhotoUrl?: string | null;
  signal: FieldEstablishmentSignal;
  createdAt?: string | null;
};

export type SellerRankRow = {
  sellerId: string;
  sellerName: string;
  visits: number;
  completed: number;
};

export type FieldVisitCheckinPin = {
  visitId: string;
  customerId: string;
  customerName: string;
  lat: number;
  lng: number;
  outcome: VisitOutcome;
  outcomeLabel: string;
  visitedAt: string;
};

export type FieldDashboardStats = {
  establishmentsTotal: number;
  establishmentsWithGeo: number;
  locationsMapped: number;
  visitsTotal: number;
  visitsLast7Days: number;
  visitsToday: number;
  visitsProgrammed: number;
  visitsCompleted: number;
  visitsPending: number;
  visitsFailed: number;
  sellersInSample: number;
  geoCoveragePct: number | null;
  visitsByOutcome: Array<{ outcome: VisitOutcome; label: string; count: number }>;
  sellerRanking: SellerRankRow[];
  recentVisits: SalesVisit[];
  mapPoints: FieldMapPoint[];
  visitCheckins: FieldVisitCheckinPin[];
  portfolioEmpty: boolean;
  schemaMissing: boolean;
};

const COMPLETED_OUTCOMES: VisitOutcome[] = ["realizada", "pedido", "interes"];
const FAILED_OUTCOMES: VisitOutcome[] = ["no_encontrado", "cancelada"];
const PENDING_OUTCOMES: VisitOutcome[] = ["programada"];

function isValidCoord(lat: unknown, lng: unknown): lat is number {
  return isValidMapCoord(lat, lng);
}

function startOfTodayIso() {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

function daysAgoIso(days: number) {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  d.setDate(d.getDate() - (days - 1));
  return d.toISOString();
}

function msDaysAgo(days: number) {
  return Date.now() - days * 86_400_000;
}

export function customerReferencePhotoUrl(
  customer: Pick<CrmCustomer, "sheet_extra"> | null | undefined
): string | null {
  const extra = sheetExtraToStringMap(customer?.sheet_extra || null);
  return extra.photo_referencia?.trim() || null;
}

export function resolveEstablishmentSignal(
  customer: Pick<CrmCustomer, "id" | "created_at" | "sheet_extra">,
  recentOrderCustomerIds: Set<string>
): FieldEstablishmentSignal {
  if (recentOrderCustomerIds.has(customer.id)) return "venta";
  const createdMs = customer.created_at
    ? new Date(customer.created_at).getTime()
    : 0;
  if (!Number.isFinite(createdMs) || createdMs <= 0) return "normal";
  const extra = sheetExtraToStringMap(customer.sheet_extra || null);
  const fromMobile = extra.alta_origen === "movil_campo";
  // Alta de calle (móvil): ventana 14 días. Resto: solo 48 h (evita pintar toda la cartera importada).
  if (fromMobile && createdMs >= msDaysAgo(14)) return "nuevo";
  if (!fromMobile && createdMs >= msDaysAgo(2)) return "nuevo";
  return "normal";
}

export function fieldSignalLabel(signal: FieldEstablishmentSignal) {
  if (signal === "nuevo") return "Nuevo";
  if (signal === "venta") return "Venta";
  return "Cartera";
}

async function fetchRecentOrderCustomerIds(
  supabase: SupabaseClient,
  customerIds: string[],
  days = 7
) {
  const ids = new Set<string>();
  if (!customerIds.length) return ids;
  const since = daysAgoIso(days);
  for (let i = 0; i < customerIds.length; i += 80) {
    const slice = customerIds.slice(i, i + 80);
    const { data, error } = await supabase
      .from("orders")
      .select("customer_id")
      .in("customer_id", slice)
      .gte("created_at", since)
      .limit(500);
    if (error) {
      if (isLogisticsSchemaMissing(error)) return ids;
      // Sin permiso de pedidos: listado sigue sin señal "venta"
      break;
    }
    for (const row of data || []) {
      if (row.customer_id) ids.add(String(row.customer_id));
    }
  }
  return ids;
}

/** Solo SELECT: establecimientos visibles según rol (reutiliza fetchCrmCustomers). */
export async function fetchFieldEstablishments(
  supabase: SupabaseClient,
  scope: FieldReadScope,
  options?: { query?: string; limit?: number }
) {
  return fetchCrmCustomers(supabase, {
    role: scope.role,
    userId: scope.userId,
    query: options?.query,
    limit: options?.limit ?? 2000,
    activeOnly: true,
  });
}

/** Solo SELECT: historial de visitas (reutiliza fetchSalesVisits). */
export async function fetchFieldVisits(
  supabase: SupabaseClient,
  scope: FieldReadScope,
  options?: { limit?: number }
) {
  return fetchSalesVisits(supabase, {
    role: scope.role,
    userId: scope.userId,
    limit: options?.limit ?? 200,
  });
}

function mapPointsFromRows(
  rows: Array<Record<string, unknown>>,
  establishments: CrmCustomer[],
  recentOrderCustomerIds: Set<string> = new Set()
): FieldMapPoint[] {
  const allowedIds = new Set(establishments.map((c) => c.id));
  const byId = new Map(establishments.map((c) => [c.id, c]));
  if (allowedIds.size === 0) return [];

  const points: FieldMapPoint[] = [];
  for (const row of rows) {
    const customerId = String(row.customer_id);
    if (!allowedIds.has(customerId)) continue;
    const lat = Number(row.lat);
    const lng = Number(row.lng);
    if (!isValidCoord(lat, lng)) continue;
    const customer = byId.get(customerId);
    const rowCity = (row.city as string | null) ?? null;
    const signal = customer
      ? resolveEstablishmentSignal(customer, recentOrderCustomerIds)
      : "normal";
    points.push({
      locationId: String(row.id),
      customerId,
      customerName: customer?.name || "Establecimiento",
      label: String(row.label || "Principal"),
      address: (row.address as string | null) ?? customer?.address ?? null,
      city: rowCity || customer?.city || null,
      zone: customer?.zone ?? null,
      lat,
      lng,
      isPrimary: Boolean(row.is_primary),
      mapsUrl: mapsUrl(lat, lng),
      geoPrecision: parseGeoPrecisionNote(
        (row.reference_note as string | null) ?? null
      ),
      photoUrl: customer?.photo_url?.trim() || null,
      referencePhotoUrl: customerReferencePhotoUrl(customer),
      signal,
      createdAt: customer?.created_at ?? null,
    });
  }

  points.sort((a, b) => {
    const rank = (s: FieldEstablishmentSignal) =>
      s === "venta" ? 0 : s === "nuevo" ? 1 : 2;
    const dr = rank(a.signal) - rank(b.signal);
    if (dr !== 0) return dr;
    return a.customerName.localeCompare(b.customerName, "es");
  });
  return points;
}

async function selectCustomerLocations(
  supabase: SupabaseClient,
  limit = 3000
) {
  const { data, error } = await supabase
    .from("customer_locations")
    .select("id,customer_id,label,address,city,lat,lng,is_primary,reference_note")
    .not("lat", "is", null)
    .not("lng", "is", null)
    .limit(limit);

  if (error) {
    if (isLogisticsSchemaMissing(error)) return [] as Array<Record<string, unknown>>;
    throw error;
  }
  return (data || []) as Array<Record<string, unknown>>;
}

/**
 * Solo SELECT sobre customer_locations.
 * Descarta filas sin coordenadas válidas. Aplica cartera del vendedor en cliente.
 */
export async function fetchFieldMapPoints(
  supabase: SupabaseClient,
  scope: FieldReadScope,
  options?: { limit?: number; establishments?: CrmCustomer[] }
): Promise<FieldMapPoint[]> {
  const establishments =
    options?.establishments ??
    (await fetchFieldEstablishments(supabase, scope));
  const [rows, recentOrders] = await Promise.all([
    selectCustomerLocations(supabase, options?.limit ?? 3000),
    fetchRecentOrderCustomerIds(
      supabase,
      establishments.map((row) => row.id)
    ),
  ]);
  return mapPointsFromRows(rows, establishments, recentOrders);
}

/** Check-ins GPS de visitas (capa auxiliar en el mapa). */
export async function fetchFieldVisitCheckins(
  supabase: SupabaseClient,
  scope: FieldReadScope,
  options?: { limit?: number; visits?: SalesVisit[] }
): Promise<FieldVisitCheckinPin[]> {
  const visits =
    options?.visits ??
    (await fetchFieldVisits(supabase, scope, {
      limit: options?.limit ?? 200,
    }));

  const pins: FieldVisitCheckinPin[] = [];
  for (const visit of visits) {
    const lat = Number(visit.checkin_lat);
    const lng = Number(visit.checkin_lng);
    if (!isValidCoord(lat, lng)) continue;
    pins.push({
      visitId: visit.id,
      customerId: visit.customer_id,
      customerName: visit.customer?.name || "Visita",
      lat,
      lng,
      outcome: visit.outcome,
      outcomeLabel: VISIT_OUTCOME_LABELS[visit.outcome] || visit.outcome,
      visitedAt: visit.visited_at,
    });
  }
  return pins;
}

/** Indicadores derivados solo de lecturas existentes. */
export async function fetchFieldDashboardStats(
  supabase: SupabaseClient,
  scope: FieldReadScope
): Promise<FieldDashboardStats> {
  let schemaMissing = false;
  let establishments: CrmCustomer[] = [];
  let visits: SalesVisit[] = [];
  let mapPoints: FieldMapPoint[] = [];
  let visitCheckins: FieldVisitCheckinPin[] = [];

  try {
    const [nextEstablishments, nextVisits] = await Promise.all([
      fetchFieldEstablishments(supabase, scope),
      fetchFieldVisits(supabase, scope, { limit: 500 }),
    ]);
    establishments = nextEstablishments;
    visits = nextVisits;
    mapPoints = await fetchFieldMapPoints(supabase, scope, {
      establishments: nextEstablishments,
    });
    visitCheckins = await fetchFieldVisitCheckins(supabase, scope, {
      visits: nextVisits,
    });
  } catch (e: unknown) {
    const err = e as { message?: string };
    if (isLogisticsSchemaMissing(err)) {
      schemaMissing = true;
    } else {
      throw e;
    }
  }

  const today = startOfTodayIso();
  const week = daysAgoIso(7);
  const byOutcome = new Map<VisitOutcome, number>();

  for (const visit of visits) {
    const key = visit.outcome;
    byOutcome.set(key, (byOutcome.get(key) || 0) + 1);
  }

  const visitsByOutcome = (
    Object.keys(VISIT_OUTCOME_LABELS) as VisitOutcome[]
  )
    .map((outcome) => ({
      outcome,
      label: VISIT_OUTCOME_LABELS[outcome],
      count: byOutcome.get(outcome) || 0,
    }))
    .filter((row) => row.count > 0);

  const geoCustomerIds = new Set(mapPoints.map((p) => p.customerId));
  const visitsProgrammed = byOutcome.get("programada") || 0;
  const visitsCompleted = COMPLETED_OUTCOMES.reduce(
    (sum, key) => sum + (byOutcome.get(key) || 0),
    0
  );
  const visitsPending = PENDING_OUTCOMES.reduce(
    (sum, key) => sum + (byOutcome.get(key) || 0),
    0
  );
  const visitsFailed = FAILED_OUTCOMES.reduce(
    (sum, key) => sum + (byOutcome.get(key) || 0),
    0
  );

  const sellerMap = new Map<string, SellerRankRow>();
  for (const visit of visits) {
    const id = visit.seller_user_id;
    const current = sellerMap.get(id) || {
      sellerId: id,
      sellerName: visit.seller?.name || visit.seller?.email || "Vendedor",
      visits: 0,
      completed: 0,
    };
    current.visits += 1;
    if (COMPLETED_OUTCOMES.includes(visit.outcome)) current.completed += 1;
    if (visit.seller?.name) current.sellerName = visit.seller.name;
    sellerMap.set(id, current);
  }

  const sellerRanking = [...sellerMap.values()]
    .sort((a, b) => b.visits - a.visits || b.completed - a.completed)
    .slice(0, 8);

  const geoCoveragePct =
    establishments.length > 0
      ? Math.round((geoCustomerIds.size / establishments.length) * 1000) / 10
      : null;

  return {
    establishmentsTotal: establishments.length,
    establishmentsWithGeo: geoCustomerIds.size,
    locationsMapped: mapPoints.length,
    visitsTotal: visits.length,
    visitsLast7Days: visits.filter((v) => v.visited_at >= week).length,
    visitsToday: visits.filter((v) => v.visited_at >= today).length,
    visitsProgrammed,
    visitsCompleted,
    visitsPending,
    visitsFailed,
    sellersInSample: sellerMap.size,
    geoCoveragePct,
    visitsByOutcome,
    sellerRanking,
    recentVisits: visits.slice(0, 8),
    mapPoints,
    visitCheckins,
    portfolioEmpty:
      scope.role === "vendor" && establishments.length === 0 && !schemaMissing,
    schemaMissing,
  };
}

export type EstablishmentListItem = CrmCustomer & {
  hasGeo: boolean;
  primaryLat?: number | null;
  primaryLng?: number | null;
  photoUrl?: string | null;
  referencePhotoUrl?: string | null;
  signal: FieldEstablishmentSignal;
};

/** Une establecimientos con geo, fotos y señal (nuevo / venta). */
export async function fetchFieldEstablishmentsWithGeo(
  supabase: SupabaseClient,
  scope: FieldReadScope,
  options?: { query?: string }
): Promise<EstablishmentListItem[]> {
  const establishments = await fetchFieldEstablishments(supabase, scope, {
    query: options?.query,
  });
  const mapPoints = await fetchFieldMapPoints(supabase, scope, {
    establishments,
  });

  const primaryByCustomer = new Map<string, FieldMapPoint>();
  for (const point of mapPoints) {
    const prev = primaryByCustomer.get(point.customerId);
    if (!prev || (point.isPrimary && !prev.isPrimary)) {
      primaryByCustomer.set(point.customerId, point);
    }
  }

  // Locales sin GPS aún no están en mapPoints: recalcular señal solo para ellos.
  const needSignal = establishments
    .filter((row) => !primaryByCustomer.has(row.id))
    .map((row) => row.id);
  const recentOrders = needSignal.length
    ? await fetchRecentOrderCustomerIds(supabase, needSignal)
    : new Set<string>();

  const rows = establishments.map((row) => {
    const geo = primaryByCustomer.get(row.id);
    return {
      ...row,
      hasGeo: Boolean(geo),
      primaryLat: geo?.lat ?? null,
      primaryLng: geo?.lng ?? null,
      photoUrl: row.photo_url?.trim() || geo?.photoUrl || null,
      referencePhotoUrl:
        customerReferencePhotoUrl(row) || geo?.referencePhotoUrl || null,
      signal: geo?.signal ?? resolveEstablishmentSignal(row, recentOrders),
    };
  });

  rows.sort((a, b) => {
    const rank = (s: FieldEstablishmentSignal) =>
      s === "venta" ? 0 : s === "nuevo" ? 1 : 2;
    const dr = rank(a.signal) - rank(b.signal);
    if (dr !== 0) return dr;
    return a.name.localeCompare(b.name, "es");
  });
  return rows;
}
