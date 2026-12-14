import type { SupabaseClient } from '@supabase/supabase-js'
import {
  checkoutFieldVisit,
  createFieldVisit,
  isRetryableSyncError,
  uploadFieldVisitEvidence,
} from './visits.ts'

const DB_NAME = 'apolo-field-offline'
const STORE = 'pending_visits'
const DB_VERSION = 1

export type PendingVisitEvidence = {
  name: string
  type: string
  buffer: ArrayBuffer
  kind?: 'evidencia' | 'selfie'
}

export type PendingVisitJob = {
  id: string
  createdAt: string
  sellerId: string
  customerId: string
  outcome: string
  notes: string
  markVisited: boolean
  closes: boolean
  presenceOverride?: boolean
  /** Ubicación verificada al registrar (no la del momento de sincronizar). */
  checkin?: { lat: number; lng: number } | null
  evidences: PendingVisitEvidence[]
  /** Si ya existe visita online, solo sube evidencias (no duplica). */
  existingVisitId?: string
  status: 'pending' | 'error'
  lastError?: string
}

function openDb(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    if (typeof indexedDB === 'undefined') {
      reject(new Error('IndexedDB no disponible'))
      return
    }
    const req = indexedDB.open(DB_NAME, DB_VERSION)
    req.onupgradeneeded = () => {
      const db = req.result
      if (!db.objectStoreNames.contains(STORE)) {
        db.createObjectStore(STORE, { keyPath: 'id' })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error || new Error('No se abrió IndexedDB'))
  })
}

async function withStore<T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => Promise<T> | T,
): Promise<T> {
  const db = await openDb()
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, mode)
    const store = tx.objectStore(STORE)
    Promise.resolve(fn(store))
      .then((value) => {
        tx.oncomplete = () => resolve(value)
        tx.onerror = () => reject(tx.error || new Error('TX IndexedDB'))
      })
      .catch(reject)
  })
}

function idbReq<T>(req: IDBRequest<T>): Promise<T> {
  return new Promise((resolve, reject) => {
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error || new Error('IDB request failed'))
  })
}

export async function fileToPendingEvidence(
  file: File,
  kind: 'evidencia' | 'selfie' = 'evidencia',
): Promise<PendingVisitEvidence> {
  const buffer = await file.arrayBuffer()
  const name =
    kind === 'selfie'
      ? file.name?.startsWith('selfie-')
        ? file.name
        : `selfie-${file.name || 'checkin.jpg'}`
      : file.name || 'evidencia.jpg'
  return { name, type: file.type || 'image/jpeg', buffer, kind }
}

export async function enqueuePendingVisit(job: Omit<PendingVisitJob, 'id' | 'createdAt' | 'status'>) {
  const row: PendingVisitJob = {
    ...job,
    id: crypto.randomUUID(),
    createdAt: new Date().toISOString(),
    status: 'pending',
  }
  await withStore('readwrite', (store) => idbReq(store.put(row)))
  return row
}

export async function listPendingVisits(): Promise<PendingVisitJob[]> {
  try {
    const rows = await withStore('readonly', (store) => idbReq(store.getAll() as IDBRequest<PendingVisitJob[]>))
    return (rows || []).sort((a, b) => a.createdAt.localeCompare(b.createdAt))
  } catch {
    return []
  }
}

export async function countPendingVisits() {
  const rows = await listPendingVisits()
  return rows.length
}

export async function removePendingVisit(id: string) {
  await withStore('readwrite', (store) => idbReq(store.delete(id)))
}

function evidenceToFile(item: PendingVisitEvidence) {
  return new File([item.buffer], item.name, { type: item.type })
}

let flushing = false

export async function flushPendingVisits(supabase: SupabaseClient): Promise<{
  flushed: number
  remaining: number
  errors: string[]
}> {
  if (flushing) return { flushed: 0, remaining: await countPendingVisits(), errors: [] }
  if (typeof navigator !== 'undefined' && navigator.onLine === false) {
    return { flushed: 0, remaining: await countPendingVisits(), errors: ['Sin conexión'] }
  }

  flushing = true
  let flushed = 0
  const errors: string[] = []
  try {
    const jobs = await listPendingVisits()
    for (const job of jobs) {
      try {
        let visitId = job.existingVisitId || ''
        if (!visitId) {
          const created = await createFieldVisit(supabase, {
            sellerId: job.sellerId,
            customerId: job.customerId,
            outcome: job.outcome,
            notes: job.notes,
            markVisited: job.markVisited,
            presenceOverride: Boolean(job.presenceOverride),
            position: job.checkin ?? null,
            visitedAt: job.createdAt,
          })
          visitId = created.id
          if (job.closes) {
            try {
              await checkoutFieldVisit(supabase, visitId)
            } catch {
              /* checkout opcional */
            }
          }
        }
        for (const evidence of job.evidences.slice(0, 6)) {
          const kind =
            evidence.kind === 'selfie' || /^selfie-/i.test(evidence.name)
              ? 'selfie'
              : 'evidencia'
          await uploadFieldVisitEvidence(supabase, {
            visitId,
            userId: job.sellerId,
            file: evidenceToFile(evidence),
            kind,
          })
        }
        await removePendingVisit(job.id)
        flushed += 1
      } catch (err) {
        const message = err instanceof Error ? err.message : 'Sync falló'
        errors.push(message)
        if (!isRetryableSyncError(err)) {
          // Marca error permanente en la fila
          const updated: PendingVisitJob = {
            ...job,
            status: 'error',
            lastError: message,
          }
          await withStore('readwrite', (store) => idbReq(store.put(updated)))
        }
        break
      }
    }
  } finally {
    flushing = false
  }
  return { flushed, remaining: await countPendingVisits(), errors }
}

export function isProbablyOffline() {
  return typeof navigator !== 'undefined' && navigator.onLine === false
}
