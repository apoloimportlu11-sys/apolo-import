import type { SupabaseClient } from '@supabase/supabase-js'

/** Duración del receso de almuerzo (la fija el servidor; aquí solo se muestra). */
export const BREAK_MINUTES = 60

export type StaffBreak = {
  id: string
  userId: string
  breakDate: string
  startedAt: string
  plannedEndAt: string
  endedAt: string | null
  /** false = se terminó en menos de 2 min (no gasta el almuerzo del día). */
  counts: boolean
}

type BreakRow = {
  id: string
  user_id: string
  break_date: string
  started_at: string
  planned_end_at: string
  ended_at: string | null
  counts: boolean
}

const COLUMNS = 'id,user_id,break_date,started_at,planned_end_at,ended_at,counts'

function mapRow(row: BreakRow): StaffBreak {
  return {
    id: String(row.id),
    userId: String(row.user_id),
    breakDate: String(row.break_date),
    startedAt: String(row.started_at),
    plannedEndAt: String(row.planned_end_at),
    endedAt: row.ended_at ? String(row.ended_at) : null,
    counts: row.counts !== false,
  }
}

/** Día laboral en hora de Lima (YYYY-MM-DD), igual que el servidor. */
export function limaToday() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'America/Lima',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date())
}

export class BreakSchemaMissingError extends Error {
  constructor() {
    super('Falta ejecutar logistica/sql/026_staff_breaks.sql en Supabase.')
  }
}

function isSchemaMissing(message: string, code?: string) {
  return (
    code === 'PGRST202' ||
    code === 'PGRST205' ||
    /schema cache|does not exist|Could not find the (table|function)/i.test(message)
  )
}

/** Receso activo + el almuerzo de hoy (si ya lo tomó). */
export async function fetchBreakState(supabase: SupabaseClient, userId: string) {
  const { data, error } = await supabase
    .from('staff_breaks')
    .select(COLUMNS)
    .eq('user_id', userId)
    .eq('break_date', limaToday())
    .order('started_at', { ascending: false })
    .limit(5)
  if (error) {
    if (isSchemaMissing(error.message, error.code)) throw new BreakSchemaMissingError()
    throw error
  }
  const rows = ((data || []) as BreakRow[]).map(mapRow)
  const active = rows.find((row) => !row.endedAt) ?? null
  const counted = rows.find((row) => row.counts && row.endedAt) ?? null
  return { active, today: active ?? counted }
}

export async function startStaffBreak(
  supabase: SupabaseClient,
  position?: { lat: number; lng: number } | null,
) {
  const { data, error } = await supabase.rpc('staff_break_start', {
    p_lat: position?.lat ?? null,
    p_lng: position?.lng ?? null,
  })
  if (error) {
    if (isSchemaMissing(error.message, error.code)) throw new BreakSchemaMissingError()
    throw new Error(error.message || 'No se pudo iniciar el receso.')
  }
  return mapRow(data as BreakRow)
}

export async function endStaffBreak(supabase: SupabaseClient) {
  const { data, error } = await supabase.rpc('staff_break_end')
  if (error) {
    if (isSchemaMissing(error.message, error.code)) throw new BreakSchemaMissingError()
    throw new Error(error.message || 'No se pudo terminar el receso.')
  }
  return mapRow(data as BreakRow)
}

export function isNetworkError(err: unknown) {
  const message = err instanceof Error ? err.message : String(err ?? '')
  return (
    (typeof navigator !== 'undefined' && navigator.onLine === false) ||
    /failed to fetch|network|load failed|fetch failed|timeout/i.test(message)
  )
}
