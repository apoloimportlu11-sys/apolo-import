import type { SupabaseClient } from '@supabase/supabase-js'
import { haversineMeters } from './geo.ts'

export async function fileToJpeg(file: File) {
  const bitmap = await createImageBitmap(file)
  const max = 1400
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height))
  const width = Math.max(1, Math.round(bitmap.width * scale))
  const height = Math.max(1, Math.round(bitmap.height * scale))
  const canvas = document.createElement('canvas')
  canvas.width = width
  canvas.height = height
  const ctx = canvas.getContext('2d')
  if (!ctx) throw new Error('No se pudo preparar la foto.')
  ctx.drawImage(bitmap, 0, 0, width, height)
  bitmap.close()
  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/jpeg', 0.86))
  if (!blob) throw new Error('No se pudo preparar la foto.')
  return blob
}

const OUTCOME: Record<string, string> = {
  Realizada: 'realizada',
  'Con interés': 'interes',
  'Pedido generado': 'pedido',
  'No encontrado': 'no_encontrado',
  Programada: 'programada',
  Cancelada: 'cancelada',
}

export function visitOutcomeCode(label: string) {
  return OUTCOME[label] || 'realizada'
}

export async function uploadCustomerPhoto(
  supabase: SupabaseClient,
  customerId: string,
  file: File,
  fileName = 'foto.jpg',
) {
  const blob = await fileToJpeg(file)
  const safeName = fileName.replace(/[^\w.-]+/g, '-') || 'foto.jpg'
  const path = `${customerId}/${safeName}`
  const uploaded = await supabase.storage.from('customer-photos').upload(path, blob, {
    upsert: true,
    contentType: 'image/jpeg',
    cacheControl: '3600',
  })
  if (uploaded.error) {
    const detail = uploaded.error.message || ''
    throw new Error(
      /bucket|not found|schema/i.test(detail)
        ? 'Falta ejecutar logistica/sql/015_field_pilot.sql en Supabase.'
        : detail || 'No se pudo subir la foto.',
    )
  }
  const { data } = supabase.storage.from('customer-photos').getPublicUrl(path)
  return `${data.publicUrl}?v=${Date.now()}`
}

/**
 * ¿Ya existe un local registrado a ≤ `radiusMeters` de este punto?
 * Evita duplicados. Si la consulta falla (permisos/red) no bloquea: devuelve null.
 */
export async function findNearbyEstablishment(
  supabase: SupabaseClient,
  lat: number,
  lng: number,
  radiusMeters: number,
  excludeCustomerId?: string | null,
): Promise<{ customerId: string; name: string; distanceMeters: number } | null> {
  const dLat = (radiusMeters * 1.6) / 111320
  const dLng = dLat / Math.max(0.2, Math.cos((lat * Math.PI) / 180))
  const { data, error } = await supabase
    .from('customer_locations')
    .select('customer_id,lat,lng')
    .gte('lat', lat - dLat)
    .lte('lat', lat + dLat)
    .gte('lng', lng - dLng)
    .lte('lng', lng + dLng)
    .limit(50)
  if (error || !data) return null

  let best: { customerId: string; distanceMeters: number } | null = null
  for (const row of data as Array<{ customer_id: string; lat: number | null; lng: number | null }>) {
    if (row.lat == null || row.lng == null) continue
    if (excludeCustomerId && String(row.customer_id) === excludeCustomerId) continue
    const meters = haversineMeters({ lat, lng }, { lat: Number(row.lat), lng: Number(row.lng) })
    if (!Number.isFinite(meters) || meters > radiusMeters) continue
    if (!best || meters < best.distanceMeters) {
      best = { customerId: String(row.customer_id), distanceMeters: Math.round(meters) }
    }
  }
  if (!best) return null
  const { data: customer } = await supabase
    .from('customers')
    .select('name')
    .eq('id', best.customerId)
    .maybeSingle()
  return { ...best, name: (customer as { name?: string } | null)?.name || 'otro establecimiento' }
}
function isValidCoord(lat: number, lng: number) {
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false
  if (lat === 0 && lng === 0) return false
  return true
}

/**
 * Alta de establecimiento en calle (M3 / paso 1 sprint móvil):
 * RPC + assignment (trigger) + GPS en customer_locations + fotos obligatorias.
 * Sin coordenadas no aparece en el mapa de logística.
 */
export async function createFieldEstablishment(
  supabase: SupabaseClient,
  input: {
    name: string
    contact?: string
    phone?: string
    address: string
    zone?: string
    city?: string
    notes?: string
    lat: number
    lng: number
    facadePhoto: File
    referencePhoto: File
    /** Precisión del GPS en metros (se guarda como referencia). */
    accuracyM?: number | null
    /** 'gps' = ubicación y dirección tomadas del GPS; 'manual' = escritas a mano. */
    geoSource?: 'gps' | 'manual'
    /** Texto completo de la geocodificación inversa, si hubo. */
    geoDisplayName?: string | null
    /** Si un intento anterior ya creó el local, se reanuda sin duplicarlo. */
    existingCustomerId?: string | null
    /** Se llama apenas existe el local, para poder reintentar sin duplicar. */
    onCustomerCreated?: (customerId: string) => void
  },
) {
  const name = input.name.trim()
  if (!name) throw new Error('El nombre del establecimiento es obligatorio.')
  if (!input.facadePhoto || !input.referencePhoto) {
    throw new Error('Se requieren dos fotos: fachada y referencia del local.')
  }
  if (!isValidCoord(input.lat, input.lng)) {
    throw new Error('Activa el GPS o fija coordenadas válidas para ubicar el local en el mapa.')
  }
  // La dirección ya no se teclea: si no hay texto se usa la ubicación del GPS.
  const address =
    input.address.trim() || `Ubicación GPS ${input.lat.toFixed(5)}, ${input.lng.toFixed(5)}`
  const geoSource = input.geoSource ?? 'manual'

  let customerId: string | null = input.existingCustomerId ?? null
  if (customerId) {
    return finishFieldEstablishment(supabase, customerId, input, address, geoSource)
  }

  const { data: created, error: createError } = await supabase.rpc('crm_create_my_establishment', {
    p_name: name,
    p_contact_name: input.contact?.trim() || null,
    p_phone: input.phone?.trim() || null,
    p_email: null,
    p_city: input.city?.trim() || null,
    p_zone: input.zone?.trim() || null,
    p_notes: input.notes?.trim() || null,
    p_document_id: null,
    p_address: address,
    p_sheet_extra: {},
  })

  if (createError) {
    if (
      createError.code === 'PGRST202' ||
      /crm_create_my_establishment/i.test(createError.message || '')
    ) {
      const { data: inserted, error: insertError } = await supabase
        .from('customers')
        .insert({
          name,
          contact_name: input.contact?.trim() || null,
          phone: input.phone?.trim() || null,
          city: input.city?.trim() || null,
          zone: input.zone?.trim() || null,
          notes: input.notes?.trim() || null,
          address,
        })
        .select('id')
        .maybeSingle()
      if (insertError) throw insertError
      customerId = inserted?.id ? String(inserted.id) : null
    } else {
      throw createError
    }
  } else {
    const row = created as { id?: string } | null
    customerId = row?.id ? String(row.id) : null
  }

  if (!customerId) throw new Error('No se pudo crear el establecimiento (RLS).')
  input.onCustomerCreated?.(customerId)

  return finishFieldEstablishment(supabase, customerId, input, address, geoSource)
}

type FieldEstablishmentInput = Parameters<typeof createFieldEstablishment>[1]

/** Fotos + GPS del local. Se puede repetir sin duplicar el local ni su ubicación. */
async function finishFieldEstablishment(
  supabase: SupabaseClient,
  customerId: string,
  input: FieldEstablishmentInput,
  address: string,
  geoSource: 'gps' | 'manual',
) {
  const facadeUrl = await uploadCustomerPhoto(supabase, customerId, input.facadePhoto, 'foto.jpg')
  const referenceUrl = await uploadCustomerPhoto(
    supabase,
    customerId,
    input.referencePhoto,
    'referencia.jpg',
  )

  const { error: photoError } = await supabase
    .from('customers')
    .update({
      photo_url: facadeUrl,
      sheet_extra: {
        photo_referencia: referenceUrl,
        alta_origen: 'movil_campo',
        geo_origen: geoSource,
        ...(input.accuracyM != null && Number.isFinite(input.accuracyM)
          ? { gps_precision_m: Math.round(input.accuracyM) }
          : {}),
        ...(input.geoDisplayName ? { geo_direccion_gps: input.geoDisplayName } : {}),
      },
    })
    .eq('id', customerId)
  if (photoError) {
    const detail = photoError.message || ''
    throw new Error(
      /photo_url|sheet_extra|schema cache|does not exist/i.test(detail)
        ? 'Falta ejecutar logistica/sql/015_field_pilot.sql (foto) o revisar sheet_extra.'
        : detail || 'No se guardaron las fotos en la ficha.',
    )
  }

  const { data: existingLoc } = await supabase
    .from('customer_locations')
    .select('id')
    .eq('customer_id', customerId)
    .eq('is_primary', true)
    .limit(1)
    .maybeSingle()

  if (!existingLoc) {
    const { error: locError } = await supabase.from('customer_locations').insert({
      customer_id: customerId,
      label: 'Principal',
      address,
      city: input.city?.trim() || null,
      reference_note: geoSource === 'gps' ? 'geo:gps · alta móvil' : 'geo:street · alta móvil',
      lat: input.lat,
      lng: input.lng,
      is_primary: true,
    })
    if (locError) {
      throw new Error(
        locError.message ||
          'El local se creó pero no se pudo guardar el GPS. Revisa permisos de customer_locations.',
      )
    }
  }

  return { id: customerId, photoUrl: facadeUrl, referenceUrl }
}

export async function saveCustomerCard(
  supabase: SupabaseClient,
  input: {
    sellerId: string
    customerId: string
    name: string
    contact: string
    phone: string
    address: string
    zone: string
    city: string
    photoUrl: string
    notes: string
    /** Ubicación ya verificada (≤ 25 m) para el check-in de la visita. */
    position?: { lat: number; lng: number } | null
    presenceOverride?: boolean
  },
) {
  const { error } = await supabase
    .from('customers')
    .update({
      name: input.name.trim(),
      contact_name: input.contact.trim() || null,
      phone: input.phone.trim() || null,
      address: input.address.trim() || null,
      zone: input.zone.trim() || null,
      city: input.city.trim() || null,
      photo_url: input.photoUrl,
    })
    .eq('id', input.customerId)
  if (error) {
    const detail = error.message || ''
    throw new Error(
      /photo_url|schema cache|does not exist/i.test(detail)
        ? 'Falta ejecutar logistica/sql/015_field_pilot.sql en Supabase.'
        : detail || 'No se guardó la ficha.',
    )
  }
  await recordVisit(supabase, {
    sellerId: input.sellerId,
    customerId: input.customerId,
    outcome: 'realizada',
    notes: input.notes.trim() || 'Ficha y foto del establecimiento actualizadas.',
    markVisited: !input.presenceOverride,
    position: input.position ?? null,
    presenceOverride: input.presenceOverride,
  })
}

export async function recordVisit(
  supabase: SupabaseClient,
  input: {
    sellerId: string
    customerId: string
    outcome: string
    notes: string
    markVisited: boolean
    position?: { lat: number; lng: number } | null
    presenceOverride?: boolean
  },
) {
  const { createFieldVisit } = await import('./visits.ts')
  await createFieldVisit(supabase, input)
}
