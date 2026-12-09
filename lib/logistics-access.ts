import type { StaffRole } from "@/lib/admin-permissions";

/** Roles con acceso a la plataforma de campo `/logistica`. */
export type LogisticsRole = Extract<StaffRole, "admin" | "supervisor" | "vendor">;

const LOGISTICS_ROLES: LogisticsRole[] = ["admin", "supervisor", "vendor"];

/** Matriz propia de `/logistica` (no altera admin-permissions). */
const ROUTE_ROLES: { prefix: string; roles: LogisticsRole[] }[] = [
  { prefix: "/logistica/vendedores", roles: ["admin", "supervisor"] },
  { prefix: "/logistica/equipos", roles: ["admin", "supervisor"] },
  { prefix: "/logistica/zonas", roles: ["admin", "supervisor"] },
  { prefix: "/logistica/cartera", roles: ["admin", "supervisor"] },
  { prefix: "/logistica/reparto", roles: ["admin", "supervisor"] },
  { prefix: "/logistica/reportes", roles: ["admin", "supervisor", "vendor"] },
  { prefix: "/logistica/rutas", roles: ["admin", "supervisor", "vendor"] },
  { prefix: "/logistica/mapa", roles: ["admin", "supervisor", "vendor"] },
  { prefix: "/logistica/visitas", roles: ["admin", "supervisor", "vendor"] },
  {
    prefix: "/logistica/establecimientos",
    roles: ["admin", "supervisor", "vendor"],
  },
  { prefix: "/logistica/pedidos", roles: ["admin", "supervisor", "vendor"] },
  { prefix: "/logistica/salidas", roles: ["admin", "supervisor", "vendor"] },
  { prefix: "/logistica", roles: ["admin", "supervisor", "vendor"] },
];

export const LOGISTICS_ROLE_LABELS: Record<LogisticsRole, string> = {
  admin: "Administrador",
  supervisor: "Supervisor logístico",
  vendor: "Vendedor",
};

export function isLogisticsRole(
  role: string | null | undefined
): role is LogisticsRole {
  return (
    role === "admin" || role === "supervisor" || role === "vendor"
  );
}

export function canAccessLogisticsPath(
  role: LogisticsRole,
  pathname: string
): boolean {
  const path = pathname.split("?")[0] || pathname;
  if (path === "/logistica/login" || path.startsWith("/logistica/login/")) {
    return true;
  }
  const match = ROUTE_ROLES.find((entry) =>
    entry.prefix === "/logistica"
      ? path === "/logistica" || path === "/logistica/"
      : path.startsWith(entry.prefix)
  );
  if (!match) return role === "admin";
  return match.roles.includes(role);
}

export function defaultLogisticsPath(role: LogisticsRole): string {
  if (role === "vendor") return "/logistica/visitas";
  return "/logistica";
}

export function logisticsNavAllowed(role: LogisticsRole, href: string): boolean {
  return canAccessLogisticsPath(role, href);
}

export function allLogisticsRoles(): LogisticsRole[] {
  return [...LOGISTICS_ROLES];
}
