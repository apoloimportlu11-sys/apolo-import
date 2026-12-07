import type { SupabaseClient } from '@supabase/supabase-js'
import { markStopVisited } from './fieldRoute.ts'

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

export async function uploadCustomerPhoto(supabase: SupabaseClient, customerId: string, file: File) {
  const blob = await fileToJpeg(file)
  const path = `${customerId}/foto.jpg`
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
    markVisited: true,
  })
}

function currentCheckin() {
  if (typeof navigator === 'undefined' || !navigator.geolocation) return Promise.resolve(null)
  return new Promise<{ lat: number; lng: number } | null>((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (position) => resolve({ lat: position.coords.latitude, lng: position.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 },
    )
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
  },
) {
  const position = await currentCheckin()
  const { error } = await supabase.from('sales_visits').insert({
    customer_id: input.customerId,
    seller_user_id: input.sellerId,
    outcome: input.outcome,
    notes: input.notes || null,
    visited_at: new Date().toISOString(),
    checkin_lat: position?.lat ?? null,
    checkin_lng: position?.lng ?? null,
  })
  if (error) throw error
  if (input.markVisited) await markStopVisited(supabase, input.sellerId, input.customerId)
}
