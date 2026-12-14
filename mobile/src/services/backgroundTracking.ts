import { Capacitor, registerPlugin } from '@capacitor/core'
import type {
  BackgroundGeolocationPlugin,
  CallbackError,
  Location,
} from '@capacitor-community/background-geolocation'
import { ensureNotificationPermission } from './notifications.ts'

const BackgroundGeolocation = registerPlugin<BackgroundGeolocationPlugin>('BackgroundGeolocation')

export type BackgroundFix = {
  lat: number
  lng: number
  accuracy: number
  time: number
}

export type BackgroundError = 'permission' | 'unavailable'

/** true en el APK: el seguimiento sigue con la pantalla bloqueada. */
export function backgroundTrackingAvailable() {
  return Capacitor.isNativePlatform()
}

/**
 * Seguimiento en segundo plano (servicio nativo con notificación fija).
 * Devuelve la función que lo detiene.
 */
export async function startBackgroundTracking(
  onFix: (fix: BackgroundFix) => void,
  onError: (kind: BackgroundError, message: string) => void,
): Promise<() => Promise<void>> {
  // Sin este permiso Android 13+ no muestra la notificación y mata el servicio.
  await ensureNotificationPermission()

  const id = await BackgroundGeolocation.addWatcher(
    {
      backgroundTitle: 'Apolo registrando tu recorrido',
      backgroundMessage: 'Tu ubicación se comparte con logística durante la jornada.',
      requestPermissions: true,
      stale: false,
      distanceFilter: 25,
    },
    (location?: Location, error?: CallbackError) => {
      if (error) {
        if (error.code === 'NOT_AUTHORIZED') {
          onError(
            'permission',
            'La app no tiene permiso de ubicación. Actívalo en Ajustes del teléfono.',
          )
        } else {
          onError('unavailable', error.message || 'No se pudo leer el GPS.')
        }
        return
      }
      if (!location) return
      onFix({
        lat: location.latitude,
        lng: location.longitude,
        accuracy: location.accuracy,
        time: location.time ?? Date.now(),
      })
    },
  )

  return async () => {
    try {
      await BackgroundGeolocation.removeWatcher({ id })
    } catch {
      /* ya detenido */
    }
  }
}

export function openLocationSettings() {
  void BackgroundGeolocation.openSettings().catch(() => undefined)
}
