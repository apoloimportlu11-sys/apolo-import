"use client";

import { useEffect, useLayoutEffect, useState } from "react";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import {
  LogOut,
  Menu,
  Monitor,
  Moon,
  Search,
  Sun,
  X,
} from "lucide-react";
import { createBrowserSupabase } from "@/lib/supabase-client";
import { resolveStaffRole } from "@/lib/admin-role";
import {
  LOGISTICS_ROLE_LABELS,
  isLogisticsRole,
  type LogisticsRole,
} from "@/lib/logistics-access";
import {
  LOGISTICS_THEME_EVENT,
  applyLogisticsTheme,
  readLogisticsThemeChoice,
  releaseLogisticsTheme,
  writeLogisticsTheme,
  type LogisticsThemeChoice,
} from "@/lib/logistics-theme";
import LogisticsNav from "@/components/logistica/LogisticsNav";

const themeOptions: {
  id: LogisticsThemeChoice;
  label: string;
  icon: typeof Sun;
}[] = [
  { id: "light", label: "Claro", icon: Sun },
  { id: "dark", label: "Oscuro", icon: Moon },
  { id: "system", label: "Sistema", icon: Monitor },
];

function BrandMark({ className = "w-5 h-5" }: { className?: string }) {
  return (
    <svg
      className={className}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M12 2L3 20h4.5l4.5-9.5L16.5 20H21L12 2z" />
      <path d="M7.5 15h9" />
    </svg>
  );
}

export default function LogisticsShell({
  children,
}: {
  children: React.ReactNode;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const supabase = createBrowserSupabase();
  const [menuOpen, setMenuOpen] = useState(false);
  const [role, setRole] = useState<LogisticsRole | null>(null);
  const [email, setEmail] = useState<string | null>(null);
  const [displayName, setDisplayName] = useState<string | null>(null);
  const [theme, setTheme] = useState<LogisticsThemeChoice>("light");
  const [now, setNow] = useState(() =>
    new Intl.DateTimeFormat("es-PE", {
      hour: "2-digit",
      minute: "2-digit",
      hour12: false,
    }).format(new Date())
  );

  useLayoutEffect(() => {
    applyLogisticsTheme(readLogisticsThemeChoice());
    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onSystem = () => {
      if (readLogisticsThemeChoice() === "system") {
        applyLogisticsTheme("system");
      }
    };
    media.addEventListener("change", onSystem);
    return () => {
      media.removeEventListener("change", onSystem);
      releaseLogisticsTheme();
    };
  }, []);

  useEffect(() => {
    document.documentElement.classList.add("logistica-layout-active");
    return () => {
      document.documentElement.classList.remove("logistica-layout-active");
    };
  }, []);

  useEffect(() => {
    setMenuOpen(false);
  }, [pathname]);

  useEffect(() => {
    setTheme(readLogisticsThemeChoice());
    const onTheme = (event: Event) => {
      const next = (event as CustomEvent<LogisticsThemeChoice>).detail;
      if (next) setTheme(next);
    };
    window.addEventListener(LOGISTICS_THEME_EVENT, onTheme);
    return () => window.removeEventListener(LOGISTICS_THEME_EVENT, onTheme);
  }, []);

  useEffect(() => {
    const id = window.setInterval(() => {
      setNow(
        new Intl.DateTimeFormat("es-PE", {
          hour: "2-digit",
          minute: "2-digit",
          hour12: false,
        }).format(new Date())
      );
    }, 30_000);
    return () => window.clearInterval(id);
  }, []);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const {
        data: { user },
      } = await supabase.auth.getUser();
      if (!user || cancelled) return;
      const staff = await resolveStaffRole(supabase, user);
      if (cancelled) return;
      if (isLogisticsRole(staff)) {
        setRole(staff);
        setEmail(user.email ?? null);
        setDisplayName(
          (user.user_metadata?.full_name as string | undefined) ||
            (user.user_metadata?.name as string | undefined) ||
            user.email?.split("@")[0] ||
            null
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [supabase]);

  async function signOut() {
    await supabase.auth.signOut();
    router.replace("/logistica/login");
    router.refresh();
  }

  return (
    <div className="logistica-layout-root flex h-screen min-h-screen w-full overflow-hidden bg-[var(--logistica-canvas)] text-[var(--logistica-ink)]">
      <aside className="hidden min-h-screen w-64 shrink-0 flex-col border-r border-[var(--logistica-sidebar-line)] bg-[var(--logistica-sidebar)] text-[var(--logistica-sidebar-ink)] lg:flex">
        <div className="flex items-center gap-3 border-b border-[var(--logistica-sidebar-line)] px-5 py-4">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-md bg-[var(--logistica-cta)] text-[var(--logistica-on-cta)]">
            <BrandMark />
          </div>
          <div className="min-w-0">
            <p className="font-heading text-[15px] font-semibold tracking-tight text-[var(--logistica-sidebar-ink)]">
              APOLO LOGÍSTICA
            </p>
            <p className="text-xs text-[var(--logistica-sidebar-muted)]">
              Apolo Lubricantes
            </p>
          </div>
        </div>

        <div className="border-b border-[var(--logistica-sidebar-line)] px-4 py-3">
          <p className="mb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--logistica-sidebar-muted)]">
            Vista de rol
          </p>
          <p className="rounded bg-[var(--logistica-sidebar-hover)] px-2.5 py-1.5 text-sm text-[var(--logistica-sidebar-ink)]">
            {role ? LOGISTICS_ROLE_LABELS[role] : "Cargando…"}
          </p>
        </div>

        {role ? <LogisticsNav role={role} variant="rail" /> : null}

        <div className="mt-auto flex items-center justify-between border-t border-[var(--logistica-sidebar-line)] px-4 py-3">
          <div className="min-w-0">
            <p className="truncate text-xs text-[var(--logistica-sidebar-muted)]">
              {email || "—"}
            </p>
            <Link
              href="/admin"
              className="text-[11px] text-[var(--logistica-sidebar-muted)] underline-offset-2 hover:text-[var(--logistica-sidebar-ink)] hover:underline"
            >
              Ir a administración
            </Link>
          </div>
          <span className="font-logistica-mono text-xs tabular-nums text-[var(--logistica-sidebar-muted)]">
            {now}
          </span>
        </div>
      </aside>

      {menuOpen && role ? (
        <div className="fixed inset-0 z-50 lg:hidden">
          <button
            type="button"
            aria-label="Cerrar menú"
            className="absolute inset-0 backdrop-blur-[2px] transition-opacity"
            style={{ background: "var(--logistica-overlay)" }}
            onClick={() => setMenuOpen(false)}
          />
          <div className="relative flex h-full w-[min(100%,18.5rem)] flex-col border-r border-[var(--logistica-sidebar-line)] bg-[var(--logistica-sidebar)] text-[var(--logistica-sidebar-ink)] shadow-[8px_0_32px_rgba(0,0,0,0.35)]">
            <div className="flex items-start justify-between gap-3 px-4 pb-3 pt-4">
              <div className="flex min-w-0 items-center gap-3">
                <div className="flex size-9 shrink-0 items-center justify-center rounded-md bg-[var(--logistica-cta)] text-[var(--logistica-on-cta)]">
                  <BrandMark className="h-4 w-4" />
                </div>
                <div className="min-w-0">
                  <p className="font-heading text-[13px] font-semibold tracking-tight text-[var(--logistica-sidebar-ink)]">
                    APOLO LOGÍSTICA
                  </p>
                  <p className="text-[11px] text-[var(--logistica-sidebar-muted)]">
                    Apolo Lubricantes
                  </p>
                </div>
              </div>
              <button
                type="button"
                aria-label="Cerrar"
                className="inline-flex size-8 shrink-0 items-center justify-center rounded-md bg-[var(--logistica-sidebar-hover)] text-[var(--logistica-sidebar-muted)] transition-colors hover:bg-[var(--logistica-sidebar-active)] hover:text-[var(--logistica-sidebar-ink)]"
                onClick={() => setMenuOpen(false)}
              >
                <X className="size-4" />
              </button>
            </div>

            <div className="mx-3 mb-3 rounded-md border border-[var(--logistica-sidebar-line)] bg-[var(--logistica-sidebar-hover)] px-3 py-2.5">
              <div className="flex items-center gap-2.5">
                <div className="flex size-8 shrink-0 items-center justify-center rounded-full bg-[var(--logistica-navy-soft)] text-[11px] font-semibold text-[var(--logistica-sidebar-ink)]">
                  {(displayName || email || "U").slice(0, 1).toUpperCase()}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-semibold leading-tight text-[var(--logistica-sidebar-ink)]">
                    {displayName || "Usuario"}
                  </p>
                  <p className="truncate text-[11px] text-[var(--logistica-sidebar-muted)]">
                    {email || "—"}
                  </p>
                </div>
              </div>
              <span className="mt-2 inline-flex rounded-full bg-[var(--logistica-red-soft)] px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--logistica-red)]">
                {LOGISTICS_ROLE_LABELS[role]}
              </span>
            </div>

            <LogisticsNav
              role={role}
              variant="sheet"
              onNavigate={() => setMenuOpen(false)}
            />

            <div className="mt-auto space-y-2 border-t border-[var(--logistica-sidebar-line)] p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
              <Link
                href="/admin"
                className="flex items-center justify-between rounded-md px-3 py-2 text-[13px] font-medium text-[var(--logistica-sidebar-muted)] transition-colors hover:bg-[var(--logistica-sidebar-hover)] hover:text-[var(--logistica-sidebar-ink)]"
              >
                Ir al panel admin
                <span aria-hidden className="text-[11px] opacity-60">
                  →
                </span>
              </Link>
              <button
                type="button"
                onClick={signOut}
                className="inline-flex w-full items-center justify-center gap-2 rounded-md border border-[var(--logistica-sidebar-line)] bg-[var(--logistica-sidebar-hover)] px-3 py-2.5 text-[13px] font-semibold text-[var(--logistica-sidebar-ink)] transition-colors hover:border-[var(--logistica-red)]/40 hover:bg-[var(--logistica-red-soft)]"
              >
                <LogOut className="size-4 text-[var(--logistica-red)]" />
                Cerrar sesión
              </button>
            </div>
          </div>
        </div>
      ) : null}

      <div className="flex h-full min-w-0 flex-1 flex-col overflow-hidden pb-20 lg:pb-0">
        <header className="sticky top-0 z-30 flex items-center justify-between gap-4 border-b border-[var(--logistica-line)] bg-[var(--logistica-surface)] px-4 py-3 lg:px-6">
          <div className="flex max-w-xl flex-1 items-center gap-3">
            <button
              type="button"
              aria-label="Abrir menú"
              className="inline-flex size-9 items-center justify-center rounded border border-[var(--logistica-line)] text-[var(--logistica-ink)] lg:hidden"
              onClick={() => setMenuOpen(true)}
            >
              <Menu className="size-4" />
            </button>
            <div className="flex size-8 shrink-0 items-center justify-center rounded bg-[var(--logistica-cta)] text-[var(--logistica-on-cta)] lg:hidden">
              <BrandMark className="h-4 w-4" />
            </div>
            <div className="relative hidden flex-1 sm:block">
              <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--logistica-faint)]" />
              <input
                type="search"
                aria-label="Buscador global"
                placeholder="Buscar establecimiento, visita o vendedor…"
                className="w-full rounded border border-[var(--logistica-line)] bg-[var(--logistica-input)] py-2 pl-9 pr-3 text-sm text-[var(--logistica-ink)] placeholder:text-[var(--logistica-faint)] outline-none focus:border-[var(--logistica-primary)] focus:ring-1 focus:ring-[var(--logistica-primary)]"
                onKeyDown={(event) => {
                  if (event.key === "Enter") {
                    const value = (event.target as HTMLInputElement).value.trim();
                    if (value) {
                      router.push(
                        `/logistica/establecimientos?q=${encodeURIComponent(value)}`
                      );
                    }
                  }
                }}
              />
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            <div
              className="hidden items-center gap-0.5 rounded border border-[var(--logistica-line)] p-0.5 sm:flex"
              role="group"
              aria-label="Tema"
            >
              {themeOptions.map((option) => {
                const Icon = option.icon;
                const active = theme === option.id;
                return (
                  <button
                    key={option.id}
                    type="button"
                    aria-label={option.label}
                    aria-pressed={active}
                    className={`inline-flex size-8 items-center justify-center rounded ${
                      active
                        ? "bg-[var(--logistica-red-soft)] text-[var(--logistica-red)]"
                        : "text-[var(--logistica-muted)]"
                    }`}
                    onClick={() => writeLogisticsTheme(option.id)}
                  >
                    <Icon className="size-4" />
                  </button>
                );
              })}
            </div>

            <div className="hidden items-center gap-2.5 border-l border-[var(--logistica-line)] pl-3 sm:flex">
              <div className="flex size-8 items-center justify-center rounded-full bg-[var(--logistica-cta)] text-xs font-semibold text-[var(--logistica-on-cta)]">
                {(displayName || email || "U").slice(0, 1).toUpperCase()}
              </div>
              <div className="min-w-0 text-left">
                <p className="truncate text-[13px] font-semibold leading-tight text-[var(--logistica-ink)]">
                  {displayName || "Usuario"}
                </p>
                <p className="truncate text-xs leading-tight text-[var(--logistica-muted)]">
                  {role ? LOGISTICS_ROLE_LABELS[role] : "Operaciones"}
                </p>
              </div>
            </div>

            <button
              type="button"
              aria-label="Cerrar sesión"
              className="inline-flex size-9 items-center justify-center rounded border border-[var(--logistica-line)] text-[var(--logistica-ink)]"
              onClick={signOut}
            >
              <LogOut className="size-4" />
            </button>
          </div>
        </header>

        <main className="mx-auto w-full max-w-[1600px] flex-1 overflow-y-auto overflow-x-hidden p-4 lg:p-6">
          {children}
        </main>

        {role ? (
          <div className="lg:hidden">
            <LogisticsNav role={role} variant="bottom" />
          </div>
        ) : null}
      </div>
    </div>
  );
}
