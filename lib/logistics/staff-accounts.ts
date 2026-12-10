import { createHash, randomInt } from "crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseAdmin } from "@/lib/supabase-admin";
import { isProtectedOwnerAdmin, normalizeEmail } from "@/lib/protected-admins";
import type { StaffRole } from "@/lib/admin-permissions";
import { staffMailbox } from "@/lib/logistics/staff-login-code";

export const STAFF_FIELD_ROLES = ["vendor", "supervisor", "repartidor"] as const;
export type StaffFieldRole = (typeof STAFF_FIELD_ROLES)[number];

export function assignableFieldRoles(actor: StaffRole): StaffFieldRole[] {
  if (actor === "admin") return ["vendor", "supervisor", "repartidor"];
  if (actor === "supervisor") return ["vendor", "repartidor"];
  return [];
}

export function hashActivationToken(token: string) {
  return createHash("sha256").update(token).digest("hex");
}

function admin(): SupabaseClient {
  return getSupabaseAdmin();
}

async function actorUserId(email: string) {
  const { data } = await admin()
    .from("users")
    .select("id")
    .ilike("email", email)
    .maybeSingle();
  return (data?.id as string | undefined) || null;
}

async function deleteOrphanAuthUser(email: string) {
  const target = email.toLowerCase();
  for (let page = 1; page <= 20; page += 1) {
    const listed = await admin().auth.admin.listUsers({ page, perPage: 200 });
    if (listed.error) throw new Error(listed.error.message || "No se pudo revisar el acceso anterior.");
    const match = listed.data.users.find((user) => (user.email || "").toLowerCase() === target);
    if (match) {
      if (isProtectedOwnerAdmin(match.email || "")) throw new Error("Esa cuenta no se modifica desde aquí.");
      const removed = await admin().auth.admin.deleteUser(match.id);
      if (removed.error) throw new Error(removed.error.message || "No se pudo liberar el acceso anterior.");
      return true;
    }
    if (listed.data.users.length < 200) return false;
  }
  return false;
}

function accessKeyFor(name: string) {
  const letter =
    name
      .normalize("NFD")
      .replace(/[\u0300-\u036f]/g, "")
      .toUpperCase()
      .replace(/[^A-Z]/g, "")
      .charAt(0) || "A";
  return `${randomInt(0, 1_000_000).toString().padStart(6, "0")}${letter}`;
}

const ROLE_TITLE: Record<StaffFieldRole, string> = {
  vendor: "Vendedor",
  supervisor: "Supervisor",
  repartidor: "Repartidor",
};

export async function issueStaffAccount(input: {
  actor: StaffRole;
  actorEmail: string;
  name: string;
  email?: string | null;
  role: StaffFieldRole;
  documentId: string | null;
  phone: string | null;
  employeeCode: string;
  jobTitle?: string | null;
  hireDate: string | null;
  notes: string | null;
}) {
  if (!assignableFieldRoles(input.actor).includes(input.role)) {
    throw new Error("No puedes crear ese rol.");
  }
  const code = input.employeeCode.trim().toUpperCase();
  if (code.length < 2) throw new Error("No se pudo armar el usuario.");
  const typedEmail = normalizeEmail(input.email || "");
  const email = typedEmail.includes("@") ? typedEmail : staffMailbox(code);
  if (isProtectedOwnerAdmin(email)) throw new Error("Esa cuenta no se modifica desde aquí.");

  const existingEmail = await admin().from("users").select("id").ilike("email", email).maybeSingle();
  if (existingEmail.data?.id) throw new Error("Ese usuario ya tiene una ficha.");
  const existingCode = await admin().from("users").select("id").ilike("employee_code", code).maybeSingle();
  if (existingCode.data?.id) throw new Error("Ese usuario ya existe.");
  if (input.documentId) {
    const existingDoc = await admin().from("users").select("id").eq("document_id", input.documentId).maybeSingle();
    if (existingDoc.data?.id) throw new Error("Ese DNI ya tiene una ficha.");
  }

  const accessKey = accessKeyFor(input.name);
  let created = await admin().auth.admin.createUser({
    email,
    password: accessKey,
    email_confirm: true,
    user_metadata: { name: input.name },
  });
  if ((created.error || !created.data.user) && /already|registered|exists/i.test(created.error?.message || "")) {
    const freed = await deleteOrphanAuthUser(email);
    if (!freed) throw new Error("Ese usuario ya tiene acceso. No se creó otra cuenta.");
    created = await admin().auth.admin.createUser({
      email,
      password: accessKey,
      email_confirm: true,
      user_metadata: { name: input.name },
    });
  }
  if (created.error || !created.data.user) {
    throw new Error(created.error?.message || "No se pudo crear el acceso.");
  }

  const userId = created.data.user.id;
  const profile = {
    id: userId,
    name: input.name.trim() || "Personal",
    email,
    role: input.role,
    is_active: true,
    must_change_password: false,
    document_id: input.documentId,
    phone: input.phone,
    employee_code: code,
    job_title: input.jobTitle?.trim() || ROLE_TITLE[input.role],
    hire_date: input.hireDate,
    notes: input.notes,
    updated_at: new Date().toISOString(),
  };
  const inserted = await admin().from("users").insert(profile).select("id,name,email,role,employee_code").single();
  if (inserted.error) {
    await admin().auth.admin.deleteUser(userId);
    const detail = inserted.error.message || "";
    if (/document_id/i.test(detail)) throw new Error("Ese DNI ya tiene una ficha.");
    if (/employee_code/i.test(detail)) throw new Error("Ese usuario ya existe.");
    throw new Error(detail || "No se guardó la ficha.");
  }

  return {
    user: inserted.data,
    accessKey,
  };
}

export async function reissueStaffAccessKey(input: {
  actor: StaffRole;
  actorEmail: string;
  userId: string;
}) {
  const { data: target, error } = await admin()
    .from("users")
    .select("id,email,role,name,employee_code,must_change_password")
    .eq("id", input.userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!target) throw new Error("No está esa ficha.");
  if (isProtectedOwnerAdmin(target.email)) throw new Error("Esa cuenta no se modifica desde aquí.");
  if (!assignableFieldRoles(input.actor).includes(target.role)) {
    throw new Error("No puedes emitir una clave para ese rol.");
  }

  const accessKey = accessKeyFor(String(target.name || ""));
  const pending = Boolean(target.must_change_password);
  const passwordUpdate = await admin().auth.admin.updateUserById(
    input.userId,
    pending ? { password: accessKey, ban_duration: "none" } : { password: accessKey }
  );
  if (passwordUpdate.error) {
    throw new Error(passwordUpdate.error.message || "No se pudo guardar la clave.");
  }

  const profile = await admin()
    .from("users")
    .update({
      must_change_password: false,
      ...(pending
        ? { is_active: true, deactivated_at: null, deactivated_by: null }
        : {}),
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.userId);
  if (profile.error) throw new Error(profile.error.message || "No se actualizó la ficha.");

  return {
    name: target.name as string,
    email: target.email as string,
    employeeCode: (target.employee_code as string | null) || "",
    accessKey,
  };
}

export async function setStaffActive(input: {
  actor: StaffRole;
  actorEmail: string;
  userId: string;
  active: boolean;
}) {
  const { data: target, error } = await admin()
    .from("users")
    .select("id,email,role,must_change_password")
    .eq("id", input.userId)
    .maybeSingle();
  if (error) throw new Error(error.message);
  if (!target) throw new Error("No está esa ficha.");
  if (isProtectedOwnerAdmin(target.email)) throw new Error("Esa cuenta no se modifica desde aquí.");
  if (!assignableFieldRoles(input.actor).includes(target.role)) {
    throw new Error("No puedes cambiar el estado de ese rol.");
  }
  if (input.active && target.must_change_password) {
    throw new Error("Esta ficha todavía no tiene clave. Emite una clave nueva.");
  }

  const actorId = await actorUserId(input.actorEmail);
  const { error: updateError } = await admin()
    .from("users")
    .update({
      is_active: input.active,
      deactivated_at: input.active ? null : new Date().toISOString(),
      deactivated_by: input.active ? null : actorId,
      updated_at: new Date().toISOString(),
    })
    .eq("id", input.userId);
  if (updateError) throw new Error(updateError.message);

  await admin().auth.admin.updateUserById(input.userId, {
    ban_duration: input.active ? "none" : "876000h",
  });
}

export async function consumeActivationToken(token: string, password: string) {
  const clean = token.trim();
  if (clean.length < 20) throw new Error("El código no sirve o ya venció. Pide uno nuevo.");
  if (password.length < 8 || password.length > 72) {
    throw new Error("La contraseña debe tener entre 8 y 72 caracteres.");
  }

  const hash = hashActivationToken(clean);
  const { data: row, error } = await admin()
    .from("account_activation_tokens")
    .select("id,user_id,expires_at,used_at")
    .eq("token_hash", hash)
    .maybeSingle();
  if (error) throw new Error("No se pudo validar el código.");
  if (!row || row.used_at || new Date(row.expires_at).getTime() <= Date.now()) {
    throw new Error("El código no sirve o ya venció. Pide uno nuevo.");
  }

  const claimed = await admin()
    .from("account_activation_tokens")
    .update({ used_at: new Date().toISOString() })
    .eq("id", row.id)
    .is("used_at", null)
    .select("id")
    .maybeSingle();
  if (claimed.error || !claimed.data) {
    throw new Error("El código no sirve o ya venció. Pide uno nuevo.");
  }

  const passwordUpdate = await admin().auth.admin.updateUserById(row.user_id, { password });
  if (passwordUpdate.error) {
    await admin().from("account_activation_tokens").update({ used_at: null }).eq("id", row.id);
    throw new Error("No se pudo guardar la contraseña. Inténtalo de nuevo.");
  }

  const profile = await admin()
    .from("users")
    .update({
      is_active: true,
      must_change_password: false,
      deactivated_at: null,
      deactivated_by: null,
      updated_at: new Date().toISOString(),
    })
    .eq("id", row.user_id);
  if (profile.error) {
    throw new Error("La contraseña quedó guardada, pero la ficha no se activó. Avisa a tu supervisor.");
  }
}
