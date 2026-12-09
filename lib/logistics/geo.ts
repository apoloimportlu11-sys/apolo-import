import type { CoverageGeoJson } from "@/lib/logistics/coverage-zones";

export type LatLngPoint = { lat: number; lng: number };

/** Distancia en metros entre dos WGS84 (Haversine). */
export function haversineMeters(a: LatLngPoint, b: LatLngPoint): number {
  if (
    !Number.isFinite(a.lat) ||
    !Number.isFinite(a.lng) ||
    !Number.isFinite(b.lat) ||
    !Number.isFinite(b.lng)
  ) {
    return Number.NaN;
  }
  const R = 6371000;
  const toRad = (d: number) => (d * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

/**
 * Ray casting: punto (lng,lat) dentro de polígono GeoJSON.
 * Anillo exterior; no maneja agujeros.
 */
export function pointInPolygon(
  lng: number,
  lat: number,
  geojson: CoverageGeoJson | null | undefined
): boolean {
  const ring = geojson?.coordinates?.[0];
  if (!Array.isArray(ring) || ring.length < 3) return false;
  if (!Number.isFinite(lng) || !Number.isFinite(lat)) return false;

  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = Number(ring[i][0]);
    const yi = Number(ring[i][1]);
    const xj = Number(ring[j][0]);
    const yj = Number(ring[j][1]);
    if (!Number.isFinite(xi) || !Number.isFinite(yi) || !Number.isFinite(xj) || !Number.isFinite(yj)) {
      continue;
    }
    const intersect =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi + Number.EPSILON) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

/** True si el punto cae en al menos un polígono de cobertura. */
export function pointInAnyPolygon(
  lng: number,
  lat: number,
  zones: Array<{ geojson: CoverageGeoJson }>
): boolean {
  return zones.some((zone) => pointInPolygon(lng, lat, zone.geojson));
}
