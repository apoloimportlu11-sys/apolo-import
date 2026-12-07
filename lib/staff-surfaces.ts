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

/** Login y activación de cuenta: sin sesión previa. */
export function isLogisticsPublicPath(pathname: string | null | undefined): boolean {
  if (!pathname) return false;
  if (isLogisticsLoginPath(pathname)) return true;
  return pathname === "/logistica/activar" || pathname.startsWith("/logistica/activar/");
}

/** Tienda / marketing: no admin ni plataforma de campo. */
export function isStoreSurfacePath(pathname: string | null | undefined): boolean {
  return !isAdminSurfacePath(pathname) && !isLogisticsSurfacePath(pathname);
}
