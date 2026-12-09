/**
 * Diagnóstico: cartera ∩ cobertura para vendedores con zona asignada.
 * Uso: node --env-file=.env.local scripts/diagnose-today-route.mjs
 */
import { createClient } from "@supabase/supabase-js";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.SUPABASE_URL;
const key =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  process.env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY;

if (!url || !key) {
  console.error("Faltan SUPABASE_URL / KEY en env");
  process.exit(1);
}

const supabase = createClient(url, key, {
  auth: { persistSession: false, autoRefreshToken: false },
});

function pointInPolygon(lng, lat, geojson) {
  let ring = null;
  const g = geojson;
  if (!g) return false;
  if (g.type === "Feature" && g.geometry) {
    ring = g.geometry.coordinates?.[0];
  } else if (g.type === "FeatureCollection" && g.features?.[0]) {
    ring = g.features[0].geometry?.coordinates?.[0];
  } else if (g.type === "Polygon") {
    ring = g.coordinates?.[0];
  } else if (Array.isArray(g.coordinates?.[0])) {
    ring = g.coordinates[0];
  }
  if (!Array.isArray(ring) || ring.length < 3) return false;
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const xi = Number(ring[i][0]);
    const yi = Number(ring[i][1]);
    const xj = Number(ring[j][0]);
    const yj = Number(ring[j][1]);
    if (![xi, yi, xj, yj].every(Number.isFinite)) continue;
    const intersect =
      yi > lat !== yj > lat &&
      lng < ((xj - xi) * (lat - yi)) / (yj - yi + Number.EPSILON) + xi;
    if (intersect) inside = !inside;
  }
  return inside;
}

function ringStats(geojson) {
  const g = geojson;
  let ring = null;
  let shape = g?.type || typeof g;
  if (g?.type === "Feature") {
    shape = `Feature>${g.geometry?.type}`;
    ring = g.geometry?.coordinates?.[0];
  } else if (g?.type === "FeatureCollection") {
    shape = `FeatureCollection>${g.features?.[0]?.geometry?.type}`;
    ring = g.features?.[0]?.geometry?.coordinates?.[0];
  } else if (g?.type === "Polygon") {
    ring = g.coordinates?.[0];
  } else if (Array.isArray(g?.coordinates?.[0])) {
    ring = g.coordinates[0];
  }
  if (!ring?.length) return { shape, verts: 0 };
  const lngs = ring.map((p) => Number(p[0]));
  const lats = ring.map((p) => Number(p[1]));
  return {
    shape,
    verts: ring.length,
    lngMin: Math.min(...lngs),
    lngMax: Math.max(...lngs),
    latMin: Math.min(...lats),
    latMax: Math.max(...lats),
    sample: ring.slice(0, 2),
  };
}

const { data: zones, error: zErr } = await supabase
  .from("coverage_zones")
  .select("id,name,is_active,geojson,updated_at")
  .order("updated_at", { ascending: false })
  .limit(10);
if (zErr) {
  console.error("zones", zErr.message);
  process.exit(1);
}

console.log("\n=== ZONAS RECIENTES ===");
for (const z of zones || []) {
  console.log({
    id: z.id,
    name: z.name,
    active: z.is_active,
    ...ringStats(z.geojson),
  });
}

const { data: assigns } = await supabase
  .from("coverage_zone_assignments")
  .select("zone_id,user_id");

const sellerIds = [...new Set((assigns || []).map((a) => a.user_id))];
const { data: users } = await supabase
  .from("users")
  .select("id,name,email,role")
  .in("id", sellerIds.length ? sellerIds : ["00000000-0000-0000-0000-000000000000"]);

const userMap = new Map((users || []).map((u) => [u.id, u]));

console.log("\n=== ASIGNACIONES ZONA→VENDEDOR ===");
for (const a of assigns || []) {
  const u = userMap.get(a.user_id);
  const z = (zones || []).find((x) => x.id === a.zone_id);
  console.log({
    zone: z?.name || a.zone_id,
    seller: u?.name || a.user_id,
    role: u?.role,
  });
}

const targetSellers = sellerIds.length
  ? sellerIds
  : (
      await supabase
        .from("users")
        .select("id")
        .eq("role", "vendor")
        .eq("is_active", true)
        .limit(5)
    ).data?.map((u) => u.id) || [];

for (const sellerId of targetSellers) {
  const seller = userMap.get(sellerId) || { id: sellerId, name: "?" };
  const sellerZones = (assigns || [])
    .filter((a) => a.user_id === sellerId)
    .map((a) => (zones || []).find((z) => z.id === a.zone_id))
    .filter(Boolean)
    .filter((z) => z.is_active);

  // Si la zona no está en el top 10, cargar
  const missingIds = (assigns || [])
    .filter((a) => a.user_id === sellerId)
    .map((a) => a.zone_id)
    .filter((id) => !sellerZones.some((z) => z.id === id));
  if (missingIds.length) {
    const { data: more } = await supabase
      .from("coverage_zones")
      .select("id,name,is_active,geojson")
      .in("id", missingIds)
      .eq("is_active", true);
    sellerZones.push(...(more || []));
  }

  const { data: portfolio } = await supabase
    .from("customer_assignments")
    .select("customer_id")
    .eq("seller_user_id", sellerId);

  const ids = [...new Set((portfolio || []).map((p) => String(p.customer_id)))];
  let customers = [];
  let locs = [];
  if (ids.length) {
    const cRes = await supabase
      .from("customers")
      .select("id,name,zone,city,is_active")
      .in("id", ids)
      .neq("is_active", false);
    customers = cRes.data || [];
    const lRes = await supabase
      .from("customer_locations")
      .select("customer_id,lat,lng,is_primary")
      .in("customer_id", ids);
    locs = lRes.data || [];
  }

  const locMap = new Map();
  for (const loc of locs) {
    if (loc.lat == null || loc.lng == null) continue;
    const cur = locMap.get(loc.customer_id);
    if (!cur || loc.is_primary) {
      locMap.set(loc.customer_id, {
        lat: Number(loc.lat),
        lng: Number(loc.lng),
      });
    }
  }

  console.log(`\n=== VENDEDOR ${seller.name || sellerId} ===`);
  console.log({
    zones: sellerZones.map((z) => z.name),
    portfolioCount: customers.length,
  });

  let inZone = 0;
  let noCoords = 0;
  let outside = 0;
  let swappedHit = 0;

  for (const c of customers) {
    const geo = locMap.get(c.id);
    if (!geo) {
      noCoords += 1;
      console.log(`  - ${c.name}: SIN GPS`);
      continue;
    }
    const hit = sellerZones.some((z) =>
      pointInPolygon(geo.lng, geo.lat, z.geojson)
    );
    const hitSwapped = sellerZones.some((z) =>
      pointInPolygon(geo.lat, geo.lng, z.geojson)
    );
    if (hit) inZone += 1;
    else outside += 1;
    if (!hit && hitSwapped) swappedHit += 1;
    console.log({
      name: c.name,
      lat: geo.lat,
      lng: geo.lng,
      city: c.city,
      zoneField: c.zone,
      inside: hit,
      insideIfLatLngSwapped: hitSwapped,
    });
  }

  console.log("RESUMEN", {
    inZone,
    outside,
    noCoords,
    swappedWouldFix: swappedHit,
    missingCoverage: sellerZones.length === 0,
  });
}

console.log("\nDone.");
