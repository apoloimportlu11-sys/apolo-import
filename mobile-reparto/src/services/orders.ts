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

export type SellerOrderLineInput = {
  productId: string
  productName: string
  brand: string
  presentationId: string
  presentationLabel: string
  quantity: number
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

/** Marcador para que `/logistica` filtre pedidos de la app de campo. */
export const FIELD_ORDER_MARKER = '[movil_campo]'

async function resolveDefaultWarehouseId(supabase: SupabaseClient) {
  const { data, error } = await supabase
    .from('warehouses')
    .select('id,is_default,is_active')
    .order('is_default', { ascending: false })
    .limit(20)
  if (error || !data?.length) return null
  const preferred =
    data.find((row) => row.is_default && row.is_active !== false) ||
    data.find((row) => row.is_active !== false) ||
    data[0]
  return preferred?.id ? String(preferred.id) : null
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
    lines: SellerOrderLineInput[]
  },
) {
  if (!input.customerId) throw new Error('Elige un establecimiento de tu cartera.')
  if (!input.lines.length) throw new Error('Agrega al menos un producto al pedido.')

  const normalized = input.lines.map((line, index) => {
    const quantity = Math.max(1, Math.floor(Number(line.quantity) || 1))
    if (!line.productId) throw new Error(`Línea ${index + 1}: falta el producto.`)
    return { ...line, quantity }
  })

  const totalUnits = normalized.reduce((sum, line) => sum + line.quantity, 0)
  const lineNotes = normalized.map((line) => {
    const productLabel = [line.brand, line.productName].filter(Boolean).join(' ')
    const pack = line.presentationLabel ? ` · ${line.presentationLabel}` : ''
    return `${line.quantity}× ${productLabel}${pack}`
  })
  const userNotes = input.notes.trim()
  const notes = [FIELD_ORDER_MARKER, ...lineNotes, userNotes || null].filter(Boolean).join(' · ')

  const warehouseId = await resolveDefaultWarehouseId(supabase)

  const { data: order, error } = await supabase
    .from('orders')
    .insert({
      code: orderCode(),
      customer_id: input.customerId,
      seller_user_id: input.sellerId,
      warehouse_id: warehouseId,
      status: 'confirmado',
      client_name: input.clientName,
      phone: input.phone || null,
      city: input.city || null,
      notes,
      total_units: totalUnits,
      updated_at: new Date().toISOString(),
    })
    .select('id,code')
    .single()
  if (error) {
    const detail = error.message || ''
    if (/seller_can_access_customer|42501|policy|row-level/i.test(detail)) {
      throw new Error('Ese local no está en tu cartera. No se puede registrar el pedido.')
    }
    throw error
  }

  const { error: lineError } = await supabase.from('order_lines').insert(
    normalized.map((line, index) => ({
      order_id: order.id,
      product_id: line.productId,
      presentation_id: line.presentationId || null,
      product_name: line.productName,
      brand: line.brand || null,
      presentation_label: line.presentationLabel || null,
      quantity: line.quantity,
      sort_order: index,
    })),
  )
  if (lineError) throw lineError

  const history = await supabase.from('order_status_history').insert({
    order_id: order.id,
    from_status: null,
    to_status: 'confirmado',
    changed_by: input.sellerId,
    note: 'Pedido registrado en la app · aviso logística',
  })
  if (history.error && !/permission|policy|row-level/i.test(history.error.message)) {
    throw history.error
  }

  return { id: String(order.id), code: String(order.code) }
}
