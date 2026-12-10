import { createClient } from "@supabase/supabase-js";
import { createServerSupabase } from "@/lib/supabase-server";
import { resolveIsAdmin, resolveStaffRole, type StaffRole } from "@/lib/admin-role";
import { getSupabaseAnonKey, getSupabaseUrl } from "@/lib/supabase-env";

export type RequireAdminResult =
  | { ok: true; email: string }
  | { ok: false; status: 401 | 403; message: string };

export type RequireStaffResult =
  | { ok: true; email: string; role: StaffRole; userId: string }
  | { ok: false; status: 401 | 403; message: string };

// Verifica, en el servidor, que la petición venga de una sesión de Supabase
// válida y que ese usuario tenga role === "admin" en la tabla public.users.
export async function requireAdmin(): Promise<RequireAdminResult> {
  const supabase = await createServerSupabase();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user?.email) {
    return { ok: false, status: 401, message: "No autenticado" };
  }

  const isAdmin = await resolveIsAdmin(supabase, user);
  if (!isAdmin) {
    return { ok: false, status: 403, message: "No tienes permisos de administrador" };
  }

  return { ok: true, email: user.email };
}

/** Cualquier rol de panel staff (incl. supervisor y repartidor). */
export async function requireStaff(): Promise<RequireStaffResult> {
  const supabase = await createServerSupabase();

  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user?.email) {
    return { ok: false, status: 401, message: "No autenticado" };
  }

  const role = await resolveStaffRole(supabase, user);
  if (!role) {
    return { ok: false, status: 403, message: "No tienes acceso al panel interno" };
  }

  return { ok: true, email: user.email, role, userId: user.id };
}

/**
 * Staff vía cookie de Next o Bearer (apps Vite/Capacitor).
 */
export async function requireStaffFromRequest(
  req: Request
): Promise<RequireStaffResult> {
  const auth = req.headers.get("authorization") || req.headers.get("Authorization");
  const bearer =
    auth && /^Bearer\s+/i.test(auth) ? auth.replace(/^Bearer\s+/i, "").trim() : "";

  if (bearer) {
    const url = getSupabaseUrl();
    const anon = getSupabaseAnonKey();
    if (!url || !anon) {
      return { ok: false, status: 401, message: "Auth no configurada" };
    }
    const supabase = createClient(url, anon, {
      global: { headers: { Authorization: `Bearer ${bearer}` } },
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const {
      data: { user },
    } = await supabase.auth.getUser(bearer);
    if (!user?.email) {
      return { ok: false, status: 401, message: "No autenticado" };
    }
    const role = await resolveStaffRole(supabase, user);
    if (!role) {
      return { ok: false, status: 403, message: "No tienes acceso al panel interno" };
    }
    return { ok: true, email: user.email, role, userId: user.id };
  }

  return requireStaff();
}
