import L from 'leaflet'

/**
 * Mapa base compartido por todas las pantallas:
 *  - Mosaicos guardados en el teléfono (Cache Storage): lo que ya viste se carga al instante
 *    y sigue visible sin señal.
 *  - Se ajusta solo cuando cambia el tamaño del contenedor (sin franjas grises).
 *  - Recuerda si la persona movió o hizo zoom, para que ningún refresco automático
 *    le vuelva a cambiar la vista.
 */

const TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
const CACHE_NAME = 'apolo-tiles-v1'
const MAX_CACHED_TILES = 4000

let putsSinceTrim = 0

async function trimCache(cache: Cache) {
  const keys = await cache.keys()
  const extra = keys.length - MAX_CACHED_TILES
  if (extra <= 0) return
  // keys() viene en orden de inserción: se borran los más antiguos.
  await Promise.all(keys.slice(0, extra).map((key) => cache.delete(key)))
}

async function tileObjectUrl(url: string): Promise<string> {
  if (typeof caches === 'undefined') return url
  try {
    const cache = await caches.open(CACHE_NAME)
    const hit = await cache.match(url)
    if (hit) return URL.createObjectURL(await hit.blob())
    const res = await fetch(url, { mode: 'cors' })
    if (!res.ok) return url
    void cache.put(url, res.clone()).then(() => {
      putsSinceTrim += 1
      if (putsSinceTrim >= 100) {
        putsSinceTrim = 0
        void trimCache(cache)
      }
    })
    return URL.createObjectURL(await res.blob())
  } catch {
    // Sin red y sin copia guardada: se intenta la URL normal (el navegador mostrará el hueco).
    return url
  }
}

class CachedTileLayer extends L.TileLayer {
  createTile(coords: L.Coords, done: L.DoneCallback): HTMLElement {
    const tile = document.createElement('img')
    tile.alt = ''
    tile.setAttribute('role', 'presentation')
    const remote = this.getTileUrl(coords)
    void tileObjectUrl(remote).then((src) => {
      tile.onload = () => {
        if (src.startsWith('blob:')) URL.revokeObjectURL(src)
        done(undefined, tile)
      }
      tile.onerror = () => {
        if (src.startsWith('blob:')) URL.revokeObjectURL(src)
        done(new Error('tile'), tile)
      }
      tile.src = src
    })
    return tile
  }
}

export type BaseMap = {
  map: L.Map
  /** true si la persona ya movió o hizo zoom a mano. */
  hasUserMoved: () => boolean
  destroy: () => void
}

export function createBaseMap(
  node: HTMLElement,
  options: { center: L.LatLngExpression; zoom: number },
): BaseMap {
  const map = L.map(node, { zoomControl: true, zoomSnap: 0.5, fadeAnimation: false }).setView(
    options.center,
    options.zoom,
  )
  new CachedTileLayer(TILE_URL, {
    attribution: '&copy; OpenStreetMap',
    maxZoom: 19,
    // Carga un anillo extra de mosaicos alrededor, para que no se vea vacío al mover.
    keepBuffer: 4,
    updateWhenIdle: false,
    crossOrigin: true,
  }).addTo(map)

  let moved = false
  const container = map.getContainer()
  const markMoved = () => {
    moved = true
  }
  container.addEventListener('pointerdown', markMoved)
  container.addEventListener('wheel', markMoved, { passive: true })

  const refit = () => map.invalidateSize()
  const observer = typeof ResizeObserver !== 'undefined' ? new ResizeObserver(refit) : null
  observer?.observe(container)
  requestAnimationFrame(refit)
  window.addEventListener('resize', refit)
  window.addEventListener('orientationchange', refit)

  return {
    map,
    hasUserMoved: () => moved,
    destroy: () => {
      observer?.disconnect()
      window.removeEventListener('resize', refit)
      window.removeEventListener('orientationchange', refit)
      container.removeEventListener('pointerdown', markMoved)
      container.removeEventListener('wheel', markMoved)
      map.remove()
    },
  }
}
