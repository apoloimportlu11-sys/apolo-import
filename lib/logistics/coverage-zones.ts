import type { SupabaseClient } from "@supabase/supabase-js";
import { isLogisticsSchemaMissing } from "@/lib/logistics/warehouses";

export type CoverageGeoJson = {
  type: "Polygon";
  coordinates: number[][][];
};

export type CoverageZone = {
  id: string;
  name: string;
  description: string | null;
  geojson: CoverageGeoJson;
  team_id: string | null;
  is_active: boolean;
  created_by: string | null;
  created_at?: string;
  updated_at?: string;
};

export type CoverageZoneAssignment = {
  id: string;
  zone_id: string;
  user_id: string;
  assigned_by: string | null;
  created_at?: string;
  user?: {
    id: string;
    name: string;
    email: string;
    role: string;
    is_active: boolean;
    employee_code: string | null;
  } | null;
};

export type CoverageZoneWithAssignments = CoverageZone & {
  assignments: CoverageZoneAssignment[];
};

export { isLogisticsSchemaMissing };

export function ringFromLatLngs(
  points: Array<{ lat: number; lng: number }>
): number[][] {
  if (points.length < 3) {
    throw new Error("El polígono necesita al menos 3 vértices.");
  }
  const ring = points.map((p) => [p.lng, p.lat]);
  const first = ring[0];
  const last = ring[ring.length - 1];
  if (first[0] !== last[0] || first[1] !== last[1]) {
    ring.push([first[0], first[1]]);
  }
  return ring;
}

export function polygonFromLatLngs(
  points: Array<{ lat: number; lng: number }>
): CoverageGeoJson {
  return {
    type: "Polygon",
    coordinates: [ringFromLatLngs(points)],
  };
}

export function latLngsFromGeoJson(
  geojson: CoverageGeoJson | null | undefined
): Array<{ lat: number; lng: number }> {
  const ring = geojson?.coordinates?.[0];
  if (!Array.isArray(ring) || ring.length < 3) return [];
  const pts = ring.map((pair) => ({
    lng: Number(pair[0]),
    lat: Number(pair[1]),
  }));
  if (pts.length >= 2) {
    const a = pts[0];
    const b = pts[pts.length - 1];
    if (a.lat === b.lat && a.lng === b.lng) pts.pop();
  }
  return pts.filter(
    (p) => Number.isFinite(p.lat) && Number.isFinite(p.lng)
  );
}

export async function fetchCoverageZones(supabase: SupabaseClient) {
  const { data, error } = await supabase
    .from("coverage_zones")
    .select(
      "id,name,description,geojson,team_id,is_active,created_by,created_at,updated_at"
    )
    .order("name");
  return { data: (data || []) as CoverageZone[], error };
}

export async function fetchCoverageZoneAssignments(
  supabase: SupabaseClient,
  zoneIds: string[]
) {
  if (!zoneIds.length) {
    return { data: [] as CoverageZoneAssignment[], error: null };
  }
  const { data, error } = await supabase
    .from("coverage_zone_assignments")
    .select(
      "id,zone_id,user_id,assigned_by,created_at,user:users!user_id(id,name,email,role,is_active,employee_code)"
    )
    .in("zone_id", zoneIds)
    .order("created_at");
  return {
    data: (data || []) as unknown as CoverageZoneAssignment[],
    error,
  };
}

export async function fetchCoverageZonesWithAssignments(
  supabase: SupabaseClient
) {
  const zones = await fetchCoverageZones(supabase);
  if (zones.error) {
    return {
      data: [] as CoverageZoneWithAssignments[],
      error: zones.error,
    };
  }
  const assignments = await fetchCoverageZoneAssignments(
    supabase,
    zones.data.map((z) => z.id)
  );
  if (assignments.error) {
    return {
      data: [] as CoverageZoneWithAssignments[],
      error: assignments.error,
    };
  }
  const byZone = new Map<string, CoverageZoneAssignment[]>();
  for (const row of assignments.data) {
    const list = byZone.get(row.zone_id) || [];
    list.push(row);
    byZone.set(row.zone_id, list);
  }
  return {
    data: zones.data.map((zone) => ({
      ...zone,
      assignments: byZone.get(zone.id) || [],
    })),
    error: null,
  };
}

export async function createCoverageZone(
  supabase: SupabaseClient,
  input: {
    name: string;
    description?: string | null;
    geojson: CoverageGeoJson;
    teamId?: string | null;
    createdBy?: string | null;
  }
) {
  const name = input.name.trim();
  if (!name) throw new Error("El nombre de la zona es obligatorio.");
  if (!input.geojson?.coordinates?.[0]?.length) {
    throw new Error("Dibuja un polígono antes de guardar.");
  }
  const { data, error } = await supabase
    .from("coverage_zones")
    .insert({
      name,
      description: input.description?.trim() || null,
      geojson: input.geojson,
      team_id: input.teamId || null,
      created_by: input.createdBy || null,
      is_active: true,
    })
    .select(
      "id,name,description,geojson,team_id,is_active,created_by,created_at,updated_at"
    )
    .single();
  if (error) throw new Error(error.message || "No se pudo crear la zona.");
  return data as CoverageZone;
}

export async function updateCoverageZone(
  supabase: SupabaseClient,
  zoneId: string,
  input: {
    name?: string;
    description?: string | null;
    geojson?: CoverageGeoJson;
    teamId?: string | null;
    is_active?: boolean;
  }
) {
  const patch: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (input.name !== undefined) {
    const name = input.name.trim();
    if (!name) throw new Error("El nombre de la zona es obligatorio.");
    patch.name = name;
  }
  if (input.description !== undefined) {
    patch.description = input.description?.trim() || null;
  }
  if (input.geojson !== undefined) patch.geojson = input.geojson;
  if (input.teamId !== undefined) patch.team_id = input.teamId || null;
  if (input.is_active !== undefined) patch.is_active = input.is_active;

  const { data, error } = await supabase
    .from("coverage_zones")
    .update(patch)
    .eq("id", zoneId)
    .select(
      "id,name,description,geojson,team_id,is_active,created_by,created_at,updated_at"
    )
    .single();
  if (error) throw new Error(error.message || "No se pudo actualizar la zona.");
  return data as CoverageZone;
}

/** Zonas activas asignadas a un vendedor (para filtrar cartera). */
export async function fetchSellerActiveCoverageZones(
  supabase: SupabaseClient,
  sellerUserId: string
): Promise<CoverageZone[]> {
  if (!sellerUserId) return [];
  const { data: assigns, error: assignError } = await supabase
    .from("coverage_zone_assignments")
    .select("zone_id")
    .eq("user_id", sellerUserId);
  if (assignError) {
    if (isLogisticsSchemaMissing(assignError)) return [];
    throw assignError;
  }
  const zoneIds = [
    ...new Set((assigns || []).map((row) => String(row.zone_id)).filter(Boolean)),
  ];
  if (!zoneIds.length) return [];
  const { data: zones, error } = await supabase
    .from("coverage_zones")
    .select(
      "id,name,description,geojson,team_id,is_active,created_by,created_at,updated_at"
    )
    .in("id", zoneIds)
    .eq("is_active", true)
    .order("name");
  if (error) {
    if (isLogisticsSchemaMissing(error)) return [];
    throw error;
  }
  return (zones || []) as CoverageZone[];
}

/**
 * Establecimientos con GPS para orientar el trazado de polígonos.
 * No es cartera: son todos los locales activos con coordenadas.
 */
export type CoverageMapEstablishment = {
  customerId: string;
  name: string;
  zone: string | null;
  lat: number;
  lng: number;
};

export async function fetchCoverageMapEstablishments(
  supabase: SupabaseClient,
  options?: { limit?: number }
): Promise<CoverageMapEstablishment[]> {
  const limit = options?.limit ?? 3000;
  const { data: locations, error: locError } = await supabase
    .from("customer_locations")
    .select("customer_id,lat,lng,is_primary")
    .not("lat", "is", null)
    .not("lng", "is", null)
    .limit(limit);

  if (locError) {
    if (isLogisticsSchemaMissing(locError)) return [];
    throw locError;
  }

  const byCustomer = new Map<string, { lat: number; lng: number }>();
  for (const row of locations || []) {
    const id = String(row.customer_id || "");
    const lat = Number(row.lat);
    const lng = Number(row.lng);
    if (!id || !Number.isFinite(lat) || !Number.isFinite(lng)) continue;
    const current = byCustomer.get(id);
    if (!current || row.is_primary) {
      byCustomer.set(id, { lat, lng });
    }
  }

  const ids = [...byCustomer.keys()];
  if (!ids.length) return [];

  // PostgREST limita IN; lotes de 200
  const customers: Array<{
    id: string;
    name: string | null;
    zone: string | null;
    is_active: boolean | null;
  }> = [];
  for (let i = 0; i < ids.length; i += 200) {
    const chunk = ids.slice(i, i + 200);
    const { data, error } = await supabase
      .from("customers")
      .select("id,name,zone,is_active")
      .in("id", chunk);
    if (error) {
      if (isLogisticsSchemaMissing(error)) return [];
      throw error;
    }
    customers.push(...((data || []) as typeof customers));
  }

  const out: CoverageMapEstablishment[] = [];
  for (const customer of customers) {
    if (customer.is_active === false) continue;
    const geo = byCustomer.get(String(customer.id));
    if (!geo) continue;
    out.push({
      customerId: String(customer.id),
      name: String(customer.name || "Sin nombre"),
      zone: customer.zone ? String(customer.zone) : null,
      lat: geo.lat,
      lng: geo.lng,
    });
  }
  out.sort((a, b) => a.name.localeCompare(b.name, "es"));
  return out;
}

/**
 * Borra la zona de verdad (DELETE). Las filas de
 * `coverage_zone_assignments` caen por ON DELETE CASCADE.
 * No toca `customer_assignments` (cartera).
 */
export async function deleteCoverageZone(
  supabase: SupabaseClient,
  zoneId: string
) {
  const { error } = await supabase
    .from("coverage_zones")
    .delete()
    .eq("id", zoneId);
  if (error) throw new Error(error.message || "No se pudo eliminar la zona.");
}

export async function assignCoverageZoneUser(
  supabase: SupabaseClient,
  input: {
    zoneId: string;
    userId: string;
    assignedBy?: string | null;
  }
) {
  const { data, error } = await supabase
    .from("coverage_zone_assignments")
    .insert({
      zone_id: input.zoneId,
      user_id: input.userId,
      assigned_by: input.assignedBy || null,
    })
    .select("id,zone_id,user_id,assigned_by,created_at")
    .single();
  if (error) {
    if (/duplicate|unique/i.test(error.message)) {
      throw new Error("Esa persona ya está asignada a la zona.");
    }
    throw new Error(error.message || "No se pudo asignar la zona.");
  }
  return data as CoverageZoneAssignment;
}

export async function unassignCoverageZoneUser(
  supabase: SupabaseClient,
  assignmentId: string
) {
  const { error } = await supabase
    .from("coverage_zone_assignments")
    .delete()
    .eq("id", assignmentId);
  if (error) throw new Error(error.message || "No se pudo quitar la asignación.");
}
