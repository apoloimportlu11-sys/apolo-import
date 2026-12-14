import { Capacitor } from '@capacitor/core'
import { LocalNotifications } from '@capacitor/local-notifications'

const BREAK_END_ID = 4101

/** Android 13+ exige permiso para mostrar avisos (receso y notificación del GPS en segundo plano). */
export async function ensureNotificationPermission(): Promise<boolean> {
  if (!Capacitor.isNativePlatform()) return false
  try {
    const current = await LocalNotifications.checkPermissions()
    if (current.display === 'granted') return true
    const asked = await LocalNotifications.requestPermissions()
    return asked.display === 'granted'
  } catch {
    return false
  }
}

/** Avisa en el teléfono cuando se cumple la hora del receso (aunque la app esté en segundo plano). */
export async function scheduleBreakEndNotification(at: Date) {
  if (!Capacitor.isNativePlatform()) return
  try {
    if (!(await ensureNotificationPermission())) return
    await LocalNotifications.cancel({ notifications: [{ id: BREAK_END_ID }] })
    if (at.getTime() <= Date.now()) return
    await LocalNotifications.schedule({
      notifications: [
        {
          id: BREAK_END_ID,
          title: 'Terminó tu receso de almuerzo',
          body: 'Ya pasó la hora. Abre la app y toca «Terminar receso» para volver a la ruta.',
          schedule: { at, allowWhileIdle: true },
        },
      ],
    })
  } catch {
    /* sin notificaciones: la cuenta regresiva en pantalla sigue funcionando */
  }
}

export async function cancelBreakEndNotification() {
  if (!Capacitor.isNativePlatform()) return
  try {
    await LocalNotifications.cancel({ notifications: [{ id: BREAK_END_ID }] })
  } catch {
    /* ignorar */
  }
}
