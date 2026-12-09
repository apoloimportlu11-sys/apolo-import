import type { SupabaseClient } from "@supabase/supabase-js";
import {
  mapsUrl,
  type SalesVisit,
  type VisitOutcome,
} from "@/lib/logistics/customers";
import { haversineMeters } from "@/lib/logistics/geo";
import {
  deriveVisitPresence,
  notesHasSinVerificacion,
  type VisitPresenceStatus,
} from "@/lib/logistics/visit-presence";

export type VisitValidationStatus = "pendiente" | "aprobada" | "rechazada";

export const VISIT_VALIDATION_LABELS: Record<VisitValidationStatus, string> = {
  pendiente: "Pendiente",
  aprobada: "Aprobada",
  rechazada: "Rechazada",
};

export const STAFF_ROLE_LABELS: Record<string, string> = {
  admin: "Admin",
  supervisor: "Supervisor",
  vendor: "Vendedor",
  repartidor: "Repartidor",
  editor: "Editor",
};

export type VisitAuditSeller = {
  id: string;
  name: string;
  email: string | null;
  role: string | null;
  roleLabel: string;
  /** Foto de carnet/staff — no es selfie de check-in (Task E pendiente). */
  photoUrl: string | null;
};

export type VisitAuditLocal = {
  customerId: string;
  name: string;
  address: string | null;
  city: string | null;
  zone: string | null;
  lat: number | null;
  lng: number | null;
  mapsUrl: string | null;
};

export type VisitAuditDetail = {
  visit: SalesVisit;
  seller: VisitAuditSeller | null;
  local: VisitAuditLocal;
  /** Distancia check-in → local en metros; null si faltan coords. */
  distanceMeters: number | null;
  checkinMapsUrl: string | null;
  checkoutMapsUrl: string | null;
  presenceStatus: VisitPresenceStatus;
  presenceLabel: string;
  presenceRadiusMeters: number;
  presenceNote: string;
};

export type VisitEvidenceKind = "evidencia" | "selfie";

export type VisitEvidence = {
  id: string;
  visit_id: string;
  storage_path: string;
  content_type: string;
  uploaded_by: string | null;
  created_at: string;
  kind?: VisitEvidenceKind | null;
  signed_url?: string | null;
};

export function evidenceKindFromPath(
  path: string,
  kind?: string | null
): VisitEvidenceKind {
  if (kind === "selfie") return "selfie";
  if (/\/selfie-/i.test(path) || /^selfie-/i.test(path)) return "selfie";
  return "evidencia";
}

const BUCKET = "visit-evidences";
const MAX_EVIDENCES = 5;
const MAX_BYTES = 5 * 1024 * 1024;

export async function checkoutSalesVisit(
  supabase: SupabaseClient,
  visitId: string,
  input?: { lat?: number | null; lng?: number | null }
) {
  const { data, error } = await supabase
    .from("sales_visits")
    .update({
      checkout_at: new Date().toISOString(),
      checkout_lat: input?.lat ?? null,
      checkout_lng: input?.lng ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", visitId)
    .select("*")
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("No se pudo registrar el checkout (RLS).");
  return data;
}

export async function validateSalesVisit(
  supabase: SupabaseClient,
  visitId: string,
  input: {
    status: Exclude<VisitValidationStatus, "pendiente">;
    notes?: string | null;
    validatedBy: string;
  }
) {
  const { data, error } = await supabase
    .from("sales_visits")
    .update({
      validation_status: input.status,
      validation_notes: input.notes?.trim() || null,
      validated_by: input.validatedBy,
      validated_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq("id", visitId)
    .select("*")
    .maybeSingle();
  if (error) throw error;
  if (!data) throw new Error("No se pudo validar la visita (RLS).");
  return data;
}

function isFiniteCoord(lat: unknown, lng: unknown): lat is number {
  return (
    typeof lat === "number" &&
    typeof lng === "number" &&
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    !(lat === 0 && lng === 0)
  );
}

/**
 * Detalle de auditoría para `/logistica/visitas/[id]`.
 * Incluye vendedor (rol + foto staff), GPS del local y distancia al check-in.
 */
export async function fetchVisitAuditDetail(
  supabase: SupabaseClient,
  visitId: string,
  options?: { role?: string | null; userId?: string | null }
): Promise<VisitAuditDetail> {
  const id = visitId.trim();
  if (!id) throw new Error("Falta el id de la visita.");

  let { data, error } = await supabase
    .from("sales_visits")
    .select(
      "id,customer_id,seller_user_id,location_id,visited_at,checkin_lat,checkin_lng,checkout_at,checkout_lat,checkout_lng,outcome,notes,validation_status,validated_by,validated_at,validation_notes,field_route_stop_id,evidence_count,presence_override,created_at"
    )
    .eq("id", id)
    .maybeSingle();

  if (error && /presence_override/i.test(error.message || "")) {
    const retry = await supabase
      .from("sales_visits")
      .select(
        "id,customer_id,seller_user_id,location_id,visited_at,checkin_lat,checkin_lng,checkout_at,checkout_lat,checkout_lng,outcome,notes,validation_status,validated_by,validated_at,validation_notes,field_route_stop_id,evidence_count,created_at"
      )
      .eq("id", id)
      .maybeSingle();
    data = retry.data
      ? ({ ...retry.data, presence_override: false } as typeof data)
      : null;
    error = retry.error;
  }

  if (error && /checkout_at|validation_status|evidence_count|field_route_stop/i.test(error.message || "")) {
    const fallback = await supabase
      .from("sales_visits")
      .select(
        "id,customer_id,seller_user_id,location_id,visited_at,checkin_lat,checkin_lng,outcome,notes,created_at"
      )
      .eq("id", id)
      .maybeSingle();
    data = fallback.data
      ? ({
          ...fallback.data,
          checkout_at: null,
          checkout_lat: null,
          checkout_lng: null,
          validation_status: "pendiente",
          validated_by: null,
          validated_at: null,
          validation_notes: null,
          field_route_stop_id: null,
          evidence_count: 0,
        } as typeof data)
      : null;
    error = fallback.error;
  }
  if (error) throw error;
  if (!data) throw new Error("Visita no encontrada.");

  if (
    options?.role === "vendor" &&
    options.userId &&
    String(data.seller_user_id) !== options.userId
  ) {
    throw new Error("No tienes acceso a esta visita.");
  }

  const visit = data as SalesVisit;
  const customerId = String(visit.customer_id);
  const sellerId = String(visit.seller_user_id);

  const [customerRes, locationRes, sellerRes] = await Promise.all([
    supabase
      .from("customers")
      .select("id,name,address,city,zone,phone")
      .eq("id", customerId)
      .maybeSingle(),
    visit.location_id
      ? supabase
          .from("customer_locations")
          .select("id,customer_id,lat,lng,address,city,is_primary")
          .eq("id", visit.location_id)
          .maybeSingle()
      : supabase
          .from("customer_locations")
          .select("id,customer_id,lat,lng,address,city,is_primary")
          .eq("customer_id", customerId)
          .order("is_primary", { ascending: false })
          .limit(1)
          .maybeSingle(),
    supabase
      .from("users")
      .select("id,name,email,role,photo_url")
      .eq("id", sellerId)
      .maybeSingle(),
  ]);

  if (customerRes.error) throw customerRes.error;

  let sellerRow = sellerRes.data;
  if (sellerRes.error) {
    if (/photo_url|schema cache|does not exist/i.test(sellerRes.error.message || "")) {
      const retry = await supabase
        .from("users")
        .select("id,name,email,role")
        .eq("id", sellerId)
        .maybeSingle();
      if (retry.error) {
        if (!/permission|rls|policy|42501|not allowed|forbidden/i.test(retry.error.message || "")) {
          throw retry.error;
        }
        sellerRow = null;
      } else {
        sellerRow = retry.data ? { ...retry.data, photo_url: null } : null;
      }
    } else if (
      /permission|rls|policy|42501|not allowed|forbidden/i.test(sellerRes.error.message || "")
    ) {
      sellerRow = null;
    } else {
      throw sellerRes.error;
    }
  }

  const loc = !locationRes.error ? locationRes.data : null;
  const localLat =
    loc?.lat != null && Number.isFinite(Number(loc.lat)) ? Number(loc.lat) : null;
  const localLng =
    loc?.lng != null && Number.isFinite(Number(loc.lng)) ? Number(loc.lng) : null;

  const customer = customerRes.data;
  const local: VisitAuditLocal = {
    customerId,
    name: customer?.name || "Establecimiento",
    address: (loc?.address as string | null) || customer?.address || null,
    city: (loc?.city as string | null) || customer?.city || null,
    zone: customer?.zone || null,
    lat: localLat,
    lng: localLng,
    mapsUrl:
      isFiniteCoord(localLat, localLng) && localLat != null && localLng != null
        ? mapsUrl(localLat, localLng)
        : null,
  };

  const checkinLat = visit.checkin_lat != null ? Number(visit.checkin_lat) : null;
  const checkinLng = visit.checkin_lng != null ? Number(visit.checkin_lng) : null;
  const checkoutLat =
    visit.checkout_lat != null ? Number(visit.checkout_lat) : null;
  const checkoutLng =
    visit.checkout_lng != null ? Number(visit.checkout_lng) : null;

  let distanceMeters: number | null = null;
  if (
    isFiniteCoord(checkinLat, checkinLng) &&
    isFiniteCoord(localLat, localLng) &&
    checkinLat != null &&
    checkinLng != null &&
    localLat != null &&
    localLng != null
  ) {
    const meters = haversineMeters(
      { lat: checkinLat, lng: checkinLng },
      { lat: localLat, lng: localLng }
    );
    distanceMeters = Number.isFinite(meters) ? Math.round(meters) : null;
  }

  const role = sellerRow?.role ? String(sellerRow.role) : null;
  const seller: VisitAuditSeller | null = sellerRow
    ? {
        id: String(sellerRow.id),
        name: String(sellerRow.name || "Vendedor"),
        email: sellerRow.email ? String(sellerRow.email) : null,
        role,
        roleLabel: role
          ? STAFF_ROLE_LABELS[role] || role
          : "Sin rol",
        photoUrl: sellerRow.photo_url
          ? String(sellerRow.photo_url)
          : null,
      }
    : null;

  visit.customer = customer
    ? {
        id: String(customer.id),
        name: String(customer.name || "Establecimiento"),
        city: customer.city ?? null,
        phone: customer.phone ?? null,
      }
    : null;
  visit.seller = seller
    ? { id: seller.id, name: seller.name, email: seller.email || "" }
    : null;
  visit.outcome = (visit.outcome || "realizada") as VisitOutcome;
  if (!visit.validation_status) visit.validation_status = "pendiente";

  const presenceOverride = Boolean(
    (data as { presence_override?: boolean | null })?.presence_override
  );

  const presence = deriveVisitPresence({
    checkinLat,
    checkinLng,
    localLat,
    localLng,
    distanceMeters,
    unverifiedOverride: presenceOverride,
    notes: visit.notes,
  });

  return {
    visit,
    seller,
    local,
    distanceMeters: presence.distanceMeters,
    checkinMapsUrl: isFiniteCoord(checkinLat, checkinLng)
      ? mapsUrl(checkinLat!, checkinLng!)
      : null,
    checkoutMapsUrl: isFiniteCoord(checkoutLat, checkoutLng)
      ? mapsUrl(checkoutLat!, checkoutLng!)
      : null,
    presenceStatus: presence.status,
    presenceLabel: presence.label,
    presenceRadiusMeters: presence.radiusMeters,
    presenceNote:
      presence.status === "en_radio"
        ? `Check-in dentro de ${presence.radiusMeters} m del local.`
        : presence.status === "fuera_de_radio"
          ? `Check-in a ${presence.distanceMeters} m (umbral ${presence.radiusMeters} m).`
          : presenceOverride || notesHasSinVerificacion(visit.notes)
            ? "El vendedor marcó «Registrar sin verificación»."
            : "Sin GPS de check-in o del local: no se puede verificar presencia.",
  };
}

/** Adjunta presencia/distancia a un listado de visitas (batch de locations). */
export async function attachPresenceToVisits(
  supabase: SupabaseClient,
  visits: SalesVisit[]
): Promise<
  Array<
    SalesVisit & {
      presenceStatus: VisitPresenceStatus;
      presenceLabel: string;
      distanceMeters: number | null;
    }
  >
> {
  if (!visits.length) return [];
  const customerIds = [...new Set(visits.map((v) => String(v.customer_id)))];
  const { data, error } = await supabase
    .from("customer_locations")
    .select("customer_id,lat,lng,is_primary")
    .in("customer_id", customerIds)
    .not("lat", "is", null)
    .not("lng", "is", null)
    .limit(5000);
  if (error && !/customer_locations/i.test(error.message || "")) {
    /* si falla, seguimos sin distancia */
  }
  const best = new Map<string, { lat: number; lng: number }>();
  for (const row of data || []) {
    const id = String(row.customer_id);
    const lat = Number(row.lat);
    const lng = Number(row.lng);
    if (!isFiniteCoord(lat, lng)) continue;
    const current = best.get(id);
    if (!current || row.is_primary) {
      best.set(id, { lat, lng });
    }
  }

  return visits.map((visit) => {
    const local = best.get(String(visit.customer_id));
    const checkinLat =
      visit.checkin_lat != null ? Number(visit.checkin_lat) : null;
    const checkinLng =
      visit.checkin_lng != null ? Number(visit.checkin_lng) : null;
    let distanceMeters: number | null = null;
    if (
      isFiniteCoord(checkinLat, checkinLng) &&
      local &&
      checkinLat != null &&
      checkinLng != null
    ) {
      const meters = haversineMeters(
        { lat: checkinLat, lng: checkinLng },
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
      notes: visit.notes,
      unverifiedOverride: Boolean(
        (visit as { presence_override?: boolean }).presence_override
      ),
    });
    return {
      ...visit,
      presenceStatus: presence.status,
      presenceLabel: presence.label,
      distanceMeters: presence.distanceMeters,
    };
  });
}

export async function listVisitEvidences(
  supabase: SupabaseClient,
  visitId: string
) {
  let { data, error } = await supabase
    .from("visit_evidences")
    .select("id,visit_id,storage_path,content_type,uploaded_by,created_at,kind")
    .eq("visit_id", visitId)
    .order("created_at", { ascending: false });
  if (error && /kind|schema cache|does not exist/i.test(error.message || "")) {
    const fallback = await supabase
      .from("visit_evidences")
      .select("id,visit_id,storage_path,content_type,uploaded_by,created_at")
      .eq("visit_id", visitId)
      .order("created_at", { ascending: false });
    data = (fallback.data || []).map((row) => ({ ...row, kind: null }));
    error = fallback.error;
  }
  if (error) throw error;
  const rows = (data || []) as VisitEvidence[];
  const withUrls: VisitEvidence[] = [];
  for (const row of rows) {
    const signed = await supabase.storage
      .from(BUCKET)
      .createSignedUrl(row.storage_path, 3600);
    withUrls.push({
      ...row,
      kind: evidenceKindFromPath(row.storage_path, row.kind),
      signed_url: signed.data?.signedUrl || null,
    });
  }
  return withUrls;
}

export async function uploadVisitEvidence(
  supabase: SupabaseClient,
  input: {
    visitId: string;
    userId: string;
    file: File;
  }
) {
  if (!input.file.type.startsWith("image/")) {
    throw new Error("Solo se permiten imágenes JPEG, PNG o WebP.");
  }
  if (input.file.size > MAX_BYTES) {
    throw new Error("La imagen no puede superar 5 MB.");
  }

  const existing = await supabase
    .from("visit_evidences")
    .select("id", { count: "exact", head: true })
    .eq("visit_id", input.visitId);
  if ((existing.count || 0) >= MAX_EVIDENCES) {
    throw new Error(`Máximo ${MAX_EVIDENCES} evidencias por visita.`);
  }

  const ext =
    input.file.type === "image/png"
      ? "png"
      : input.file.type === "image/webp"
        ? "webp"
        : "jpg";
  const path = `${input.visitId}/${crypto.randomUUID()}.${ext}`;

  const uploaded = await supabase.storage.from(BUCKET).upload(path, input.file, {
    cacheControl: "3600",
    upsert: false,
    contentType: input.file.type,
  });
  if (uploaded.error) {
    throw new Error(uploaded.error.message || "No se pudo subir la evidencia.");
  }

  const { data, error } = await supabase
    .from("visit_evidences")
    .insert({
      visit_id: input.visitId,
      storage_path: path,
      content_type: input.file.type,
      uploaded_by: input.userId,
    })
    .select("id,visit_id,storage_path,content_type,uploaded_by,created_at")
    .maybeSingle();

  if (error) {
    await supabase.storage.from(BUCKET).remove([path]);
    throw new Error(error.message || "No se pudo registrar la evidencia.");
  }
  if (!data) {
    await supabase.storage.from(BUCKET).remove([path]);
    throw new Error("No se pudo registrar la evidencia (RLS).");
  }
  return data as VisitEvidence;
}

export async function deleteVisitEvidence(
  supabase: SupabaseClient,
  evidence: Pick<VisitEvidence, "id" | "storage_path">
) {
  const { error } = await supabase
    .from("visit_evidences")
    .delete()
    .eq("id", evidence.id);
  if (error) throw error;
  await supabase.storage.from(BUCKET).remove([evidence.storage_path]);
}
