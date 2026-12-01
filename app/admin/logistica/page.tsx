"use client";

import Link from "next/link";
import { useMemo } from "react";
import {
  ArrowLeftRight,
  BarChart3,
  Building2,
  ClipboardCheck,
  ClipboardList,
  MapPin,
  MapPinned,
  Package,
  Route,
  Truck,
  UserRound,
} from "lucide-react";
import { useAdminRole } from "@/hooks/use-admin-role";
import { canAccessAdminPath, ROLE_LABELS } from "@/lib/admin-permissions";

type ModuleCard = {
  href: string;
  title: string;
  description: string;
  icon: typeof Building2;
  ready: boolean;
};

const modules: ModuleCard[] = [
  {
    href: "/admin/logistica/almacenes",
    title: "Almacenes",
    description: "Dos bodegas, stock por ubicación y configuración base.",
    icon: Building2,
    ready: true,
  },
  {
    href: "/admin/logistica/clientes",
    title: "Clientes",
    description: "Hoja tipo Excel para cargar cartera, guardar y exportar.",
    icon: UserRound,
    ready: true,
  },
  {
    href: "/admin/logistica/visitas",
    title: "Visitas comerciales",
    description: "Check-in GPS, resultado y notas del vendedor en campo.",
    icon: MapPin,
    ready: true,
  },
  {
    href: "/admin/inventario",
    title: "Inventario legacy",
    description: "Ajustes globales actuales (se unificarán con multi-almacén).",
    icon: Package,
    ready: true,
  },
  {
    href: "/admin/cotizaciones",
    title: "Cotizaciones",
    description: "Origen comercial; en fases siguientes se convertirán a pedidos.",
    icon: ClipboardList,
    ready: true,
  },
  {
    href: "/admin/logistica/pedidos",
    title: "Pedidos",
    description: "Confirmación y estados. Convierte cotizaciones a pedido.",
    icon: Truck,
    ready: true,
  },
  {
    href: "/admin/logistica/picking",
    title: "Picking",
    description: "Preparación de pedidos y descuento de stock por almacén.",
    icon: ClipboardCheck,
    ready: true,
  },
  {
    href: "/admin/logistica/transferencias",
    title: "Transferencias",
    description: "Mover inventario entre bodegas con trazabilidad.",
    icon: ArrowLeftRight,
    ready: true,
  },
  {
    href: "/admin/logistica/rutas",
    title: "Rutas y entregas",
    description: "Asigna repartidor, inicia ruta y registra POD con GPS.",
    icon: Route,
    ready: true,
  },
  {
    href: "/admin/logistica/reportes",
    title: "Reportes logísticos",
    description: "KPIs de pedidos, entregas, visitas, picking y stock.",
    icon: BarChart3,
    ready: true,
  },
];

export default function LogisticaHubPage() {
  const { role } = useAdminRole();
  const label = role ? ROLE_LABELS[role] : "Staff";

  const visible = useMemo(() => {
    if (!role) return [];
    return modules.filter((mod) => {
      if (!mod.ready) {
        return (
          role === "admin" ||
          role === "supervisor" ||
          role === "vendor" ||
          role === "almacen" ||
          role === "repartidor"
        );
      }
      return canAccessAdminPath(role, mod.href);
    });
  }, [role]);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <header className="space-y-2">
        <div className="flex items-center gap-2 text-[var(--admin-accent)]">
          <MapPinned className="h-5 w-5" />
          <span className="text-xs font-semibold uppercase tracking-[0.18em]">Apolo Logística</span>
        </div>
        <h1 className="text-2xl font-semibold tracking-tight text-[var(--admin-ink)] sm:text-3xl">
          Centro logístico
        </h1>
        <p className="max-w-2xl text-sm text-[var(--admin-muted)]">
          Operación de almacenes, cartera comercial y entregas integrada al panel Apolo.
          Sesión: <span className="text-[var(--admin-ink)]">{label}</span>.
        </p>
      </header>

      <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
        {visible.map((mod) => {
          const Icon = mod.icon;
          const clickable = mod.ready;
          const inner = (
            <div
              className={`h-full rounded-2xl border border-[var(--admin-line)] bg-[var(--admin-panel)] p-5 transition ${
                clickable
                  ? "hover:border-[var(--admin-accent)]/50 hover:bg-[var(--admin-panel-hover,var(--admin-panel))]"
                  : "opacity-70"
              }`}
            >
              <div className="mb-4 flex items-start justify-between gap-3">
                <span className="inline-flex h-10 w-10 items-center justify-center rounded-xl bg-[var(--admin-accent)]/15 text-[var(--admin-accent)]">
                  <Icon className="h-5 w-5" />
                </span>
                <span
                  className={`rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide ${
                    mod.ready
                      ? "bg-emerald-500/15 text-emerald-400"
                      : "bg-zinc-500/15 text-zinc-400"
                  }`}
                >
                  {mod.ready ? "Disponible" : "Próximamente"}
                </span>
              </div>
              <h2 className="text-base font-semibold text-[var(--admin-ink)]">{mod.title}</h2>
              <p className="mt-1.5 text-sm leading-relaxed text-[var(--admin-muted)]">{mod.description}</p>
            </div>
          );

          if (!clickable) {
            return (
              <div key={mod.title} aria-disabled>
                {inner}
              </div>
            );
          }

          return (
            <Link
              key={mod.title}
              href={mod.href}
              className="block focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--admin-accent)]"
            >
              {inner}
            </Link>
          );
        })}
      </div>
    </div>
  );
}
