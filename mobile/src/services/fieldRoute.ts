import type { SupabaseClient } from '@supabase/supabase-js'

export type StopStatus = 'pendiente' | 'visitado' | 'omitido' | 'fallido'

export type RouteStop = {
  id: string
  routeId: string
  customerId: string
  sequence: number
  status: StopStatus
  name: string
  address: string
}

export type TodayRoute = {
  id: string
  code: string
  status: string
  notes: string
  stops: RouteStop[]
}

function todayIso() {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

export async function fetchTodayRoute(supabase: SupabaseClient, sellerId: string): Promise<TodayRoute | null> {
  const { data: routes, error } = await supabase
    .from('field_routes')
    .select('id,code,status,notes')
    .eq('seller_user_id', sellerId)
    .eq('route_date', todayIso())
    .neq('status', 'cancelada')
    .order('created_at', { ascending: false })
    .limit(1)
  if (error) throw error
  const route = routes?.[0]
  if (!route) return null

  const { data: stops, error: stopError } = await supabase
    .from('field_route_stops')
    .select('id,customer_id,sequence,status')
    .eq('route_id', route.id)
    .order('sequence')
  if (stopError) throw stopError

  const ids = (stops || []).map((stop) => String(stop.customer_id))
  const names = new Map<string, { name: string; address: string }>()
  if (ids.length) {
    const { data: customers, error: customerError } = await supabase
      .from('customers')
      .select('id,name,address,zone')
      .in('id', ids)
    if (customerError) throw customerError
    for (const customer of customers || []) {
      names.set(String(customer.id), {
        name: String(customer.name || 'Establecimiento'),
        address: String(customer.address || customer.zone || ''),
      })
    }
  }

  return {
    id: String(route.id),
    code: String(route.code),
    status: String(route.status),
    notes: String(route.notes || ''),
    stops: (stops || []).map((stop) => {
      const customer = names.get(String(stop.customer_id))
      return {
        id: String(stop.id),
        routeId: String(route.id),
        customerId: String(stop.customer_id),
        sequence: Number(stop.sequence),
        status: (stop.status || 'pendiente') as StopStatus,
        name: customer?.name || 'Establecimiento',
        address: customer?.address || '',
      }
    }),
  }
}

export async function markStopVisited(supabase: SupabaseClient, sellerId: string, customerId: string) {
  const route = await fetchTodayRoute(supabase, sellerId)
  const stop = route?.stops.find((item) => item.customerId === customerId)
  if (!stop || stop.status === 'visitado') return
  const { error } = await supabase.from('field_route_stops').update({ status: 'visitado' }).eq('id', stop.id)
  if (error) throw error
}
