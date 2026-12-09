import type { SupabaseClient } from '@supabase/supabase-js'

export type DriverRouteStop = {
  id: string
  sequence: number
  status: string
  orderId: string
  orderCode: string
  clientName: string
  city: string
  phone: string
  lat: number | null
  lng: number | null
}

export type DriverTodayRoute = {
  id: string
  code: string
  status: string
  routeDate: string
  stops: DriverRouteStop[]
}

function todayIso() {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

function currentPosition() {
  if (typeof navigator === 'undefined' || !navigator.geolocation) {
    return Promise.resolve(null)
  }
  return new Promise<{ lat: number; lng: number } | null>((resolve) => {
    navigator.geolocation.getCurrentPosition(
      (pos) =>
        resolve({ lat: pos.coords.latitude, lng: pos.coords.longitude }),
      () => resolve(null),
      { enableHighAccuracy: true, timeout: 8000, maximumAge: 60000 },
    )
  })
}

export async function fetchDriverTodayRoute(
  supabase: SupabaseClient,
  driverUserId: string,
): Promise<DriverTodayRoute | null> {
  const { data: routes, error } = await supabase
    .from('delivery_routes')
    .select('id,code,status,route_date')
    .eq('driver_user_id', driverUserId)
    .eq('route_date', todayIso())
    .neq('status', 'cancelada')
    .order('created_at', { ascending: false })
    .limit(1)

  if (error) {
    if (/schema cache|PGRST205|does not exist/i.test(error.message)) return null
    throw error
  }
  const route = routes?.[0]
  if (!route) return null

  const { data: stops, error: stopError } = await supabase
    .from('route_stops')
    .select(
      'id,sequence,status,order_id,client_name,city,phone,checkin_lat,checkin_lng',
    )
    .eq('route_id', route.id)
    .order('sequence')

  if (stopError) throw stopError

  const orderIds = [...new Set((stops || []).map((s) => String(s.order_id)))]
  const { data: orders } = orderIds.length
    ? await supabase.from('orders').select('id,code').in('id', orderIds)
    : { data: [] as Array<{ id: string; code: string }> }
  const codeByOrder = new Map(
    (orders || []).map((o) => [String(o.id), String(o.code)]),
  )

  return {
    id: String(route.id),
    code: String(route.code),
    status: String(route.status),
    routeDate: String(route.route_date),
    stops: (stops || []).map((stop) => ({
      id: String(stop.id),
      sequence: Number(stop.sequence),
      status: String(stop.status || 'pendiente'),
      orderId: String(stop.order_id),
      orderCode: codeByOrder.get(String(stop.order_id)) || '',
      clientName: String(stop.client_name || 'Cliente'),
      city: String(stop.city || ''),
      phone: String(stop.phone || ''),
      lat: stop.checkin_lat != null ? Number(stop.checkin_lat) : null,
      lng: stop.checkin_lng != null ? Number(stop.checkin_lng) : null,
    })),
  }
}

export async function markStopStatus(
  supabase: SupabaseClient,
  input: {
    stopId: string
    status: 'entregado' | 'parcial' | 'fallido'
    actorId: string
  },
) {
  const position = await currentPosition()
  const { data: stopRow, error } = await supabase
    .from('route_stops')
    .select('id,order_id,status')
    .eq('id', input.stopId)
    .maybeSingle()
  if (error) throw error
  if (!stopRow) throw new Error('Parada no encontrada')

  const { error: updateError } = await supabase
    .from('route_stops')
    .update({
      status: input.status,
      checkin_lat: position?.lat ?? null,
      checkin_lng: position?.lng ?? null,
      delivered_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', input.stopId)
  if (updateError) throw updateError

  const orderStatus =
    input.status === 'entregado'
      ? 'entregado'
      : input.status === 'parcial'
        ? 'parcial'
        : 'fallido'

  await supabase
    .from('orders')
    .update({
      status: orderStatus,
      updated_at: new Date().toISOString(),
    })
    .eq('id', stopRow.order_id)

  return { ok: true as const }
}
