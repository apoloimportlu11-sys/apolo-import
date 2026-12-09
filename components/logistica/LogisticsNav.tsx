"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  BarChart3,
  BriefcaseBusiness,
  ClipboardCheck,
  LayoutDashboard,
  Map,
  MapPinned,
  Menu,
  Package,
  PackageMinus,
  Route,
  Store,
  Truck,
  Users,
} from "lucide-react";
import type { LogisticsRole } from "@/lib/logistics-access";
import { logisticsNavAllowed } from "@/lib/logistics-access";

type NavItem = {
  href: string;
  label: string;
  icon: typeof LayoutDashboard;
  exact?: boolean;
};

const NAV_ITEMS: NavItem[] = [
  { href: "/logistica", label: "Dashboard", icon: LayoutDashboard, exact: true },
  { href: "/logistica/mapa", label: "Mapa en vivo", icon: MapPinned },
  { href: "/logistica/vendedores", label: "Vendedores", icon: Users },
  { href: "/logistica/cartera", label: "Cartera", icon: BriefcaseBusiness },
  // Fase C pausada: /logistica/equipos existe pero no se muestra en nav.
  { href: "/logistica/zonas", label: "Zonas", icon: Map },
  { href: "/logistica/establecimientos", label: "Establecimientos", icon: Store },
  { href: "/logistica/pedidos", label: "Pedidos de campo", icon: Package },
  { href: "/logistica/salidas", label: "Salidas", icon: PackageMinus },
  { href: "/logistica/rutas", label: "Rutas comerciales", icon: Route },
  { href: "/logistica/reparto", label: "Reparto", icon: Truck },
  { href: "/logistica/visitas", label: "Visitas", icon: ClipboardCheck },
  { href: "/logistica/reportes", label: "Reportes y estadísticas", icon: BarChart3 },
];

const BOTTOM_ITEMS: NavItem[] = [
  { href: "/logistica", label: "Inicio", icon: LayoutDashboard, exact: true },
  { href: "/logistica/mapa", label: "Mapa", icon: MapPinned },
  { href: "/logistica/visitas", label: "Visitas", icon: ClipboardCheck },
  { href: "/logistica/establecimientos", label: "Locales", icon: Store },
  { href: "/logistica/reportes", label: "Más", icon: Menu },
];

function isActive(pathname: string, item: NavItem) {
  if (item.exact) {
    return pathname === item.href || pathname === `${item.href}/`;
  }
  return pathname === item.href || pathname.startsWith(`${item.href}/`);
}

export default function LogisticsNav({
  role,
  variant,
  onNavigate,
}: {
  role: LogisticsRole;
  variant: "rail" | "bottom" | "sheet";
  onNavigate?: () => void;
}) {
  const pathname = usePathname() || "/logistica";
  const items = (
    variant === "bottom" ? BOTTOM_ITEMS : NAV_ITEMS
  ).filter((item) => logisticsNavAllowed(role, item.href));

  if (variant === "bottom") {
    return (
      <nav
        aria-label="Navegación móvil"
        className="fixed inset-x-0 bottom-0 z-40 border-t border-[var(--logistica-line)] bg-[var(--logistica-surface)] px-2 py-1.5"
      >
        <ul className="mx-auto grid max-w-lg grid-cols-5 gap-1 pb-[max(0.15rem,env(safe-area-inset-bottom))]">
          {items.map((item) => {
            const Icon = item.icon;
            const active = isActive(pathname, item);
            return (
              <li key={item.href}>
                <Link
                  href={item.href}
                  className={`flex flex-col items-center justify-center py-1 transition-colors duration-100 ${
                    active
                      ? "text-[var(--logistica-red)]"
                      : "text-[var(--logistica-muted)]"
                  }`}
                >
                  <Icon className="size-5" strokeWidth={active ? 2.4 : 2} />
                  <span className="mt-0.5 text-[11px] font-semibold">{item.label}</span>
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    );
  }

  const onNavy = variant === "rail" || variant === "sheet";
  const isSheet = variant === "sheet";

  return (
    <nav
      aria-label="Navegación principal"
      className={`flex flex-1 flex-col overflow-y-auto ${
        isSheet ? "px-3 py-2" : "gap-0.5 px-3 py-4"
      }`}
    >
      {onNavy ? (
        <p className="mb-2 px-3 text-[10px] font-semibold uppercase tracking-[0.16em] text-[var(--logistica-sidebar-muted)]">
          Módulos
        </p>
      ) : null}
      <div className="flex flex-col gap-0.5">
        {items.map((item) => {
          const Icon = item.icon;
          const active = isActive(pathname, item);
          return (
            <Link
              key={item.href}
              href={item.href}
              onClick={onNavigate}
              className={`group relative flex items-center gap-3 rounded-md px-3 py-2.5 text-[13px] transition-colors duration-100 ${
                active
                  ? onNavy
                    ? "bg-[var(--logistica-sidebar-active)] font-semibold text-[var(--logistica-sidebar-ink)]"
                    : "bg-[var(--logistica-red-soft)] font-semibold text-[var(--logistica-red)]"
                  : onNavy
                    ? "font-medium text-[var(--logistica-sidebar-ink)]/80 hover:bg-[var(--logistica-sidebar-hover)] hover:text-[var(--logistica-sidebar-ink)]"
                    : "font-medium text-[var(--logistica-ink)] hover:bg-[var(--logistica-subtle)]"
              }`}
            >
              {active && onNavy ? (
                <span
                  aria-hidden
                  className="absolute inset-y-1.5 left-0 w-[3px] rounded-full bg-[var(--logistica-cta)]"
                />
              ) : null}
              <Icon
                className={`size-[18px] shrink-0 ${
                  active
                    ? "text-[var(--logistica-red)]"
                    : onNavy
                      ? "text-[var(--logistica-sidebar-muted)] group-hover:text-[var(--logistica-sidebar-ink)]"
                      : "text-[var(--logistica-muted)]"
                }`}
                strokeWidth={active ? 2.25 : 1.9}
              />
              <span className="truncate">{item.label}</span>
            </Link>
          );
        })}
      </div>
    </nav>
  );
}
