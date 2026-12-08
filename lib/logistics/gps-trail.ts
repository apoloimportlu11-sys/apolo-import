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

export type GpsLastPosition = {
  userId: string;
  lat: number;
  lng: number;
  accuracyM: number | null;
  recordedAt: string;
  source: string;
  userName?: string | null;
};

export { isLogisticsSchemaMissing };

function startOfLocalDayIso(date = new Date()) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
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
  if (error) return { data: [] as GpsTrailPoint[], error };

  return {
    data: ((data || []) as Array<{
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
    })),
    error: null,
  };
}

export async function fetchGpsLastPositions(
  supabase: SupabaseClient,
  options?: { userIds?: string[] }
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
  const nameById = new Map<string, string>();
  if (userIds.length) {
    const { data: users } = await supabase
      .from("users")
      .select("id,name")
      .in("id", userIds);
    for (const user of users || []) {
      nameById.set(String(user.id), String(user.name || ""));
    }
  }

  return {
    data: rows.map((row) => ({
      userId: row.user_id,
      lat: Number(row.lat),
      lng: Number(row.lng),
      accuracyM: row.accuracy_m == null ? null : Number(row.accuracy_m),
      recordedAt: row.recorded_at,
      source: row.source,
      userName: nameById.get(row.user_id) || null,
    })),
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
