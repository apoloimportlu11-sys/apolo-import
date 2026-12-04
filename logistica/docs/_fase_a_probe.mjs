/**
 * Fase A — sonda de solo lectura (anon / opcional service).
 * No escribe en la BD. No imprime secretos.
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const envPath = path.join(root, ".env.local");

function loadEnv(file) {
  const out = {};
  if (!fs.existsSync(file)) return out;
  for (const line of fs.readFileSync(file, "utf8").split(/\r?\n/)) {
    if (!line || line.trim().startsWith("#")) continue;
    const i = line.indexOf("=");
    if (i < 1) continue;
    const k = line.slice(0, i).trim();
    let v = line.slice(i + 1).trim();
    if (
      (v.startsWith('"') && v.endsWith('"')) ||
      (v.startsWith("'") && v.endsWith("'"))
    ) {
      v = v.slice(1, -1);
    }
    out[k] = v;
  }
  return out;
}

const env = loadEnv(envPath);
const base = env.NEXT_PUBLIC_SUPABASE_URL || env.SUPABASE_URL || "";
const anon =
  env.NEXT_PUBLIC_SUPABASE_ANON_KEY ||
  env.NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY ||
  env.SUPABASE_PUBLISHABLE_KEY ||
  "";
const service = env.SUPABASE_SERVICE_ROLE_KEY || env.SUPABASE_SECRET_KEY || "";

const TABLES = [
  "users",
  "customers",
  "customer_assignments",
  "customer_locations",
  "sales_visits",
  "orders",
  "order_lines",
  "order_status_history",
  "delivery_routes",
  "route_stops",
  "warehouses",
  "warehouse_stock",
  "customer_workbooks",
  "pick_lists",
  "pick_list_lines",
  "stock_transfers",
  "stock_transfer_lines",
  "audit_events",
  "quotes",
  "field_routes",
  "field_route_stops",
  "gps_pings",
  "staff_teams",
  "staff_team_members",
  "account_activation_tokens",
  "visit_evidences",
  "field_incidents",
];

const COL_PROBE = {
  users: "id,name,email,role,is_active,document_id,phone,employee_code,created_at",
  customers:
    "id,name,document_id,address,is_active,default_seller_id,zone,city,phone,created_at",
  customer_assignments: "id,customer_id,seller_user_id,is_primary,assigned_by,created_at",
  customer_locations:
    "id,customer_id,label,address,city,lat,lng,is_primary,created_at",
  sales_visits:
    "id,customer_id,seller_user_id,location_id,visited_at,checkin_lat,checkin_lng,outcome,checkout_at,validation_status,field_route_stop_id,created_at",
  orders: "id,code,customer_id,seller_user_id,warehouse_id,status,created_at",
  delivery_routes: "id,code,driver_user_id,warehouse_id,status,route_date,created_at",
  route_stops: "id,route_id,order_id,sequence,status,created_at",
};

function short(s, n = 200) {
  return String(s || "")
    .replace(/\s+/g, " ")
    .slice(0, n);
}

async function probe(role, key, table, select = "*") {
  const url = `${base}/rest/v1/${table}?select=${encodeURIComponent(select)}&limit=1`;
  const res = await fetch(url, {
    headers: {
      apikey: key,
      Authorization: `Bearer ${key}`,
      Prefer: "count=exact",
    },
  });
  const text = await res.text();
  return {
    role,
    table,
    select,
    status: res.status,
    contentRange: res.headers.get("content-range"),
    body: short(text),
  };
}

const report = {
  generatedAt: new Date().toISOString(),
  projectHost: base ? new URL(base).host : null,
  postgresPasswordPresent: Boolean(env.POSTGRES_PASSWORD),
  postgresUrlPresent: Boolean(env.POSTGRES_URL_NON_POOLING),
  anonKeyPresent: Boolean(anon),
  serviceKeyPresent: Boolean(service),
  note: "Solo lectura REST. pg_policies requiere conexión Postgres (ausente).",
  anonProbes: [],
  serviceExistence: [],
  columnProbes: [],
};

if (!base || !anon) {
  console.error("Faltan URL o clave publishable en .env.local");
  process.exit(1);
}

for (const t of TABLES) {
  report.anonProbes.push(await probe("anon", anon, t));
}

if (service) {
  for (const t of TABLES) {
    report.serviceExistence.push(await probe("service", service, t));
  }
  for (const [t, cols] of Object.entries(COL_PROBE)) {
    report.columnProbes.push(await probe("service", service, t, cols));
  }
} else {
  report.serviceNote = "Sin service key en entorno; existencia de tablas no verificada vía service.";
}

const outPath = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "_fase_a_probe_result.json"
);
fs.writeFileSync(outPath, JSON.stringify(report, null, 2));
console.log(
  JSON.stringify(
    {
      wrote: outPath,
      host: report.projectHost,
      postgresPasswordPresent: report.postgresPasswordPresent,
      postgresUrlPresent: report.postgresUrlPresent,
      anonCount: report.anonProbes.length,
      serviceCount: report.serviceExistence.length,
      columnCount: report.columnProbes.length,
    },
    null,
    2
  )
);
