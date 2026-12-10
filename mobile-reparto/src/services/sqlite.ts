import { CapacitorSQLite } from '@capacitor-community/sqlite'
import { Capacitor } from '@capacitor/core'

export type OfflineStoreStatus = {
  ready: false
  reason: string
}

/**
 * El plugin queda referenciado para Android.
 * Offline de visitas/evidencias usa IndexedDB (`offlineQueue.ts`), no SQLite.
 */
export function prepareOfflineStore(): OfflineStoreStatus {
  const pluginInstalled = typeof CapacitorSQLite.createConnection === 'function'
  if (!pluginInstalled) {
    return { ready: false, reason: 'El plugin SQLite no quedó registrado.' }
  }
  if (!Capacitor.isNativePlatform()) {
    return {
      ready: false,
      reason: 'SQLite está en el proyecto. En el navegador no se abre la base y no hay sincronización.',
    }
  }
  return {
    ready: false,
    reason: 'En Android el plugin está instalado. No se crea la base ni se sincroniza.',
  }
}
