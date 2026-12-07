import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { createServerClient } from "@supabase/ssr";
import type { SupabaseClient } from "@supabase/supabase-js";
import { getSupabaseAnonKey, getSupabaseUrl } from "@/lib/supabase-env";
import { resolveStaffRole } from "@/lib/admin-role";
import { canAccessAdminPath, defaultAdminPath } from "@/lib/admin-permissions";
import {
  canAccessLogisticsPath,
  defaultLogisticsPath,
  isLogisticsRole,
} from "@/lib/logistics-access";
import { isLogisticsPublicPath } from "@/lib/staff-surfaces";

function redirectToAdminLogin(req: NextRequest) {
  const url = req.nextUrl.clone();
  url.pathname = "/admin-login";
  url.searchParams.set("next", req.nextUrl.pathname);
  return NextResponse.redirect(url);
}

function redirectToLogisticsLogin(req: NextRequest) {
  const url = req.nextUrl.clone();
  url.pathname = "/logistica/login";
  url.searchParams.set("next", req.nextUrl.pathname);
  return NextResponse.redirect(url);
}

async function createProxySupabase(req: NextRequest) {
  const url = getSupabaseUrl();
  const anonKey = getSupabaseAnonKey();
  if (!url || !anonKey) return null;

  let response = NextResponse.next({ request: req });

  const supabase = createServerClient(url, anonKey, {
    cookies: {
      getAll() {
        return req.cookies.getAll();
      },
      setAll(
        cookiesToSet: Array<{
          name: string;
          value: string;
          options?: Record<string, unknown>;
        }>
      ) {
        cookiesToSet.forEach(({ name, value }) => {
          req.cookies.set(name, value);
        });
        response = NextResponse.next({ request: req });
        cookiesToSet.forEach(({ name, value, options }) => {
          response.cookies.set(name, value, options);
        });
      },
    },
  });

  return { supabase, response, getResponse: () => response };
}

async function resolveProxyUser(supabase: SupabaseClient, req: NextRequest) {
  let {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    const access = req.cookies.get("sb-access-token")?.value;
    const refresh = req.cookies.get("sb-refresh-token")?.value;
    if (access && refresh) {
      const { data } = await supabase.auth.setSession({
        access_token: access,
        refresh_token: refresh,
      });
      user = data.user ?? null;
    }
  }

  return user;
}

/**
 * Protege /admin: sesión Supabase + rol staff
 * (admin | editor | vendor | almacen | supervisor | repartidor).
 * Restringe rutas según matriz en lib/admin-permissions.ts.
 *
 * Protege /logistica: sesión + roles de campo (admin | supervisor | vendor)
 * según lib/logistics-access.ts. No altera la matriz de administración.
 */
export async function proxy(req: NextRequest) {
  const pathname = req.nextUrl.pathname;

  if (pathname.startsWith("/logistica")) {
    if (isLogisticsPublicPath(pathname)) {
      return NextResponse.next();
    }

    const ctx = await createProxySupabase(req);
    if (!ctx) {
      return redirectToLogisticsLogin(req);
    }

    const { supabase } = ctx;
    const user = await resolveProxyUser(supabase, req);

    if (!user?.email) {
      return redirectToLogisticsLogin(req);
    }

    const role = await resolveStaffRole(supabase, user);
    if (!isLogisticsRole(role)) {
      if (role) {
        const dest = req.nextUrl.clone();
        dest.pathname = defaultAdminPath(role);
        dest.search = "";
        return NextResponse.redirect(dest);
      }
      const home = req.nextUrl.clone();
      home.pathname = "/";
      home.search = "";
      return NextResponse.redirect(home);
    }

    if (!canAccessLogisticsPath(role, pathname)) {
      const dest = req.nextUrl.clone();
      dest.pathname = defaultLogisticsPath(role);
      dest.search = "";
      return NextResponse.redirect(dest);
    }

    return ctx.getResponse();
  }

  if (!pathname.startsWith("/admin")) {
    return NextResponse.next();
  }

  const ctx = await createProxySupabase(req);
  if (!ctx) {
    return redirectToAdminLogin(req);
  }

  const { supabase } = ctx;
  const user = await resolveProxyUser(supabase, req);

  if (!user?.email) {
    return redirectToAdminLogin(req);
  }

  const role = await resolveStaffRole(supabase, user);
  if (!role) {
    const home = req.nextUrl.clone();
    home.pathname = "/";
    home.search = "";
    return NextResponse.redirect(home);
  }

  if (!canAccessAdminPath(role, pathname)) {
    const dest = req.nextUrl.clone();
    dest.pathname = defaultAdminPath(role);
    dest.search = "";
    return NextResponse.redirect(dest);
  }

  return ctx.getResponse();
}

export const config = {
  matcher: ["/admin", "/admin/:path*", "/logistica", "/logistica/:path*"],
};
