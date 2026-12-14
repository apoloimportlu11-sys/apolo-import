import type { SupabaseClient } from '@supabase/supabase-js'
import { markStopVisited } from './fieldRoute.ts'

export type MobileVisit = {
  id: string
  customerId: string
  customerName: string
  outcome: string
  notes: string | null
  visitedAt: string
  checkinLat: number | null
  checkinLng: number | null
  checkoutAt: string | null
  evidenceCount: number
  validationStatus: string | null
}

const OUTCOME_LABEL: Record<string, string> = {
  realizada: 'Realizada',
  interes: 'Con interés',
  pedido: 'Pedido generado',
  no_encontrado: 'No encontrado',
  programada: 'Programada',
  cancelada: 'Cancelada',
}

export function visitOutcomeLabel(code: string) {
  return OUTCOME_LABEL[code] || code
}

function currentPosition() {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return Promise.resolve(null)
  }
  return new Promise<{ lat: number; lng: number } | null>((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (position) =>
        resolve({
          lat: position.coords.latitude,
          lng: position.coords.longitude,
        }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 },
    )
  })
}

function dayStartIso() {
  const d = new Date()
  d.setHours(0, 0, 0, 0)
  return d.toISOString()
}

/**
 * Crea visita con check-in GPS (M2 / F.2).
 * Devuelve el id para checkout y evidencias.
 */
export async function createFieldVisit(
  supabase: SupabaseClient,
  input: {
    sellerId: string
    customerId: string
    outcome: string
    notes: string
    markVisited: boolean
    /** Excepción: registró lejos del local. Requiere SQL 020; si no, va en notes. */
    presenceOverride?: boolean
    /** Ubicación ya verificada (≤ 25 m del local). Si no se da, se lee el GPS ahora. */
    position?: { lat: number; lng: number } | null
    /** Momento real del registro (útil si estaba en cola sin conexión). */
    visitedAt?: string
  },
) {
  const position = input.position ?? (await currentPosition())
  const baseRow = {
    customer_id: input.customerId,
    seller_user_id: input.sellerId,
    outcome: input.outcome,
    notes: input.notes || null,
    visited_at: input.visitedAt || new Date().toISOString(),
    checkin_lat: position?.lat ?? null,
    checkin_lng: position?.lng ?? null,
    validation_status: 'pendiente',
  }

  let { data, error } = await supabase
    .from('sales_visits')
    .insert({
      ...baseRow,
      presence_override: Boolean(input.presenceOverride),
    })
    .select('id')
    .maybeSingle()

  if (error && /presence_override|schema cache|does not exist/i.test(error.message || '')) {
    const fallback = await supabase
      .from('sales_visits')
      .insert(baseRow)
      .select('id')
      .maybeSingle()
    data = fallback.data
    error = fallback.error
  }

  if (error) throw error
  if (!data?.id) throw new Error('No se pudo crear la visita (RLS).')

  if (input.markVisited) {
    await markStopVisited(supabase, input.sellerId, input.customerId)
  }

  return { id: String(data.id), checkin: position }
}

export async function checkoutFieldVisit(
  supabase: SupabaseClient,
  visitId: string,
) {
  const position = await currentPosition()
  const { data, error } = await supabase
    .from('sales_visits')
    .update({
      checkout_at: new Date().toISOString(),
      checkout_lat: position?.lat ?? null,
      checkout_lng: position?.lng ?? null,
      updated_at: new Date().toISOString(),
    })
    .eq('id', visitId)
    .select('id,checkout_at')
    .maybeSingle()
  if (error) throw error
  if (!data) throw new Error('No se pudo registrar el checkout.')
  return data
}

const EVIDENCE_BUCKET = 'visit-evidences'
const MAX_EVIDENCES = 5
const MAX_BYTES = 5 * 1024 * 1024

export class RetryableSyncError extends Error {
  readonly retryable = true
  constructor(message: string) {
    super(message)
    this.name = 'RetryableSyncError'
  }
}

export function isRetryableSyncError(err: unknown): err is RetryableSyncError {
  return (
    err instanceof RetryableSyncError ||
    (err instanceof Error && /network|fetch|Failed to fetch|timeout|offline/i.test(err.message))
  )
}

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms))
}

async function withBackoff<T>(
  fn: () => Promise<T>,
  attempts = 3,
): Promise<T> {
  let last: unknown
  for (let i = 0; i < attempts; i += 1) {
    try {
      return await fn()
    } catch (err) {
      last = err
      if (i === attempts - 1) break
      await sleep(400 * 2 ** i)
    }
  }
  throw last instanceof Error ? last : new Error('Fallo de red')
}

export type VisitEvidenceKind = 'evidencia' | 'selfie'

export async function uploadFieldVisitEvidence(
  supabase: SupabaseClient,
  input: {
    visitId: string
    userId: string
    file: File
    kind?: VisitEvidenceKind
  },
) {
  if (!input.file.type.startsWith('image/')) {
    throw new Error('Solo imágenes JPEG, PNG o WebP.')
  }
  if (input.file.size > MAX_BYTES) {
    throw new Error('La imagen no puede superar 5 MB.')
  }
  const kind: VisitEvidenceKind = input.kind === 'selfie' ? 'selfie' : 'evidencia'

  try {
    return await withBackoff(async () => {
      const existing = await supabase
        .from('visit_evidences')
        .select('id', { count: 'exact', head: true })
        .eq('visit_id', input.visitId)
      if (existing.error) {
        throw new RetryableSyncError(existing.error.message)
      }
      // Selfie + hasta 5 fotos de local
      const limit = kind === 'selfie' ? MAX_EVIDENCES + 1 : MAX_EVIDENCES + 1
      if ((existing.count || 0) >= limit) {
        throw new Error(`Máximo ${MAX_EVIDENCES} fotos del local (+ selfie).`)
      }

      const ext =
        input.file.type === 'image/png'
          ? 'png'
          : input.file.type === 'image/webp'
            ? 'webp'
            : 'jpg'
      const fileName =
        kind === 'selfie'
          ? `selfie-${crypto.randomUUID()}.${ext}`
          : `${crypto.randomUUID()}.${ext}`
      const path = `${input.visitId}/${fileName}`

      const uploaded = await supabase.storage
        .from(EVIDENCE_BUCKET)
        .upload(path, input.file, {
          cacheControl: '3600',
          upsert: false,
          contentType: input.file.type,
        })
      if (uploaded.error) {
        const msg = /bucket|not found/i.test(uploaded.error.message)
          ? 'Falta el bucket visit-evidences (SQL 018b).'
          : uploaded.error.message
        if (/network|fetch|timeout|Failed/i.test(uploaded.error.message)) {
          throw new RetryableSyncError(msg)
        }
        throw new Error(msg)
      }

      let { data, error } = await supabase
        .from('visit_evidences')
        .insert({
          visit_id: input.visitId,
          storage_path: path,
          content_type: input.file.type,
          uploaded_by: input.userId,
          kind,
        })
        .select('id')
        .maybeSingle()

      if (error && /kind|schema cache|does not exist/i.test(error.message || '')) {
        const fallback = await supabase
          .from('visit_evidences')
          .insert({
            visit_id: input.visitId,
            storage_path: path,
            content_type: input.file.type,
            uploaded_by: input.userId,
          })
          .select('id')
          .maybeSingle()
        data = fallback.data
        error = fallback.error
      }

      if (error) {
        await supabase.storage.from(EVIDENCE_BUCKET).remove([path])
        if (/network|fetch|timeout|Failed/i.test(error.message)) {
          throw new RetryableSyncError(error.message)
        }
        throw new Error(error.message || 'No se pudo registrar la evidencia.')
      }
      if (!data) {
        await supabase.storage.from(EVIDENCE_BUCKET).remove([path])
        throw new Error('No se pudo registrar la evidencia (RLS).')
      }
      return data
    })
  } catch (err) {
    if (isRetryableSyncError(err)) throw err
    if (err instanceof Error && /network|fetch|Failed to fetch|timeout/i.test(err.message)) {
      throw new RetryableSyncError(err.message)
    }
    throw err
  }
}

/** Reintenta subir evidencias a una visita ya creada (no duplica la visita). */
export async function uploadVisitEvidencesWithRetry(
  supabase: SupabaseClient,
  input: { visitId: string; userId: string; files: File[] },
) {
  let ok = 0
  let lastError: Error | null = null
  for (const file of input.files.slice(0, MAX_EVIDENCES)) {
    try {
      await uploadFieldVisitEvidence(supabase, {
        visitId: input.visitId,
        userId: input.userId,
        file,
      })
      ok += 1
    } catch (err) {
      lastError = err instanceof Error ? err : new Error('Upload falló')
      if (!isRetryableSyncError(err) && ok === 0) throw lastError
    }
  }
  return { ok, lastError }
}

export async function fetchSellerVisits(
  supabase: SupabaseClient,
  sellerUserId: string,
  options?: { todayOnly?: boolean; limit?: number },
): Promise<MobileVisit[]> {
  let query = supabase
    .from('sales_visits')
    .select(
      'id,customer_id,outcome,notes,visited_at,checkin_lat,checkin_lng,checkout_at,evidence_count,validation_status',
    )
    .eq('seller_user_id', sellerUserId)
    .order('visited_at', { ascending: false })
    .limit(options?.limit ?? 40)

  if (options?.todayOnly) {
    query = query.gte('visited_at', dayStartIso())
  }

  let { data, error } = await query
  if (error && /checkout_at|evidence_count|validation_status/i.test(error.message)) {
    const fallback = await supabase
      .from('sales_visits')
      .select('id,customer_id,outcome,notes,visited_at,checkin_lat,checkin_lng')
      .eq('seller_user_id', sellerUserId)
      .order('visited_at', { ascending: false })
      .limit(options?.limit ?? 40)
    data = (fallback.data || []).map((row) => ({
      ...row,
      checkout_at: null,
      evidence_count: 0,
      validation_status: null,
    })) as typeof data
    error = fallback.error
  }
  if (error) throw error

  const rows = data || []
  if (!rows.length) return []

  const customerIds = [...new Set(rows.map((r) => String(r.customer_id)))]
  const { data: customers } = await supabase
    .from('customers')
    .select('id,name')
    .in('id', customerIds)
  const names = new Map(
    (customers || []).map((c) => [String(c.id), String(c.name || 'Cliente')]),
  )

  return rows.map((row) => ({
    id: String(row.id),
    customerId: String(row.customer_id),
    customerName: names.get(String(row.customer_id)) || 'Cliente',
    outcome: String(row.outcome || ''),
    notes: (row.notes as string | null) || null,
    visitedAt: String(row.visited_at),
    checkinLat: row.checkin_lat != null ? Number(row.checkin_lat) : null,
    checkinLng: row.checkin_lng != null ? Number(row.checkin_lng) : null,
    checkoutAt: row.checkout_at ? String(row.checkout_at) : null,
    evidenceCount: Number(row.evidence_count) || 0,
    validationStatus: row.validation_status
      ? String(row.validation_status)
      : null,
  }))
}
