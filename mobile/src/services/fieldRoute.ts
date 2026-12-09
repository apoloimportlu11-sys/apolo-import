import type { SupabaseClient } from '@supabase/supabase-js'
import {
  fetchSellerCoverageZones,
  pointInAnyCoverageZone,
} from './coverageZones.ts'
import { fetchSellerPortfolio } from './portfolio.ts'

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
  /** Tamaño de la cartera (assignments), antes del filtro geo. */
  portfolioCount: number
  /** Locales de cartera fuera del polígono del día (no aparecen como paradas). */
  excludedOutsideZone: number
  /** Locales de cartera sin coordenadas. */
  excludedNoCoords: number
  /** Sin zonas de cobertura asignadas. */
  missingCoverage: boolean
}

function todayIso() {
  const now = new Date()
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}

type LegacyStopStatus = { customerId: string; stopId: string; status: StopStatus }

/**
 * Ruta de hoy = cartera del vendedor ∩ polígonos de cobertura asignados.
 * Ya no usa listas manuales de locales armadas en «Rutas comerciales».
 * Si existe un `field_routes` legado del día, se reutiliza solo para estado de paradas.
 */
export async function fetchTodayRoute(
  supabase: SupabaseClient,
  sellerId: string,
): Promise<TodayRoute | null> {
  const [zones, portfolio, legacy] = await Promise.all([
    fetchSellerCoverageZones(supabase, sellerId),
    fetchSellerPortfolio(supabase, sellerId),
    fetchLegacyRouteShell(supabase, sellerId),
  ])

  const missingCoverage = zones.length === 0
  const portfolioCount = portfolio.length
  let excludedOutsideZone = 0
  let excludedNoCoords = 0

  const inZone = portfolio.filter((customer) => {
    if (customer.lat == null || customer.lng == null) {
      excludedNoCoords += 1
      return false
    }
    if (missingCoverage) return false
    // GeoJSON Polygon usa [lng, lat]; customer_locations.lat/lng ya vienen separados.
    if (!pointInAnyCoverageZone(customer.lng, customer.lat, zones)) {
      excludedOutsideZone += 1
      return false
    }
    return true
  })

  // Sin cobertura o sin intersección: devolver shell informativo (paradas vacías)
  // para que la UI pueda explicar el filtro, no mezclar zonas lejanas.
  const routeId = legacy?.id || `geo:${sellerId}:${todayIso()}`
  const zoneNames = zones.map((z) => z.name).filter(Boolean)
  const notesParts: string[] = []
  if (zoneNames.length) {
    notesParts.push(
      zoneNames.length === 1
        ? `Cobertura ${zoneNames[0]}`
        : `Cobertura: ${zoneNames.join(', ')}`,
    )
  }
  if (portfolioCount === 0) {
    notesParts.push('Sin locales en cartera (asígnalos en Logística → Cartera)')
  } else if (excludedOutsideZone > 0) {
    notesParts.push(
      `${excludedOutsideZone} de cartera fuera del trazo (no van en la ruta de hoy)`,
    )
  }
  if (excludedNoCoords > 0) {
    notesParts.push(`${excludedNoCoords} sin GPS`)
  }
  if (missingCoverage) {
    notesParts.push('Sin polígono de cobertura asignado')
  }

  const statusByCustomer = new Map(
    (legacy?.stops || []).map((s) => [s.customerId, s] as const),
  )

  const stops: RouteStop[] = inZone.map((customer, index) => {
    const legacyStop = statusByCustomer.get(customer.id)
    return {
      id: legacyStop?.stopId || `geo-stop:${customer.id}`,
      routeId,
      customerId: customer.id,
      sequence: index + 1,
      status: legacyStop?.status || 'pendiente',
      name: customer.tradeName,
      address: customer.address || customer.zone || '',
    }
  })

  if (stops.length === 0 && missingCoverage && portfolio.length === 0) {
    return null
  }

  return {
    id: routeId,
    code: legacy?.code || `HOY-${todayIso().replace(/-/g, '')}`,
    status: legacy?.status || (stops.length ? 'planificada' : 'sin_paradas'),
    notes: notesParts.join(' · '),
    stops,
    portfolioCount,
    excludedOutsideZone,
    excludedNoCoords,
    missingCoverage,
  }
}

async function fetchLegacyRouteShell(
  supabase: SupabaseClient,
  sellerId: string,
): Promise<{
  id: string
  code: string
  status: string
  stops: LegacyStopStatus[]
} | null> {
  const { data: routes, error } = await supabase
    .from('field_routes')
    .select('id,code,status')
    .eq('seller_user_id', sellerId)
    .eq('route_date', todayIso())
    .neq('status', 'cancelada')
    .order('created_at', { ascending: false })
    .limit(1)

  if (error) {
    if (/schema cache|PGRST205|does not exist|Could not find the table/i.test(error.message)) {
      return null
    }
    throw error
  }

  const route = routes?.[0]
  if (!route) return null

  const { data: stops, error: stopError } = await supabase
    .from('field_route_stops')
    .select('id,customer_id,status')
    .eq('route_id', route.id)

  if (stopError) {
    if (/schema cache|PGRST205|does not exist|Could not find the table/i.test(stopError.message)) {
      return {
        id: String(route.id),
        code: String(route.code),
        status: String(route.status),
        stops: [],
      }
    }
    throw stopError
  }

  return {
    id: String(route.id),
    code: String(route.code),
    status: String(route.status),
    stops: (stops || []).map((stop) => ({
      customerId: String(stop.customer_id),
      stopId: String(stop.id),
      status: (stop.status || 'pendiente') as StopStatus,
    })),
  }
}

export async function markStopVisited(
  supabase: SupabaseClient,
  sellerId: string,
  customerId: string,
) {
  const route = await fetchTodayRoute(supabase, sellerId)
  const stop = route?.stops.find((item) => item.customerId === customerId)
  if (!stop || stop.status === 'visitado') return
  // Paradas calculadas (geo) no tienen fila en field_route_stops.
  if (stop.id.startsWith('geo-stop:')) return
  const { error } = await supabase
    .from('field_route_stops')
    .update({ status: 'visitado' })
    .eq('id', stop.id)
  if (error) throw error
}
