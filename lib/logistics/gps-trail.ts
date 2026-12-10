import type { SupabaseClient } from "@supabase/supabase-js";
import { isLogisticsSchemaMissing } from "@/lib/logistics/warehouses";

export type GpsTrailPoint = {
  id: string;
  userId: string;
  lat: number;
  lng: number;
  accuracyM: number | null;
  recordedAt: string;
  source: string;
};

export type GpsStaffRole = "vendor" | "repartidor" | "supervisor" | "admin" | string;

export type GpsLastPosition = {
  userId: string;
  lat: number;
  lng: number;
  accuracyM: number | null;
  recordedAt: string;
  source: string;
  userName?: string | null;
  userRole?: GpsStaffRole | null;
};

export { isLogisticsSchemaMissing };

/** Colores de campo en vivo: vendedor rojo Apolo, repartidor azul logística. */
export const GPS_ROLE_COLORS = {
  vendor: {
    trail: "#C90012",
    marker: "#C90012",
    ring: "rgba(201,0,18,.22)",
    label: "Vendedor",
    letter: "V",
  },
  repartidor: {
    trail: "#0B3A66",
    marker: "#0B3A66",
    ring: "rgba(11,58,102,.28)",
    label: "Repartidor",
    letter: "R",
  },
  other: {
    trail: "#B45309",
    marker: "#171A20",
    ring: "rgba(23,26,32,.22)",
    label: "Staff",
    letter: "S",
  },
} as const;

export function gpsRoleStyle(role?: string | null) {
  if (role === "repartidor") return GPS_ROLE_COLORS.repartidor;
  if (role === "vendor") return GPS_ROLE_COLORS.vendor;
  return GPS_ROLE_COLORS.other;
}

export function gpsRoleLabel(role?: string | null) {
  if (role === "repartidor") return "Repartidor";
  if (role === "vendor") return "Vendedor";
  if (role === "supervisor") return "Supervisor";
  if (role === "admin") return "Admin";
  return "Staff";
}

/** Señal en vivo: última posición con menos de 15 minutos. */
export const GPS_LIVE_MAX_AGE_MS = 15 * 60 * 1000;

export function isGpsLive(
  recordedAt: string | null | undefined,
  now = Date.now(),
  maxAgeMs = GPS_LIVE_MAX_AGE_MS
) {
  if (!recordedAt) return false;
  const t = new Date(recordedAt).getTime();
  if (!Number.isFinite(t)) return false;
  const age = now - t;
  return age >= 0 && age <= maxAgeMs;
}

export function filterLivePositions(
  positions: GpsLastPosition[],
  now = Date.now()
) {
  return positions.filter((pos) => isGpsLive(pos.recordedAt, now));
}

function startOfLocalDayIso(date = new Date()) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
}

async function fetchUserMeta(
  supabase: SupabaseClient,
  userIds: string[]
): Promise<Map<string, { name: string; role: string }>> {
  const map = new Map<string, { name: string; role: string }>();
  if (!userIds.length) return map;
  const { data: users } = await supabase
    .from("users")
    .select("id,name,role")
    .in("id", userIds);
  for (const user of users || []) {
    map.set(String(user.id), {
      name: String(user.name || ""),
      role: String(user.role || ""),
    });
  }
  return map;
}

export async function fetchGpsTrailToday(
  supabase: SupabaseClient,
  options?: { userId?: string | null; sinceIso?: string; limit?: number }
) {
  const since = options?.sinceIso || startOfLocalDayIso();
  let query = supabase
    .from("gps_pings")
    .select("id,user_id,lat,lng,accuracy_m,recorded_at,source")
    .gte("recorded_at", since)
    .order("recorded_at", { ascending: true })
    .limit(options?.limit ?? 2000);

  if (options?.userId) {
    query = query.eq("user_id", options.userId);
  }

  const { data, error } = await query;
  if (error) return { data: [] as GpsTrailPoint[], error, roleByUser: new Map<string, string>() };

  const points = ((data || []) as Array<{
    id: string;
    user_id: string;
    lat: number;
    lng: number;
    accuracy_m: number | null;
    recorded_at: string;
    source: string;
  }>).map((row) => ({
    id: row.id,
    userId: row.user_id,
    lat: Number(row.lat),
    lng: Number(row.lng),
    accuracyM: row.accuracy_m == null ? null : Number(row.accuracy_m),
    recordedAt: row.recorded_at,
    source: row.source,
  }));

  const meta = await fetchUserMeta(
    supabase,
    [...new Set(points.map((p) => p.userId))]
  );
  const roleByUser = new Map<string, string>();
  for (const [id, info] of meta) roleByUser.set(id, info.role);

  return {
    data: points,
    error: null,
    roleByUser,
  };
}

export async function fetchGpsLastPositions(
  supabase: SupabaseClient,
  options?: { userIds?: string[]; roles?: string[] }
) {
  let query = supabase
    .from("gps_last_positions")
    .select("user_id,lat,lng,accuracy_m,recorded_at,source")
    .order("recorded_at", { ascending: false })
    .limit(200);

  if (options?.userIds?.length) {
    query = query.in("user_id", options.userIds);
  }

  const { data, error } = await query;
  if (error) return { data: [] as GpsLastPosition[], error };

  const rows = (data || []) as Array<{
    user_id: string;
    lat: number;
    lng: number;
    accuracy_m: number | null;
    recorded_at: string;
    source: string;
  }>;
  const userIds = [...new Set(rows.map((r) => r.user_id))];
  const meta = await fetchUserMeta(supabase, userIds);

  let mapped: GpsLastPosition[] = rows.map((row) => {
    const info = meta.get(row.user_id);
    return {
      userId: row.user_id,
      lat: Number(row.lat),
      lng: Number(row.lng),
      accuracyM: row.accuracy_m == null ? null : Number(row.accuracy_m),
      recordedAt: row.recorded_at,
      source: row.source,
      userName: info?.name || null,
      userRole: info?.role || null,
    };
  });

  if (options?.roles?.length) {
    const allowed = new Set(options.roles);
    mapped = mapped.filter((row) => row.userRole && allowed.has(row.userRole));
  }

  return {
    data: mapped,
    error: null,
  };
}

export function groupTrailByUser(points: GpsTrailPoint[]) {
  const map = new Map<string, GpsTrailPoint[]>();
  for (const point of points) {
    const list = map.get(point.userId) || [];
    list.push(point);
    map.set(point.userId, list);
  }
  return map;
}
