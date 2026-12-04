/** Superficies internas (fuera del chrome de la tienda). */

export function isAdminSurfacePath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return pathname === "/admin" || pathname.startsWith("/admin/") || pathname.startsWith("/admin-login");
}

export function isLogisticsSurfacePath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return pathname === "/logistica" || pathname.startsWith("/logistica/");
}

export function isLogisticsLoginPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  return pathname === "/logistica/login" || pathname.startsWith("/logistica/login/");
}

/** Tienda / marketing: no admin ni plataforma de campo. */
export function isStoreSurfacePath(pathname: string | null | undefined): boolean {
  return !isAdminSurfacePath(pathname) && !isLogisticsSurfacePath(pathname);
}
