export type StaffRole =
  | "admin"
  | "editor"
  | "vendor"
  | "almacen"
  | "supervisor"
  | "repartidor";

/** Rutas del panel y qué roles pueden entrar. */
const ROUTE_ROLES: { prefix: string; roles: StaffRole[] }[] = [
  { prefix: "/admin/usuarios", roles: ["admin"] },
  { prefix: "/admin/configuracion", roles: ["admin", "editor"] },
  { prefix: "/admin/paginas", roles: ["admin", "editor"] },
  { prefix: "/admin/banners", roles: ["admin", "editor"] },
  { prefix: "/admin/tematicas", roles: ["admin", "editor"] },
  { prefix: "/admin/productos", roles: ["admin", "vendor", "almacen", "supervisor"] },
  { prefix: "/admin/inventario", roles: ["admin", "vendor", "almacen", "supervisor"] },
  { prefix: "/admin/codigos-barras", roles: ["admin", "vendor", "almacen", "supervisor"] },
  { prefix: "/admin/galeria", roles: ["admin", "vendor", "almacen", "editor", "supervisor"] },
  { prefix: "/admin/biblioteca", roles: ["admin", "vendor", "almacen", "editor", "supervisor"] },
  { prefix: "/admin/marcas", roles: ["admin", "vendor", "supervisor"] },
  { prefix: "/admin/lineas", roles: ["admin", "vendor", "supervisor"] },
  { prefix: "/admin/proveedores", roles: ["admin", "vendor", "supervisor"] },
  { prefix: "/admin/cotizaciones", roles: ["admin", "vendor", "supervisor"] },
  {
    prefix: "/admin/logistica/almacenes",
    roles: ["admin", "supervisor", "almacen"],
  },
  {
    prefix: "/admin/logistica/clientes",
    roles: ["admin", "supervisor", "vendor"],
  },
  {
    prefix: "/admin/logistica/visitas",
    roles: ["admin", "supervisor", "vendor"],
  },
  {
    prefix: "/admin/logistica/pedidos",
    roles: ["admin", "supervisor", "vendor", "almacen"],
  },
  {
    prefix: "/admin/logistica/picking",
    roles: ["admin", "supervisor", "almacen", "vendor"],
  },
  {
    prefix: "/admin/logistica/transferencias",
    roles: ["admin", "supervisor", "almacen"],
  },
  {
    prefix: "/admin/logistica/rutas",
    roles: ["admin", "supervisor", "almacen", "repartidor"],
  },
  {
    prefix: "/admin/logistica/reportes",
    roles: ["admin", "supervisor", "vendor", "almacen"],
  },
  {
    prefix: "/admin/logistica",
    roles: ["admin", "supervisor", "vendor", "almacen", "repartidor"],
  },
  { prefix: "/admin/reportes", roles: ["admin", "vendor", "almacen", "supervisor"] },
  {
    prefix: "/admin/asistente",
    roles: ["admin", "editor", "vendor", "almacen", "supervisor", "repartidor"],
  },
  {
    prefix: "/admin",
    roles: ["admin", "editor", "vendor", "almacen", "supervisor", "repartidor"],
  },
];

export const ROLE_LABELS: Record<StaffRole, string> = {
  admin: "Administrador",
  editor: "Editor de contenido",
  vendor: "Vendedor",
  almacen: "Almacén",
  supervisor: "Supervisor",
  repartidor: "Repartidor",
};

export function isStaffRole(role: string | null | undefined): role is StaffRole {
  return (
    role === "admin" ||
    role === "editor" ||
    role === "vendor" ||
    role === "almacen" ||
    role === "supervisor" ||
    role === "repartidor"
  );
}

export function canAccessAdminPath(role: StaffRole, pathname: string): boolean {
  const path = pathname.split("?")[0] || pathname;
  const match = ROUTE_ROLES.find((entry) =>
    entry.prefix === "/admin" ? path === "/admin" || path === "/admin/" : path.startsWith(entry.prefix)
  );
  if (!match) return role === "admin";
  return match.roles.includes(role);
}

export function defaultAdminPath(role: StaffRole): string {
  if (role === "editor") return "/admin/paginas";
  if (role === "vendor") return "/admin/cotizaciones";
  if (role === "almacen") return "/admin/inventario";
  if (role === "supervisor") return "/admin/logistica";
  if (role === "repartidor") return "/admin/logistica";
  return "/admin";
}

export function navAllowedForRole(role: StaffRole, href: string): boolean {
  return canAccessAdminPath(role, href);
}
