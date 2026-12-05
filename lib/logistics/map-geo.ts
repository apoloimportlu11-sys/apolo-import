/**
 * Centro por defecto: Huancayo (cartera de campo Tambo/Chilca).
 * La sede Lima (Las Flores SJL) no es el foco del mapa operativo.
 */
export const FIELD_MAP_DEFAULT_CENTER = {
  lat: -12.0686,
  lng: -75.2103,
} as const;

export const FIELD_MAP_DEFAULT_ZOOM = 13;

export type GeoPrecision = "street" | "zone" | "city" | "unknown";

const GEO_NOTE_PREFIX = "geo:";

export function isValidMapCoord(lat: unknown, lng: unknown): lat is number {
  if (typeof lat !== "number" || typeof lng !== "number") return false;
  if (!Number.isFinite(lat) || !Number.isFinite(lng)) return false;
  if (lat < -90 || lat > 90 || lng < -180 || lng > 180) return false;
  if (lat === 0 && lng === 0) return false;
  return true;
}

export function encodeGeoPrecisionNote(
  precision: GeoPrecision,
  extra?: string | null
): string {
  const base = `${GEO_NOTE_PREFIX}${precision}`;
  const rest = (extra || "").trim();
  if (!rest || rest.startsWith(GEO_NOTE_PREFIX)) return base;
  return `${base} · ${rest}`;
}

export function parseGeoPrecisionNote(
  note?: string | null
): GeoPrecision {
  const raw = (note || "").trim().toLowerCase();
  if (raw.startsWith(`${GEO_NOTE_PREFIX}street`)) return "street";
  if (raw.startsWith(`${GEO_NOTE_PREFIX}zone`)) return "zone";
  if (raw.startsWith(`${GEO_NOTE_PREFIX}city`)) return "city";
  return "unknown";
}

export function geoPrecisionLabel(precision: GeoPrecision): string {
  if (precision === "street") return "Exacta";
  if (precision === "zone" || precision === "city") return "Aproximada";
  return "Sin clasificar";
}

export function isApproximatePrecision(precision: GeoPrecision): boolean {
  return precision !== "street";
}
