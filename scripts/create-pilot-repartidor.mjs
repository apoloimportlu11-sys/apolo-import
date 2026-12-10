/**
 * Crea cuenta piloto para Apolo Repartidor.
 * Uso: node --env-file=.env.local scripts/create-pilot-repartidor.mjs
 *
 * Si users_role_check aún no incluye repartidor, crea rol admin (válido en la app)
 * y avisa que hay que aplicar logistica/sql/022_users_role_staff.sql
 */
import { createClient } from "@supabase/supabase-js";
import { randomInt } from "crypto";

const url = process.env.NEXT_PUBLIC_SUPABASE_URL || process.env.VITE_SUPABASE_URL;
const secret =
  process.env.SUPABASE_SERVICE_ROLE_KEY ||
  process.env.SUPABASE_SECRET_KEY ||
  process.env.SUPABASE_SERVICE_KEY;

if (!url || !secret) {
  console.error("Falta URL o service role en .env.local");
  process.exit(1);
}

const admin = createClient(url, secret, { auth: { persistSession: false } });

const NAME = "Repartidor Piloto";
const CODE = "REPPILOTO001";
const EMAIL = `${CODE.toLowerCase()}@personal.apolo.invalid`;
const PHONE = "999888777";
const DOCUMENT = "900000001";
const PHOTO =
  "https://api.dicebear.com/9.x/initials/svg?seed=RP&backgroundColor=c90012&textColor=ffffff";

function accessKeyFor(name) {
  const letter =
    name
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toUpperCase()
      .replace(/[^A-Z]/g, "")
      .charAt(0) || "A";
  return `${randomInt(0, 1_000_000).toString().padStart(6, "0")}${letter}`;
}

async function roleAllowed(role) {
  const id = crypto.randomUUID();
  const email = `roleprobe-${id.slice(0, 8)}@t.invalid`;
  const r = await admin.from("users").insert({
    id,
    name: "probe",
    email,
    role,
    is_active: false,
  });
  if (!r.error) {
    await admin.from("users").delete().eq("id", id);
    return true;
  }
  if (/users_role_check/i.test(r.error.message || "")) return false;
  // Otro error (p.ej. FK): asumimos que el rol podría ser válido
  return !/check constraint/i.test(r.error.message || "");
}

const wantRole = "repartidor";
const canRepartidor = await roleAllowed(wantRole);
const role = canRepartidor ? "repartidor" : "admin";

const accessKey = accessKeyFor(NAME);

const existing = await admin
  .from("users")
  .select("id,name,email,role,employee_code,is_active")
  .or(`employee_code.ilike.${CODE},email.ilike.${EMAIL}`)
  .maybeSingle();

if (existing.error && !/multiple/i.test(existing.error.message || "")) {
  // ignore empty
}

if (existing.data?.id) {
  const updAuth = await admin.auth.admin.updateUserById(existing.data.id, {
    password: accessKey,
    ban_duration: "none",
  });
  if (updAuth.error) {
    console.error(updAuth.error.message);
    process.exit(1);
  }
  const upd = await admin
    .from("users")
    .update({
      role,
      is_active: true,
      phone: PHONE,
      photo_url: PHOTO,
      must_change_password: false,
      job_title: "Repartidor",
      document_id: DOCUMENT,
      notes: canRepartidor
        ? "Cuenta piloto app mobile-reparto"
        : "Cuenta piloto TEMP: rol admin hasta aplicar 022_users_role_staff.sql",
      updated_at: new Date().toISOString(),
    })
    .eq("id", existing.data.id);
  if (upd.error) {
    console.error(upd.error.message);
    process.exit(1);
  }
  console.log(
    JSON.stringify(
      {
        mode: "reissued",
        id: existing.data.id,
        usuario: CODE,
        clave: accessKey,
        rol: role,
        nota: canRepartidor
          ? null
          : "Aplica logistica/sql/022_users_role_staff.sql y vuelve a correr este script para rol repartidor real",
      },
      null,
      2
    )
  );
  process.exit(0);
}

// cleanup orphan auth
for (let page = 1; page <= 5; page += 1) {
  const listed = await admin.auth.admin.listUsers({ page, perPage: 200 });
  const match = listed.data.users.find(
    (u) => (u.email || "").toLowerCase() === EMAIL
  );
  if (match) {
    await admin.auth.admin.deleteUser(match.id);
    break;
  }
  if (listed.data.users.length < 200) break;
}

const created = await admin.auth.admin.createUser({
  email: EMAIL,
  password: accessKey,
  email_confirm: true,
  user_metadata: { name: NAME },
});
if (created.error || !created.data.user) {
  console.error(created.error?.message || "No se pudo crear auth user");
  process.exit(1);
}

const userId = created.data.user.id;
const inserted = await admin
  .from("users")
  .insert({
    id: userId,
    name: NAME,
    email: EMAIL,
    role,
    is_active: true,
    must_change_password: false,
    document_id: DOCUMENT,
    phone: PHONE,
    employee_code: CODE,
    job_title: "Repartidor",
    photo_url: PHOTO,
    notes: canRepartidor
      ? "Cuenta piloto app mobile-reparto"
      : "Cuenta piloto TEMP: rol admin hasta aplicar 022_users_role_staff.sql",
    updated_at: new Date().toISOString(),
  })
  .select("id,name,email,role,employee_code")
  .single();

if (inserted.error) {
  await admin.auth.admin.deleteUser(userId);
  console.error(inserted.error.message);
  process.exit(1);
}

console.log(
  JSON.stringify(
    {
      mode: "created",
      id: inserted.data.id,
      usuario: CODE,
      clave: accessKey,
      rol: role,
      nota: canRepartidor
        ? null
        : "Aplica logistica/sql/022_users_role_staff.sql y vuelve a correr este script para rol repartidor real",
    },
    null,
    2
  )
);
