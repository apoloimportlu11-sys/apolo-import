import { CapacitorHttp, Capacitor } from '@capacitor/core'
import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * Cola local de puntos GPS. Cada punto se guarda en el teléfono y se sube por lotes:
 * así el recorrido no tiene huecos si no hay señal o si Android duerme la app.
 */

const DB_NAME = 'apolo-gps-queue'
const STORE = 'pings'
const DB_VERSION = 1
const MAX_QUEUED = 5000
const BATCH = 100

export type QueuedPing = {
  /** UUID generado en el teléfono: un reintento no duplica el punto. */
  id: string
  user_id: string
  lat: number
  lng: number
  accuracy_m: number | null
  recorded_at: string
  source: 'foreground' | 'background'
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no disponible'))
      return
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      if (!req.result.objectStoreNames.contains(STORE)) {
        req.result.createObjectStore(STORE, { keyPath: 'id' })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error || new Error('No se abrió IndexedDB'))
  })
}

async function tx<T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb()
  try {
    return await new Promise<T>((resolve, reject) => {
      const t = db.transaction(STORE, mode)
      const req = fn(t.objectStore(STORE))
      t.oncomplete = () => resolve(req.result)
      t.onerror = () => reject(t.error || new Error('TX IndexedDB'))
      t.onabort = () => reject(t.error || new Error('TX IndexedDB abortada'))
    })
  } finally {
    db.close()
  }
}

export async function enqueuePing(ping: Omit<QueuedPing, 'id'>) {
  const row: QueuedPing = { ...ping, id: crypto.randomUUID() }
  await tx('readwrite', (store) => store.put(row))
  // Tope: si hay demasiados pendientes se descartan los más viejos.
  const total = await countQueuedPings()
  if (total > MAX_QUEUED) {
    const all = await listQueuedPings(total)
    const extra = all.slice(0, total - MAX_QUEUED).map((p) => p.id)
    await removePings(extra)
  }
  return row
}

export async function listQueuedPings(limit = BATCH): Promise<QueuedPing[]> {
  try {
    const rows = await tx('readonly', (store) => store.getAll() as IDBRequest<QueuedPing[]>)
    return (rows || [])
      .sort((a, b) => a.recorded_at.localeCompare(b.recorded_at))
      .slice(0, limit)
  } catch {
    return []
  }
}

export async function countQueuedPings() {
  try {
    return await tx('readonly', (store) => store.count())
  } catch {
    return 0
  }
}

export async function removePings(ids: string[]) {
  if (!ids.length) return
  const db = await openDb()
  try {
    await new Promise<void>((resolve, reject) => {
      const t = db.transaction(STORE, 'readwrite')
      const store = t.objectStore(STORE)
      for (const id of ids) store.delete(id)
      t.oncomplete = () => resolve()
      t.onerror = () => reject(t.error || new Error('TX IndexedDB'))
    })
  } finally {
    db.close()
  }
}

type UploadResult = { ok: true } | { ok: false; schemaMissing: boolean; message: string }

async function uploadBatch(supabase: SupabaseClient, rows: QueuedPing[]): Promise<UploadResult> {
  const schemaRegex = /schema cache|PGRST205|does not exist|Could not find the table/i

  if (Capacitor.isNativePlatform()) {
    // HTTP nativo: Android frena las peticiones del WebView tras ~5 min en segundo plano.
    const url = import.meta.env.VITE_SUPABASE_URL?.trim()
    const key = import.meta.env.VITE_SUPABASE_ANON_KEY?.trim()
    const { data } = await supabase.auth.getSession()
    const token = data.session?.access_token
    if (!url || !key || !token) {
      return { ok: false, schemaMissing: false, message: 'Sin sesión para enviar la ubicación' }
    }
    const response = await CapacitorHttp.request({
      url: `${url.replace(/\/$/, '')}/rest/v1/gps_pings?on_conflict=id`,
      method: 'POST',
      headers: {
        apikey: key,
        Authorization: `Bearer ${token}`,
        'Content-Type': 'application/json',
        Prefer: 'resolution=ignore-duplicates,return=minimal',
      },
      data: rows,
    })
    if (response.status >= 200 && response.status < 300) return { ok: true }
    const detail = typeof response.data === 'string' ? response.data : JSON.stringify(response.data ?? '')
    return {
      ok: false,
      schemaMissing: schemaRegex.test(detail),
      message: `No se pudo enviar la ubicación (${response.status})`,
    }
  }

  const { error } = await supabase
    .from('gps_pings')
    .upsert(rows, { onConflict: 'id', ignoreDuplicates: true })
  if (!error) return { ok: true }
  return {
    ok: false,
    schemaMissing: schemaRegex.test(error.message),
    message: error.message || 'No se pudo enviar la ubicación',
  }
}

let flushing = false

/** Sube la cola por lotes. Devuelve cuántos puntos se enviaron y cuántos quedan. */
export async function flushPingQueue(supabase: SupabaseClient): Promise<{
  sent: number
  remaining: number
  error: string | null
  schemaMissing: boolean
}> {
  if (flushing) return { sent: 0, remaining: await countQueuedPings(), error: null, schemaMissing: false }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { sent: 0, remaining: await countQueuedPings(), error: null, schemaMissing: false }
  }
  flushing = true
  let sent = 0
  try {
    for (let guard = 0; guard < 50; guard += 1) {
      const rows = await listQueuedPings(BATCH)
      if (!rows.length) break
      const result = await uploadBatch(supabase, rows)
      if (!result.ok) {
        return {
          sent,
          remaining: await countQueuedPings(),
          error: result.message,
          schemaMissing: result.schemaMissing,
        }
      }
      await removePings(rows.map((r) => r.id))
      sent += rows.length
    }
    return { sent, remaining: await countQueuedPings(), error: null, schemaMissing: false }
  } catch (err) {
    return {
      sent,
      remaining: await countQueuedPings(),
      error: err instanceof Error ? err.message : 'No se pudo enviar la ubicación',
      schemaMissing: false,
    }
  } finally {
    flushing = false
  }
}
