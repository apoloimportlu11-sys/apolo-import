import type { SupabaseClient } from '@supabase/supabase-js'
import { distanceToLocalMeters, PRESENCE_RADIUS_METERS } from './geo.ts'

/** Radio de entrega: visitas usan 100 m; aquí + holgura GPS. */
export const DELIVERY_RADIUS_METERS = Math.max(PRESENCE_RADIUS_METERS, 120)

export type CollectionMethod = 'efectivo' | 'transferencia' | 'yape' | 'iap' | 'ninguno'

export type OrderLinePreview = {
  id: string
  productName: string
  quantity: number
  unit: string | null
}

export type DriverRouteStop = {
  id: string
  sequence: number
  status: string
  orderId: string
  orderCode: string
  clientName: string
  address: string
  city: string
  phone: string
  lat: number | null
  lng: number | null
  receivedByName: string | null
  receivedByDoc: string | null
  receivedByRelation: string | null
  collectionMethod: CollectionMethod | null
  collectionAmount: number | null
  bounceReason: string | null
  podNotes: string | null
  lines: OrderLinePreview[]
}

export type DriverTodayRoute = {
  id: string
  code: string
  status: string
  routeDate: string
  notes: string | null
  /** False si aún no está el SQL 025: no se bloquean las paradas. */
  shiftEnabled: boolean
  pickupConfirmedAt: string | null
  pickupNotes: string | null
  vehiclePlate: string | null
  vehiclePhotoPath: string | null
  vehicleReportedAt: string | null
  stops: DriverRouteStop[]
}

export type ProductBucket = {
  key: string
  name: string
  unit: string | null
  quantity: number
}

export type CollectionTotals = {
  efectivo: number
  yape: number
  transferencia: number
  iap: number
}

export type RouteKpis = {
  total: number
  pending: number
  delivered: number
  bounced: number
}

const EVIDENCE_BUCKET = 'delivery-evidences'
const MAX_EVIDENCES = 6
const MAX_BYTES = 5 * 1024 * 1024

function todayIso() {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

export const ROUTE_STATUS_LABEL: Record<string, string> = {
  planificada: 'Planificada',
  en_curso: 'En curso',
  cerrada: 'Cerrada',
  cancelada: 'Cancelada',
}

export function isRouteDateToday(routeDate: string) {
  return routeDate === todayIso()
}

/** Fecha de ruta (YYYY-MM-DD) en hora local, sin el desfase de `new Date(iso)`. */
export function formatRouteDay(routeDate: string) {
  const [year, month, day] = routeDate.split('-').map(Number)
  if (!year || !month || !day) return routeDate
  return new Date(year, month - 1, day).toLocaleDateString('es-PE', {
    day: 'numeric',
    month: 'short',
  })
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

export function productKey(name: string, unit: string | null) {
  return `${name.trim().toLowerCase()}|${(unit || '').trim().toLowerCase()}`
}

export function sumStopLines(stops: DriverRouteStop[], statuses: string[]): ProductBucket[] {
  const map = new Map<string, ProductBucket>()
  for (const stop of stops) {
    if (!statuses.includes(stop.status)) continue
    for (const line of stop.lines) {
      const key = productKey(line.productName, line.unit)
      const current = map.get(key) || {
        key,
        name: line.productName,
        unit: line.unit,
        quantity: 0,
      }
      current.quantity += line.quantity
      map.set(key, current)
    }
  }
  return [...map.values()].sort((a, b) => a.name.localeCompare(b.name, 'es'))
}

export function collectionTotals(stops: DriverRouteStop[]): CollectionTotals {
  const totals: CollectionTotals = { efectivo: 0, yape: 0, transferencia: 0, iap: 0 }
  for (const stop of stops) {
    if (stop.status === 'fallido') continue
    if (stop.collectionAmount == null || !stop.collectionMethod) continue
    if (stop.collectionMethod === 'ninguno') continue
    if (stop.collectionMethod in totals) {
      totals[stop.collectionMethod] += stop.collectionAmount
    }
  }
  return totals
}

export function routeNeedsPickup(route: DriverTodayRoute) {
  return (
    route.shiftEnabled &&
    (route.status === 'planificada' || route.status === 'en_curso') &&
    !route.pickupConfirmedAt
  )
}

export function routeNeedsVehicle(route: DriverTodayRoute) {
  return (
    route.shiftEnabled &&
    (route.status === 'planificada' || route.status === 'en_curso') &&
    Boolean(route.pickupConfirmedAt) &&
    !route.vehicleReportedAt
  )
}

export function routeKpis(stops: DriverRouteStop[]): RouteKpis {
  let pending = 0
  let delivered = 0
  let bounced = 0
  for (const stop of stops) {
    if (stop.status === 'entregado' || stop.status === 'parcial') delivered += 1
    else if (stop.status === 'fallido') bounced += 1
    else pending += 1
  }
  return { total: stops.length, pending, delivered, bounced }
}

const SHIFT_ROUTE_COLUMNS =
  'id,code,status,route_date,notes,pickup_confirmed_at,pickup_notes,vehicle_plate,vehicle_photo_path,vehicle_reported_at'
const LEGACY_ROUTE_COLUMNS = 'id,code,status,route_date,notes'

type DriverRouteRow = {
  id: string
  code: string
  status: string
  route_date: string
  notes?: string | null
  pickup_confirmed_at?: string | null
  pickup_notes?: string | null
  vehicle_plate?: string | null
  vehicle_photo_path?: string | null
  vehicle_reported_at?: string | null
}

function missingShiftColumns(message: string) {
  return /pickup_confirmed_at|vehicle_plate|vehicle_photo|schema cache|does not exist/i.test(message)
}

function isMissingTable(message: string) {
  return /schema cache|PGRST205|does not exist/i.test(message)
}

/** Hoy si está planificada o en curso. Si no, la última abierta, aunque sea de otro día. */
async function selectDriverRouteRow(
  supabase: SupabaseClient,
  driverUserId: string,
  columns: string,
  scope: 'today' | 'open',
) {
  let query = supabase
    .from('delivery_routes')
    .select(columns)
    .eq('driver_user_id', driverUserId)
    .neq('status', 'cancelada')

  if (scope === 'today') {
    query = query.eq('route_date', todayIso()).order('created_at', { ascending: false })
  } else {
    query = query
      .in('status', ['planificada', 'en_curso'])
      .order('route_date', { ascending: false })
      .order('created_at', { ascending: false })
  }

  return query.limit(1)
}

export async function fetchDriverTodayRoute(
  supabase: SupabaseClient,
  driverUserId: string,
): Promise<DriverTodayRoute | null> {
  let shiftEnabled = true
  let selected = await selectDriverRouteRow(supabase, driverUserId, SHIFT_ROUTE_COLUMNS, 'today')

  if (selected.error && missingShiftColumns(selected.error.message)) {
    shiftEnabled = false
    selected = await selectDriverRouteRow(supabase, driverUserId, LEGACY_ROUTE_COLUMNS, 'today')
  }

  if (selected.error) {
    if (isMissingTable(selected.error.message)) return null
    throw selected.error
  }

  let row = (selected.data?.[0] as unknown as DriverRouteRow | undefined) || null
  const todayIsOpen = row?.status === 'planificada' || row?.status === 'en_curso'
  if (!todayIsOpen) {
    const open = await selectDriverRouteRow(
      supabase,
      driverUserId,
      shiftEnabled ? SHIFT_ROUTE_COLUMNS : LEGACY_ROUTE_COLUMNS,
      'open',
    )
    if (open.error) {
      if (isMissingTable(open.error.message)) return null
      throw open.error
    }
    const openRow = (open.data?.[0] as unknown as DriverRouteRow | undefined) || null
    if (openRow) row = openRow
  }

  if (!row) return null
  const route = { ...row, shiftEnabled }

  const { data: stops, error: stopError } = await supabase
    .from('route_stops')
    .select(
      'id,sequence,status,order_id,client_name,address,city,phone,dest_lat,dest_lng,checkin_lat,checkin_lng,received_by_name,received_by_doc,received_by_relation,collection_method,collection_amount,bounce_reason,pod_notes,failed_reason',
    )
    .eq('route_id', route.id)
    .order('sequence')

  if (stopError) {
    // Fallback si SQL 021/023 aún no está aplicado
    if (
      /received_by|collection_method|bounce_reason|dest_lat|dest_lng|schema cache|does not exist/i.test(
        stopError.message,
      )
    ) {
      const legacy = await supabase
        .from('route_stops')
        .select(
          'id,sequence,status,order_id,client_name,address,city,phone,checkin_lat,checkin_lng,pod_notes,failed_reason',
        )
        .eq('route_id', route.id)
        .order('sequence')
      if (legacy.error) throw legacy.error
      return buildRoutePayload(supabase, route, legacy.data || [], true)
    }
    throw stopError
  }

  return buildRoutePayload(supabase, route, stops || [], false)
}

async function buildRoutePayload(
  supabase: SupabaseClient,
  route: {
    id: string
    code: string
    status: string
    route_date: string
    notes?: string | null
    pickup_confirmed_at?: string | null
    pickup_notes?: string | null
    vehicle_plate?: string | null
    vehicle_photo_path?: string | null
    vehicle_reported_at?: string | null
    shiftEnabled: boolean
  },
  stops: Array<Record<string, unknown>>,
  legacy: boolean,
): Promise<DriverTodayRoute> {
  const orderIds = [...new Set(stops.map((s) => String(s.order_id)))]
  const { data: orders } = orderIds.length
    ? await supabase
        .from('orders')
        .select('id,code,customer_id')
        .in('id', orderIds)
    : { data: [] as Array<{ id: string; code: string; customer_id: string | null }> }

  const codeByOrder = new Map((orders || []).map((o) => [String(o.id), String(o.code)]))
  const customerByOrder = new Map(
    (orders || []).map((o) => [String(o.id), o.customer_id ? String(o.customer_id) : null]),
  )
  const customerIds = [
    ...new Set(
      (orders || [])
        .map((o) => (o.customer_id ? String(o.customer_id) : null))
        .filter(Boolean) as string[],
    ),
  ]

  const { data: locations } = customerIds.length
    ? await supabase
        .from('customer_locations')
        .select('customer_id,lat,lng,is_primary')
        .in('customer_id', customerIds)
    : { data: [] as Array<{ customer_id: string; lat: number | null; lng: number | null; is_primary: boolean }> }

  const locByCustomer = new Map<string, { lat: number; lng: number }>()
  for (const loc of locations || []) {
    if (loc.lat == null || loc.lng == null) continue
    const existing = locByCustomer.get(String(loc.customer_id))
    if (!existing || loc.is_primary) {
      locByCustomer.set(String(loc.customer_id), {
        lat: Number(loc.lat),
        lng: Number(loc.lng),
      })
    }
  }

  const { data: lines } = orderIds.length
    ? await supabase
        .from('order_lines')
        .select('id,order_id,product_name,presentation_label,quantity,sort_order')
        .in('order_id', orderIds)
        .order('sort_order', { ascending: true })
    : {
        data: [] as Array<{
          id: string
          order_id: string
          product_name: string | null
          presentation_label: string | null
          quantity: number | null
        }>,
      }

  const linesByOrder = new Map<string, OrderLinePreview[]>()
  for (const line of lines || []) {
    const oid = String(line.order_id)
    const list = linesByOrder.get(oid) || []
    list.push({
      id: String(line.id),
      productName: String(line.product_name || 'Producto'),
      quantity: Number(line.quantity || 0),
      unit: line.presentation_label ? String(line.presentation_label) : null,
    })
    linesByOrder.set(oid, list)
  }

  return {
    id: String(route.id),
    code: String(route.code),
    status: String(route.status),
    routeDate: String(route.route_date),
    notes: route.notes ? String(route.notes) : null,
    shiftEnabled: route.shiftEnabled,
    pickupConfirmedAt: route.pickup_confirmed_at ? String(route.pickup_confirmed_at) : null,
    pickupNotes: route.pickup_notes ? String(route.pickup_notes) : null,
    vehiclePlate: route.vehicle_plate ? String(route.vehicle_plate) : null,
    vehiclePhotoPath: route.vehicle_photo_path ? String(route.vehicle_photo_path) : null,
    vehicleReportedAt: route.vehicle_reported_at ? String(route.vehicle_reported_at) : null,
    stops: stops.map((stop) => {
      const orderId = String(stop.order_id)
      const customerId = customerByOrder.get(orderId)
      const fromCustomer = customerId ? locByCustomer.get(customerId) : null
      const destLat =
        stop.dest_lat != null
          ? Number(stop.dest_lat)
          : stop.checkin_lat != null
            ? Number(stop.checkin_lat)
            : null
      const destLng =
        stop.dest_lng != null
          ? Number(stop.dest_lng)
          : stop.checkin_lng != null
            ? Number(stop.checkin_lng)
            : null
      return {
        id: String(stop.id),
        sequence: Number(stop.sequence),
        status: String(stop.status || 'pendiente'),
        orderId,
        orderCode: codeByOrder.get(orderId) || '',
        clientName: String(stop.client_name || 'Cliente'),
        address: String(stop.address || ''),
        city: String(stop.city || ''),
        phone: String(stop.phone || ''),
        lat: destLat ?? fromCustomer?.lat ?? null,
        lng: destLng ?? fromCustomer?.lng ?? null,
        receivedByName: legacy ? null : stop.received_by_name ? String(stop.received_by_name) : null,
        receivedByDoc: legacy ? null : stop.received_by_doc ? String(stop.received_by_doc) : null,
        receivedByRelation: legacy
          ? null
          : stop.received_by_relation
            ? String(stop.received_by_relation)
            : null,
        collectionMethod: legacy
          ? null
          : (stop.collection_method as CollectionMethod | null) || null,
        collectionAmount:
          legacy || stop.collection_amount == null ? null : Number(stop.collection_amount),
        bounceReason: legacy
          ? stop.failed_reason
            ? String(stop.failed_reason)
            : null
          : stop.bounce_reason
            ? String(stop.bounce_reason)
            : stop.failed_reason
              ? String(stop.failed_reason)
              : null,
        podNotes: stop.pod_notes ? String(stop.pod_notes) : null,
        lines: linesByOrder.get(orderId) || [],
      }
    }),
  }
}

export async function fetchStopDetail(
  supabase: SupabaseClient,
  stopId: string,
  driverUserId: string,
): Promise<{ route: DriverTodayRoute; stop: DriverRouteStop } | null> {
  const route = await fetchDriverTodayRoute(supabase, driverUserId)
  if (!route) return null
  const stop = route.stops.find((s) => s.id === stopId)
  if (!stop) return null
  return { route, stop }
}

function resolveApiBase() {
  const fromEnv = (import.meta.env.VITE_LOGISTICA_API_URL as string | undefined)?.trim()
  if (fromEnv) return fromEnv.replace(/\/$/, '')
  // Dev típico: Next en :3000, Vite repartidor en :5174
  if (typeof window !== 'undefined' && /localhost|127\.0\.0\.1/.test(window.location.hostname)) {
    return 'http://localhost:3000'
  }
  return ''
}

export function stopArrivalMeters(
  actor: { lat: number; lng: number } | null | undefined,
  stop: { lat: number | null; lng: number | null },
): number | null {
  return distanceToLocalMeters(actor, stop)
}

export function canCloseStopAtLocation(
  actor: { lat: number; lng: number } | null | undefined,
  stop: { lat: number | null; lng: number | null },
): { ok: boolean; meters: number | null; message: string | null } {
  if (stop.lat == null || stop.lng == null) {
    return {
      ok: false,
      meters: null,
      message:
        'Esta parada no tiene GPS. Pide a logística que cargue la ubicación del local.',
    }
  }
  if (!actor) {
    return {
      ok: false,
      meters: null,
      message: 'Activa el GPS para registrar en el establecimiento.',
    }
  }
  const meters = stopArrivalMeters(actor, stop)
  if (meters == null) {
    return { ok: false, meters: null, message: 'No se pudo calcular la distancia.' }
  }
  if (meters > DELIVERY_RADIUS_METERS) {
    return {
      ok: false,
      meters,
      message: `Debes estar a menos de ${DELIVERY_RADIUS_METERS} m del local (ahora ~${meters} m).`,
    }
  }
  return { ok: true, meters, message: null }
}

export async function closeStopDelivery(
  supabase: SupabaseClient,
  input: {
    stopId: string
    actorId: string
    status: 'entregado' | 'parcial' | 'fallido'
    receivedByName?: string | null
    receivedByDoc?: string | null
    receivedByRelation?: string | null
    collectionMethod?: CollectionMethod | null
    collectionAmount?: number | null
    bounceReason?: string | null
    podNotes?: string | null
    /** Destino para validar geocerca en cliente antes del API. */
    destLat?: number | null
    destLng?: number | null
  },
) {
  const position = await currentPosition()
  const gate = canCloseStopAtLocation(position, {
    lat: input.destLat ?? null,
    lng: input.destLng ?? null,
  })
  if (!gate.ok) {
    throw new Error(gate.message || 'Fuera del radio del establecimiento')
  }

  const {
    data: { session },
  } = await supabase.auth.getSession()
  const apiBase = resolveApiBase()

  if (apiBase && session?.access_token) {
    const res = await fetch(`${apiBase}/api/logistica/delivery/close`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${session.access_token}`,
      },
      body: JSON.stringify({
        stopId: input.stopId,
        status: input.status,
        actorLat: position?.lat ?? null,
        actorLng: position?.lng ?? null,
        hintDestLat: input.destLat ?? null,
        hintDestLng: input.destLng ?? null,
        receivedByName: input.receivedByName ?? null,
        receivedByDoc: input.receivedByDoc ?? null,
        receivedByRelation: input.receivedByRelation ?? null,
        collectionMethod: input.collectionMethod ?? null,
        collectionAmount: input.collectionAmount ?? null,
        bounceReason: input.bounceReason ?? null,
        podNotes: input.podNotes ?? null,
      }),
    })
    const payload = (await res.json().catch(() => ({}))) as {
      message?: string
      ok?: boolean
    }
    if (!res.ok) {
      throw new Error(payload.message || `Error al cerrar (${res.status})`)
    }
    return { ok: true as const, via: 'api' as const }
  }

  // Fallback local (sin API): cierra parada/pedido; el stock lo aplicará el hub o el API.
  const { data: stopRow, error } = await supabase
    .from('route_stops')
    .select('id,order_id,status')
    .eq('id', input.stopId)
    .maybeSingle()
  if (error) throw error
  if (!stopRow) throw new Error('Parada no encontrada')

  const payload: Record<string, unknown> = {
    status: input.status,
    checkin_lat: position?.lat ?? null,
    checkin_lng: position?.lng ?? null,
    delivered_at: new Date().toISOString(),
    updated_at: new Date().toISOString(),
    pod_notes: input.podNotes || null,
    failed_reason: input.status === 'fallido' ? input.bounceReason || null : null,
    arrival_meters: gate.meters,
  }

  if (input.status !== 'fallido') {
    payload.received_by_name = input.receivedByName || null
    payload.received_by_doc = input.receivedByDoc || null
    payload.received_by_relation = input.receivedByRelation || null
    payload.collection_method = input.collectionMethod || null
    payload.collection_amount =
      input.collectionAmount == null || Number.isNaN(input.collectionAmount)
        ? null
        : input.collectionAmount
    payload.bounce_reason = null
  } else {
    payload.bounce_reason = input.bounceReason || null
    payload.collection_method = 'ninguno'
    payload.collection_amount = null
    payload.received_by_name = null
    payload.received_by_doc = null
    payload.received_by_relation = null
  }

  let { error: updateError } = await supabase
    .from('route_stops')
    .update(payload)
    .eq('id', input.stopId)

  if (
    updateError &&
    /received_by|collection_method|bounce_reason|arrival_meters|schema cache|does not exist/i.test(
      updateError.message || '',
    )
  ) {
    const fallback = await supabase
      .from('route_stops')
      .update({
        status: input.status,
        checkin_lat: position?.lat ?? null,
        checkin_lng: position?.lng ?? null,
        delivered_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
        pod_notes: input.podNotes || null,
        failed_reason:
          input.status === 'fallido' ? input.bounceReason || null : null,
      })
      .eq('id', input.stopId)
    updateError = fallback.error
  }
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

  return { ok: true as const, via: 'direct' as const }
}

/** @deprecated use closeStopDelivery */
export async function markStopStatus(
  supabase: SupabaseClient,
  input: {
    stopId: string
    status: 'entregado' | 'parcial' | 'fallido'
    actorId: string
  },
) {
  return closeStopDelivery(supabase, input)
}

export async function uploadDeliveryEvidence(
  supabase: SupabaseClient,
  input: {
    stopId: string
    userId: string
    file: File
  },
) {
  if (!input.file.type.startsWith('image/')) {
    throw new Error('Solo imágenes JPEG, PNG o WebP.')
  }
  if (input.file.size > MAX_BYTES) {
    throw new Error('La imagen no puede superar 5 MB.')
  }

  const existing = await supabase
    .from('route_stop_evidences')
    .select('id', { count: 'exact', head: true })
    .eq('stop_id', input.stopId)
  if (existing.error) {
    if (/schema cache|PGRST205|does not exist/i.test(existing.error.message)) {
      throw new Error('Falta SQL 021 (route_stop_evidences). Aplícalo en Supabase.')
    }
    throw existing.error
  }
  if ((existing.count || 0) >= MAX_EVIDENCES) {
    throw new Error(`Máximo ${MAX_EVIDENCES} fotos por entrega.`)
  }

  const ext =
    input.file.type === 'image/png'
      ? 'png'
      : input.file.type === 'image/webp'
        ? 'webp'
        : 'jpg'
  const path = `${input.stopId}/${crypto.randomUUID()}.${ext}`

  const uploaded = await supabase.storage.from(EVIDENCE_BUCKET).upload(path, input.file, {
    cacheControl: '3600',
    upsert: false,
    contentType: input.file.type,
  })
  if (uploaded.error) {
    const msg = /bucket|not found/i.test(uploaded.error.message)
      ? 'Falta el bucket delivery-evidences (SQL 021b).'
      : uploaded.error.message
    throw new Error(msg)
  }

  const { data, error } = await supabase
    .from('route_stop_evidences')
    .insert({
      stop_id: input.stopId,
      storage_path: path,
      content_type: input.file.type,
      uploaded_by: input.userId,
    })
    .select('id')
    .maybeSingle()
  if (error) {
    await supabase.storage.from(EVIDENCE_BUCKET).remove([path])
    throw error
  }
  return { id: data?.id as string, path }
}

export async function listDeliveryEvidences(
  supabase: SupabaseClient,
  stopId: string,
) {
  const { data, error } = await supabase
    .from('route_stop_evidences')
    .select('id,storage_path,content_type,created_at')
    .eq('stop_id', stopId)
    .order('created_at', { ascending: true })
  if (error) {
    if (/schema cache|PGRST205|does not exist/i.test(error.message)) return []
    throw error
  }
  return data || []
}

export async function signedDeliveryEvidenceUrl(
  supabase: SupabaseClient,
  storagePath: string,
) {
  const { data, error } = await supabase.storage
    .from(EVIDENCE_BUCKET)
    .createSignedUrl(storagePath, 60 * 30)
  if (error) throw error
  return data.signedUrl
}

function shiftSchemaMessage(message: string) {
  if (/pickup_|vehicle_|delivery_pickup_lines|schema cache|does not exist|PGRST205/i.test(message)) {
    return 'Falta aplicar el SQL 025 (jornada) en Supabase.'
  }
  return message
}

export type PickupLineInput = {
  productName: string
  presentationLabel: string | null
  expectedQty: number
  receivedQty: number
  note: string | null
}

export async function confirmPickup(
  supabase: SupabaseClient,
  input: { routeId: string; notes: string | null; lines: PickupLineInput[] },
) {
  const removed = await supabase.from('delivery_pickup_lines').delete().eq('route_id', input.routeId)
  if (removed.error) throw new Error(shiftSchemaMessage(removed.error.message))

  if (input.lines.length) {
    const inserted = await supabase.from('delivery_pickup_lines').insert(
      input.lines.map((line) => ({
        route_id: input.routeId,
        product_name: line.productName,
        presentation_label: line.presentationLabel,
        expected_qty: line.expectedQty,
        received_qty: line.receivedQty,
        note: line.note,
      })),
    )
    if (inserted.error) throw new Error(shiftSchemaMessage(inserted.error.message))
  }

  const updated = await supabase
    .from('delivery_routes')
    .update({
      pickup_confirmed_at: new Date().toISOString(),
      pickup_notes: input.notes,
      updated_at: new Date().toISOString(),
    })
    .eq('id', input.routeId)
  if (updated.error) throw new Error(shiftSchemaMessage(updated.error.message))
}

export function normalizePlate(raw: string) {
  return raw.toUpperCase().replace(/[^A-Z0-9]/g, '')
}

export async function saveVehicle(
  supabase: SupabaseClient,
  input: { routeId: string; plate: string; file: File },
) {
  const plate = normalizePlate(input.plate)
  if (plate.length < 5 || plate.length > 8) {
    throw new Error('La placa debe tener entre 5 y 8 letras o números.')
  }
  if (!input.file.type.startsWith('image/')) {
    throw new Error('La foto del vehículo tiene que ser JPEG, PNG o WebP.')
  }
  if (input.file.size > MAX_BYTES) {
    throw new Error('La imagen no puede superar 5 MB.')
  }
  const ext =
    input.file.type === 'image/png' ? 'png' : input.file.type === 'image/webp' ? 'webp' : 'jpg'
  const path = `route/${input.routeId}/vehiculo.${ext}`
  const uploaded = await supabase.storage.from(EVIDENCE_BUCKET).upload(path, input.file, {
    cacheControl: '3600',
    upsert: true,
    contentType: input.file.type,
  })
  if (uploaded.error) {
    const msg = /bucket|not found|policy|row-level/i.test(uploaded.error.message)
      ? 'No se pudo guardar la foto. Aplica el SQL 025 (foto del vehículo).'
      : uploaded.error.message
    throw new Error(msg)
  }

  const updated = await supabase
    .from('delivery_routes')
    .update({
      vehicle_plate: plate,
      vehicle_photo_path: path,
      vehicle_reported_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', input.routeId)
  if (updated.error) throw new Error(shiftSchemaMessage(updated.error.message))
  return { plate, path }
}

export async function closeDriverShift(supabase: SupabaseClient, routeId: string) {
  const { data: stops, error } = await supabase
    .from('route_stops')
    .select('status')
    .eq('route_id', routeId)
  if (error) throw error
  const pending = (stops || []).some((s) => s.status === 'pendiente' || s.status === 'en_camino')
  if (pending) throw new Error('Aún hay locales sin entrega ni rebote.')

  const updated = await supabase
    .from('delivery_routes')
    .update({
      status: 'cerrada',
      closed_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
    })
    .eq('id', routeId)
  if (updated.error) throw updated.error
}
