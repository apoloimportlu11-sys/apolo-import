/**
 * Rellena GPS de paradas sin destino (Nominatim).
 * Uso: node --env-file=.env.local scripts/backfill-route-stop-gps.mjs
 */
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
const secret = process.env.SUPABASE_SERVICE_ROLE_KEY;
const admin = createClient(url, secret, { auth: { persistSession: false } });

function normalizeCity(city) {
  if (/^huancato$/i.test(city || "")) return "Huancayo";
  return city || "Huancayo";
}

async function geocode({ address, city, name }) {
  const queries = [];
  const c = normalizeCity(city);
  if (address) queries.push(`${address}, ${c}, Junín, Perú`);
  if (c) queries.push(`${c}, Junín, Perú`);
  queries.push("Huancayo, Junín, Perú");

  for (const q of queries) {
    const u = new URL("https://nominatim.openstreetmap.org/search");
    u.searchParams.set("q", q);
    u.searchParams.set("format", "json");
    u.searchParams.set("limit", "1");
    u.searchParams.set("countrycodes", "pe");
    const res = await fetch(u, {
      headers: {
        Accept: "application/json",
        "User-Agent": "ApoloLogistica/1.0 (backfill-route-stop-gps)",
      },
    });
    if (!res.ok) continue;
    const json = await res.json();
    if (!Array.isArray(json) || !json[0]) continue;
    const lat = Number(json[0].lat);
    const lng = Number(json[0].lon);
    if (Number.isFinite(lat) && Number.isFinite(lng)) {
      return { lat, lng, query: q };
    }
  }
  return null;
}

const { data: stops, error } = await admin
  .from("route_stops")
  .select("id,client_name,address,city,checkin_lat,checkin_lng,order_id")
  .is("checkin_lat", null);

if (error) {
  console.error(error.message);
  process.exit(1);
}

let updated = 0;
for (const stop of stops || []) {
  if (stop.checkin_lat != null && stop.checkin_lng != null) continue;

  const geo = await geocode({
    address: stop.address,
    city: stop.city,
    name: stop.client_name,
  });
  if (!geo) {
    console.log("skip", stop.id, stop.client_name);
    continue;
  }

  const { error: updError } = await admin
    .from("route_stops")
    .update({
      checkin_lat: geo.lat,
      checkin_lng: geo.lng,
      updated_at: new Date().toISOString(),
    })
    .eq("id", stop.id);
  if (updError) {
    console.log("fail", stop.id, updError.message);
    continue;
  }
  updated += 1;
  console.log("ok", stop.client_name || stop.id, geo.query, geo.lat, geo.lng);
  await new Promise((r) => setTimeout(r, 1100));
}

console.log(JSON.stringify({ updated, scanned: (stops || []).length }, null, 2));
