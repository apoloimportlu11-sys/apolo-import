/**
 * Fase A — sondas adicionales (solo lectura). Sin imprimir PII.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const env = Object.fromEntries(
  fs
    .readFileSync(path.join(root, ".env.local"), "utf8")
    .split(/\r?\n/)
    .filter((l) => l && !l.trim().startsWith("#") && l.includes("="))
    .map((l) => {
      const i = l.indexOf("=");
      let v = l.slice(i + 1).trim();
      if (
        (v.startsWith('"') && v.endsWith('"')) ||
        (v.startsWith("'") && v.endsWith("'"))
      )
        v = v.slice(1, -1);
      return [l.slice(0, i).trim(), v];
    })
);

const base = env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL;
const service = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY;

async function get(pathQs, prefer) {
  const res = await fetch(`${base}/rest/v1/${pathQs}`, {
    headers: {
      apikey: service,
      Authorization: `Bearer ${service}`,
      ...(prefer ? { Prefer: prefer } : {}),
    },
  });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {
    /* ignore */
  }
  return {
    status: res.status,
    range: res.headers.get("content-range"),
    json,
    body: String(text).replace(/\s+/g, " ").slice(0, 240),
  };
}

const out = { generatedAt: new Date().toISOString(), checks: {} };

// users columns baseline
out.checks.users_base = await get("users?select=id,name,email,role,is_active,created_at,updated_at&limit=5");
out.checks.users_roles = await get("users?select=role");
if (Array.isArray(out.checks.users_roles.json)) {
  const counts = {};
  for (const row of out.checks.users_roles.json) {
    counts[row.role] = (counts[row.role] || 0) + 1;
  }
  out.checks.users_role_counts = counts;
  out.checks.users_roles = { status: out.checks.users_roles.status, count: out.checks.users_roles.json.length };
}
if (Array.isArray(out.checks.users_base.json)) {
  out.checks.users_base = {
    status: out.checks.users_base.status,
    columnsPresent: ["id", "name", "email", "role", "is_active", "created_at", "updated_at"],
    sampleCount: out.checks.users_base.json.length,
  };
}

out.checks.users_missing_staff_cols = await get(
  "users?select=document_id,phone,employee_code,job_title,hire_date,must_change_password&limit=1"
);

out.checks.sales_visits_base = await get(
  "sales_visits?select=id,customer_id,seller_user_id,location_id,visited_at,checkin_lat,checkin_lng,outcome,notes,created_at,updated_at&limit=1"
);
out.checks.sales_visits_ext = await get(
  "sales_visits?select=checkout_at,checkout_lat,checkout_lng,validation_status,validated_by,field_route_stop_id&limit=1"
);

out.checks.customers_seller_stats = await get(
  "customers?select=id,default_seller_id&default_seller_id=not.is.null",
  "count=exact"
);
out.checks.customers_total = await get("customers?select=id&limit=1", "count=exact");
out.checks.assignments_total = await get("customer_assignments?select=id&limit=1", "count=exact");
out.checks.locations_total = await get("customer_locations?select=id&limit=1", "count=exact");
out.checks.visits_total = await get("sales_visits?select=id&limit=1", "count=exact");
out.checks.orders_total = await get("orders?select=id&limit=1", "count=exact");
out.checks.routes_total = await get("delivery_routes?select=id&limit=1", "count=exact");

// Strip any accidental emails from nested bodies
function scrub(o) {
  if (Array.isArray(o)) return o.map(scrub);
  if (o && typeof o === "object") {
    const n = {};
    for (const [k, v] of Object.entries(o)) {
      if (/email|phone|name|client_name|address/i.test(k) && typeof v === "string") n[k] = "[redacted]";
      else n[k] = scrub(v);
    }
    return n;
  }
  return o;
}

const cleaned = scrub(out);
const outPath = path.join(path.dirname(fileURLToPath(import.meta.url)), "_fase_a_probe2_result.json");
fs.writeFileSync(outPath, JSON.stringify(cleaned, null, 2));
console.log(JSON.stringify({ wrote: outPath, roles: cleaned.checks.users_role_counts }, null, 2));
