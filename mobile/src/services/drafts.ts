/**
 * Borradores de formularios en IndexedDB.
 * Guardan texto y fotos (copiadas a ArrayBuffer: un `File` de la cámara de Android
 * apunta a un archivo temporal que puede desaparecer al cerrar la app).
 */

const DB_NAME = 'apolo-field-drafts'
const STORE = 'drafts'
const DB_VERSION = 1
/** Un borrador más viejo que esto se descarta. */
const MAX_AGE_MS = 7 * 24 * 60 * 60 * 1000

export type PackedFile = { name: string; type: string; buffer: ArrayBuffer }

export type DraftFiles = Record<string, File | File[] | null>

export type DraftSnapshot = {
  fields: Record<string, unknown>
  files?: DraftFiles
}

type StoredDraft = {
  key: string
  updatedAt: number
  fields: Record<string, unknown>
  files: Record<string, PackedFile | PackedFile[] | null>
}

const packCache = new WeakMap<File, Promise<PackedFile>>()

function packFile(file: File): Promise<PackedFile> {
  let cached = packCache.get(file)
  if (!cached) {
    cached = file.arrayBuffer().then((buffer) => ({
      name: file.name || 'foto.jpg',
      type: file.type || 'image/jpeg',
      buffer,
    }))
    packCache.set(file, cached)
  }
  return cached
}

function unpackFile(packed: PackedFile): File {
  return new File([packed.buffer], packed.name, { type: packed.type })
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
        db.createObjectStore(STORE, { keyPath: 'key' })
      }
    }
    req.onsuccess = () => resolve(req.result)
    req.onerror = () => reject(req.error || new Error('No se abrió IndexedDB'))
  })
}

async function run<T>(
  mode: IDBTransactionMode,
  fn: (store: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const db = await openDb()
  try {
    return await new Promise<T>((resolve, reject) => {
      const tx = db.transaction(STORE, mode)
      const req = fn(tx.objectStore(STORE))
      tx.oncomplete = () => resolve(req.result)
      tx.onerror = () => reject(tx.error || new Error('TX IndexedDB'))
      tx.onabort = () => reject(tx.error || new Error('TX IndexedDB abortada'))
    })
  } finally {
    db.close()
  }
}

export async function saveDraft(key: string, snapshot: DraftSnapshot): Promise<void> {
  const files: StoredDraft['files'] = {}
  for (const [name, value] of Object.entries(snapshot.files ?? {})) {
    if (!value) {
      files[name] = null
    } else if (Array.isArray(value)) {
      files[name] = await Promise.all(value.map(packFile))
    } else {
      files[name] = await packFile(value)
    }
  }
  const row: StoredDraft = {
    key,
    updatedAt: Date.now(),
    fields: snapshot.fields,
    files,
  }
  await run('readwrite', (store) => store.put(row))
}

export async function loadDraft(key: string): Promise<DraftSnapshot | null> {
  try {
    const row = (await run('readonly', (store) => store.get(key) as IDBRequest<StoredDraft | undefined>)) ?? null
    if (!row) return null
    if (Date.now() - row.updatedAt > MAX_AGE_MS) {
      void clearDraft(key)
      return null
    }
    const files: DraftFiles = {}
    for (const [name, value] of Object.entries(row.files ?? {})) {
      if (!value) files[name] = null
      else if (Array.isArray(value)) files[name] = value.map(unpackFile)
      else files[name] = unpackFile(value)
    }
    return { fields: row.fields ?? {}, files }
  } catch {
    return null
  }
}

export async function clearDraft(key: string): Promise<void> {
  try {
    await run('readwrite', (store) => store.delete(key))
  } catch {
    /* sin borrador que limpiar */
  }
}
