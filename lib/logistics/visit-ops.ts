import type { SupabaseClient } from "@supabase/supabase-js";

export type VisitValidationStatus = "pendiente" | "aprobada" | "rechazada";

export const VISIT_VALIDATION_LABELS: Record<VisitValidationStatus, string> = {
  pendiente: "Pendiente",
  aprobada: "Aprobada",
  rechazada: "Rechazada",
};

export type VisitEvidence = {
  id: string;
  visit_id: string;
  storage_path: string;
  content_type: string;
  uploaded_by: string | null;
  created_at: string;
  signed_url?: string | null;
};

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

export async function listVisitEvidences(
  supabase: SupabaseClient,
  visitId: string
) {
  const { data, error } = await supabase
    .from("visit_evidences")
    .select("id,visit_id,storage_path,content_type,uploaded_by,created_at")
    .eq("visit_id", visitId)
    .order("created_at", { ascending: false });
  if (error) throw error;
  const rows = (data || []) as VisitEvidence[];
  const withUrls: VisitEvidence[] = [];
  for (const row of rows) {
    const signed = await supabase.storage
      .from(BUCKET)
      .createSignedUrl(row.storage_path, 3600);
    withUrls.push({
      ...row,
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
