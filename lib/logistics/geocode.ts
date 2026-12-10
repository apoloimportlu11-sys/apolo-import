import { isValidMapCoord } from "@/lib/logistics/map-geo";

export type GeocodeQueryInput = {
  address?: string | null;
  zone?: string | null;
  city?: string | null;
  name?: string | null;
  customerId?: string | null;
};

export type GeocodeResult = {
  lat: number;
  lng: number;
  displayName: string;
  query: string;
  precision: "street" | "zone" | "city";
};

function clean(value?: string | null) {
  return (value || "").replace(/\s+/g, " ").trim();
}

function normalizeZone(zone: string) {
  if (/^tambo$/i.test(zone)) return "El Tambo";
  if (/^el\s+tambo$/i.test(zone)) return "El Tambo";
  if (/^chilca$/i.test(zone)) return "Chilca";
  return zone;
}

function normalizeCity(city: string) {
  if (/^huancato$/i.test(city)) return "Huancayo";
  if (/^huancaio$/i.test(city)) return "Huancayo";
  return city;
}

/**
 * Consultas cortas y ordenadas: 1 calle → 1 zona → 1 ciudad.
 * Nominatim en Huancayo rara vez resuelve número de calle.
 */
export function buildGeocodeQueries(input: GeocodeQueryInput): string[] {
  const address = clean(input.address);
  const zoneRaw = clean(input.zone);
  const zone = zoneRaw ? normalizeZone(zoneRaw) : "";
  const cityRaw = clean(input.city);
  const city = cityRaw ? normalizeCity(cityRaw) : "";
  const queries: string[] = [];

  const push = (parts: string[]) => {
    const q = parts.filter(Boolean).join(", ").replace(/\s+/g, " ").trim();
    if (q && !queries.includes(q)) queries.push(q);
  };

  if (address) {
    push([address, zone || city || "Huancayo", "Junín", "Perú"]);
  }
  if (zone) {
    push([zone, "Huancayo", "Junín", "Perú"]);
  }
  if (city && city.toLowerCase() !== "huancayo") {
    push([city, "Junín", "Perú"]);
  }
  if (city) {
    push([city, "Perú"]);
  }
  push(["Huancayo", "Junín", "Perú"]);

  return queries;
}

export function buildGeocodeQuery(input: GeocodeQueryInput): string | null {
  return buildGeocodeQueries(input)[0] ?? null;
}

function hash01(seed: string) {
  let h = 2166136261;
  for (let i = 0; i < seed.length; i += 1) {
    h ^= seed.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) / 4294967295;
}

/** Separación ligera (~250–450 m) cuando varios caen en el mismo centro de zona. */
export function jitterCoords(
  lat: number,
  lng: number,
  seed: string,
  meters = 380
): { lat: number; lng: number } {
  const a = hash01(seed);
  const b = hash01(`${seed}:b`);
  const angle = a * Math.PI * 2;
  const radius = (0.35 + b * 0.65) * meters;
  const dLat = (radius * Math.cos(angle)) / 111_320;
  const dLng =
    (radius * Math.sin(angle)) /
    (111_320 * Math.cos((lat * Math.PI) / 180) || 1);
  return { lat: lat + dLat, lng: lng + dLng };
}

export function parseNominatimResult(
  payload: unknown,
  query: string,
  precision: GeocodeResult["precision"],
  customerId?: string | null
): GeocodeResult | null {
  if (!Array.isArray(payload) || payload.length === 0) return null;
  const first = payload[0] as {
    lat?: string;
    lon?: string;
    display_name?: string;
  };
  let lat = Number(first.lat);
  let lng = Number(first.lon);
  if (!isValidMapCoord(lat, lng)) return null;

  if (precision !== "street" && customerId) {
    const jittered = jitterCoords(lat, lng, customerId);
    lat = jittered.lat;
    lng = jittered.lng;
  }

  return {
    lat,
    lng,
    displayName: String(first.display_name || ""),
    query,
    precision,
  };
}
