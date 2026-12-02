import type { SupabaseClient } from '@supabase/supabase-js'
import type { SellerCustomer } from '../types/customer.ts'

type CustomerRow = {
  id: string
  name: string | null
  contact_name: string | null
  zone: string | null
  city: string | null
  phone: string | null
  address: string | null
  document_id: string | null
  is_active: boolean | null
  default_seller_id: string | null
}

type LocationRow = {
  customer_id: string
  lat: number | null
  lng: number | null
  is_primary: boolean
}

function mapCustomer(row: CustomerRow, lat: number | null, lng: number | null): SellerCustomer {
  return {
    id: row.id,
    tradeName: row.name?.trim() || 'Sin nombre',
    contact: row.contact_name?.trim() || '—',
    zone: row.zone?.trim() || 'Sin zona',
    city: row.city?.trim() || '',
    phone: row.phone?.trim() || '',
    address: row.address?.trim() || '',
    documentId: row.document_id?.trim() || '',
    lat,
    lng,
  }
}

/**
 * Cartera del vendedor autenticado.
 * Une asignaciones + default_seller_id, igual que el panel web.
 */
export async function fetchSellerPortfolio(
  supabase: SupabaseClient,
  sellerUserId: string,
): Promise<SellerCustomer[]> {
  const [{ data: assignments, error: assignError }, { data: byDefault, error: defaultError }] =
    await Promise.all([
      supabase.from('customer_assignments').select('customer_id').eq('seller_user_id', sellerUserId),
      supabase
        .from('customers')
        .select(
          'id,name,contact_name,zone,city,phone,address,document_id,is_active,default_seller_id',
        )
        .eq('default_seller_id', sellerUserId)
        .neq('is_active', false),
    ])

  if (assignError) throw assignError
  if (defaultError) throw defaultError

  const ids = new Set<string>()
  for (const row of assignments || []) {
    if (row.customer_id) ids.add(String(row.customer_id))
  }
  for (const row of byDefault || []) {
    ids.add(String(row.id))
  }

  if (ids.size === 0) return []

  const idList = [...ids]
  const { data: customers, error: customersError } = await supabase
    .from('customers')
    .select('id,name,contact_name,zone,city,phone,address,document_id,is_active,default_seller_id')
    .in('id', idList)
    .neq('is_active', false)
    .order('name', { ascending: true })
  if (customersError) throw customersError

  const { data: locations } = await supabase
    .from('customer_locations')
    .select('customer_id,lat,lng,is_primary')
    .in('customer_id', idList)

  const locByCustomer = new Map<string, { lat: number; lng: number }>()
  for (const loc of (locations || []) as LocationRow[]) {
    if (loc.lat == null || loc.lng == null) continue
    const current = locByCustomer.get(loc.customer_id)
    if (!current || loc.is_primary) {
      locByCustomer.set(loc.customer_id, { lat: Number(loc.lat), lng: Number(loc.lng) })
    }
  }

  return ((customers || []) as CustomerRow[]).map((row) => {
    const geo = locByCustomer.get(row.id)
    return mapCustomer(row, geo?.lat ?? null, geo?.lng ?? null)
  })
}
