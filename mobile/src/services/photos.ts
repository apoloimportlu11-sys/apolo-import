import { App } from '@capacitor/app'
import { Camera, CameraDirection, CameraErrorCode, MediaTypeSelection } from '@capacitor/camera'
import { Capacitor } from '@capacitor/core'

export type PhotoSource = 'camera' | 'gallery'

export type PickPhotoOptions = {
  source: PhotoSource
  /** 'user' = cámara frontal (selfie). */
  facing?: 'user' | 'environment'
  multiple?: boolean
  /** Máximo de fotos si `multiple` es true. */
  limit?: number
  /** Identifica el campo que pidió la foto, para recuperarla si Android mata la app. */
  slotId: string
}

const PENDING_SLOT_KEY = 'apolo-pending-photo-slot'
const QUALITY = 85
const MAX_SIDE = 1600

const CANCEL_CODES = new Set<string>([
  CameraErrorCode.TakePhotoCancelled,
  CameraErrorCode.ChooseMediaCancelled,
])
const PERMISSION_CODES = new Set<string>([
  CameraErrorCode.CameraPermissionDenied,
  CameraErrorCode.GalleryPermissionDenied,
])

function errorCode(err: unknown) {
  return typeof err === 'object' && err && 'code' in err ? String((err as { code: unknown }).code) : ''
}

function isCancel(err: unknown) {
  const code = errorCode(err)
  if (CANCEL_CODES.has(code)) return true
  const message = err instanceof Error ? err.message : String(err ?? '')
  return /cancel|canceled|cancelled|dismiss/i.test(message)
}

function rememberSlot(slotId: string) {
  try {
    localStorage.setItem(PENDING_SLOT_KEY, slotId)
  } catch {
    /* sin storage */
  }
}

function forgetSlot() {
  try {
    localStorage.removeItem(PENDING_SLOT_KEY)
  } catch {
    /* sin storage */
  }
}

function takePendingSlot() {
  try {
    const value = localStorage.getItem(PENDING_SLOT_KEY)
    localStorage.removeItem(PENDING_SLOT_KEY)
    return value
  } catch {
    return null
  }
}

async function uriToFile(webPath: string, fallbackName: string): Promise<File> {
  const response = await fetch(webPath)
  if (!response.ok) throw new Error('No se pudo leer la foto.')
  const blob = await response.blob()
  const type = blob.type || 'image/jpeg'
  const ext = type.includes('png') ? 'png' : 'jpg'
  // Copia en memoria: el archivo temporal de la cámara puede desaparecer.
  const buffer = await blob.arrayBuffer()
  return new File([buffer], `${fallbackName}-${Date.now()}.${ext}`, { type })
}

function pickFromInput(options: PickPhotoOptions): Promise<File[]> {
  return new Promise((resolve) => {
    const input = document.createElement('input')
    input.type = 'file'
    input.accept = 'image/*'
    if (options.multiple && options.source === 'gallery') input.multiple = true
    if (options.source === 'camera') input.setAttribute('capture', options.facing ?? 'environment')
    input.style.position = 'fixed'
    input.style.left = '-9999px'
    let settled = false
    const done = (files: File[]) => {
      if (settled) return
      settled = true
      input.remove()
      resolve(files)
    }
    input.addEventListener('change', () => done(Array.from(input.files ?? [])))
    input.addEventListener('cancel', () => done([]))
    document.body.appendChild(input)
    input.click()
  })
}

/**
 * Cámara o galería. En el APK usa @capacitor/camera (resiste que Android recargue la app);
 * en el navegador usa un <input type="file"> con o sin `capture`.
 */
export async function pickPhotos(options: PickPhotoOptions): Promise<File[]> {
  if (!Capacitor.isNativePlatform()) {
    const files = await pickFromInput(options)
    return options.multiple ? files.slice(0, options.limit ?? 5) : files.slice(0, 1)
  }

  rememberSlot(options.slotId)
  try {
    if (options.source === 'camera') {
      const result = await Camera.takePhoto({
        quality: QUALITY,
        targetWidth: MAX_SIDE,
        targetHeight: MAX_SIDE,
        correctOrientation: true,
        cameraDirection: options.facing === 'user' ? CameraDirection.Front : CameraDirection.Rear,
        saveToGallery: false,
      })
      const src = result.webPath || (result.uri ? Capacitor.convertFileSrc(result.uri) : '')
      if (!src) return []
      return [await uriToFile(src, options.slotId.replace(/[^\w-]+/g, '-'))]
    }

    const result = await Camera.chooseFromGallery({
      mediaType: MediaTypeSelection.Photo,
      allowMultipleSelection: Boolean(options.multiple),
      limit: options.multiple ? options.limit ?? 5 : 1,
      quality: QUALITY,
      targetWidth: MAX_SIDE,
      targetHeight: MAX_SIDE,
    })
    const items = (result.results ?? []).slice(0, options.multiple ? options.limit ?? 5 : 1)
    const files: File[] = []
    for (const item of items) {
      const src = item.webPath || (item.uri ? Capacitor.convertFileSrc(item.uri) : '')
      if (src) files.push(await uriToFile(src, options.slotId.replace(/[^\w-]+/g, '-')))
    }
    return files
  } catch (err) {
    if (isCancel(err)) return []
    if (PERMISSION_CODES.has(errorCode(err))) {
      throw new Error('La app no tiene permiso para la cámara o las fotos. Actívalo en Ajustes del teléfono.')
    }
    throw err instanceof Error ? err : new Error('No se pudo obtener la foto.')
  } finally {
    forgetSlot()
  }
}

/* ---------- Foto recuperada cuando Android mata la app mientras está la cámara ---------- */

type RestoredPhoto = { slotId: string; file: File }
const restoredBuffer: RestoredPhoto[] = []
const restoredListeners = new Set<(photo: RestoredPhoto) => void>()
let restoreStarted = false

type RestoredPayload = {
  pluginId?: string
  methodName?: string
  success?: boolean
  data?: { webPath?: string; uri?: string; results?: Array<{ webPath?: string; uri?: string }> }
}

function emitRestored(photo: RestoredPhoto) {
  if (restoredListeners.size === 0) {
    restoredBuffer.push(photo)
    return
  }
  restoredListeners.forEach((listener) => listener(photo))
}

/** Llamar una sola vez al arrancar la app (main.tsx). */
export function initPhotoRestore() {
  if (restoreStarted || !Capacitor.isNativePlatform()) return
  restoreStarted = true
  void App.addListener('appRestoredResult', (event) => {
    const payload = event as RestoredPayload
    if (payload.pluginId !== 'Camera' || !payload.success || !payload.data) return
    const slotId = takePendingSlot()
    if (!slotId) return
    const items = payload.data.results ?? [payload.data]
    for (const item of items) {
      const src = item.webPath || (item.uri ? Capacitor.convertFileSrc(item.uri) : '')
      if (!src) continue
      void uriToFile(src, slotId.replace(/[^\w-]+/g, '-'))
        .then((file) => emitRestored({ slotId, file }))
        .catch(() => undefined)
    }
  })
}

/** Suscribe un campo a fotos recuperadas. Entrega primero las que llegaron antes de montarse. */
export function subscribeRestoredPhotos(slotId: string, listener: (file: File) => void) {
  const wrapped = (photo: RestoredPhoto) => {
    if (photo.slotId === slotId) listener(photo.file)
  }
  for (let i = restoredBuffer.length - 1; i >= 0; i -= 1) {
    if (restoredBuffer[i].slotId === slotId) {
      const [photo] = restoredBuffer.splice(i, 1)
      listener(photo.file)
    }
  }
  restoredListeners.add(wrapped)
  return () => {
    restoredListeners.delete(wrapped)
  }
}
