import type { SupabaseClient } from '@supabase/supabase-js'

export type CatalogProduct = {
  id: string
  name: string
  brand: string
  presentations: { id: string; label: string }[]
}

export type SellerOrder = {
  id: string
  code: string
  customerId: string
  clientName: string
  status: string
  units: number
  createdAt: string
}

const STATUS_LABEL: Record<string, string> = {
  borrador: 'Borrador',
  confirmado: 'Confirmado',
  en_preparacion: 'En preparación',
  listo_despacho: 'Listo despacho',
  en_ruta: 'En ruta',
  entregado: 'Entregado',
  parcial: 'Parcial',
  fallido: 'Fallido',
  cancelado: 'Cancelado',
}

export function orderStatusLabel(status: string) {
  return STATUS_LABEL[status] || status
}

function orderCode() {
  const now = new Date()
  const stamp = [
    String(now.getFullYear()).slice(-2),
    String(now.getMonth() + 1).padStart(2, '0'),
    String(now.getDate()).padStart(2, '0'),
  ].join('')
  const rand = Math.random().toString(36).slice(2, 6).toUpperCase()
  return `PED-${stamp}-${rand}`
}

export async function fetchPortfolioOrders(supabase: SupabaseClient, customerIds: string[]) {
  if (!customerIds.length) return [] as SellerOrder[]
  const rows: SellerOrder[] = []
  for (let index = 0; index < customerIds.length; index += 80) {
    const slice = customerIds.slice(index, index + 80)
    const { data, error } = await supabase
      .from('orders')
      .select('id,code,customer_id,client_name,status,total_units,created_at')
      .in('customer_id', slice)
      .order('created_at', { ascending: false })
      .limit(200)
    if (error) throw error
    for (const row of data || []) {
      rows.push({
        id: String(row.id),
        code: String(row.code),
        customerId: String(row.customer_id || ''),
        clientName: String(row.client_name || 'Establecimiento'),
        status: String(row.status || ''),
        units: Number(row.total_units) || 0,
        createdAt: String(row.created_at || ''),
      })
    }
  }
  rows.sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1))
  return rows
}

export async function fetchCatalog(supabase: SupabaseClient): Promise<CatalogProduct[]> {
  const { data: products, error } = await supabase
    .from('products')
    .select('id,name,brand')
    .eq('is_active', true)
    .order('name')
    .limit(400)
  if (error) throw error
  const ids = (products || []).map((product) => String(product.id))
  const presentations = new Map<string, { id: string; label: string }[]>()
  if (ids.length) {
    const { data, error: presentationError } = await supabase
      .from('product_presentations')
      .select('id,product_id,label,is_active')
      .in('product_id', ids.slice(0, 400))
      .eq('is_active', true)
    if (presentationError) throw presentationError
    for (const row of data || []) {
      const list = presentations.get(String(row.product_id)) || []
      list.push({ id: String(row.id), label: String(row.label || 'Presentación') })
      presentations.set(String(row.product_id), list)
    }
  }
  return (products || []).map((product) => ({
    id: String(product.id),
    name: String(product.name || 'Producto'),
    brand: String(product.brand || ''),
    presentations: presentations.get(String(product.id)) || [],
  }))
}

export async function createSellerOrder(
  supabase: SupabaseClient,
  input: {
    sellerId: string
    customerId: string
    clientName: string
    phone: string
    city: string
    notes: string
    productId: string
    productName: string
    brand: string
    presentationId: string
    presentationLabel: string
    quantity: number
  },
) {
  const quantity = Math.max(1, Math.floor(input.quantity))
  const { data: order, error } = await supabase
    .from('orders')
    .insert({
      code: orderCode(),
      customer_id: input.customerId,
      seller_user_id: input.sellerId,
      status: 'confirmado',
      client_name: input.clientName,
      phone: input.phone || null,
      city: input.city || null,
      notes: input.notes || null,
      total_units: quantity,
      updated_at: new Date().toISOString(),
    })
    .select('id,code')
    .single()
  if (error) throw error

  const { error: lineError } = await supabase.from('order_lines').insert({
    order_id: order.id,
    product_id: input.productId,
    presentation_id: input.presentationId || null,
    product_name: input.productName,
    brand: input.brand || null,
    presentation_label: input.presentationLabel || null,
    quantity,
    sort_order: 0,
  })
  if (lineError) throw lineError

  const history = await supabase.from('order_status_history').insert({
    order_id: order.id,
    from_status: null,
    to_status: 'confirmado',
    changed_by: input.sellerId,
    note: 'Pedido registrado en la app',
  })
  if (history.error && !/permission|policy|row-level/i.test(history.error.message)) {
    throw history.error
  }

  return { id: String(order.id), code: String(order.code) }
}
