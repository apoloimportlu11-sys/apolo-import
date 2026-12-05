import Link from "next/link";
import { AlertTriangle, ArrowRight, CheckCircle2 } from "lucide-react";

export type MonitorAlertItem = {
  id: string;
  title: string;
  detail: string;
  href: string;
  tone: "warning" | "error" | "info";
};

const toneBorder: Record<MonitorAlertItem["tone"], string> = {
  warning: "border-l-[var(--logistica-warning)]",
  error: "border-l-[var(--logistica-error)]",
  info: "border-l-[var(--logistica-primary)]",
};

export default function MonitorAlerts({ items }: { items: MonitorAlertItem[] }) {
  if (items.length === 0) {
    return (
      <section
        aria-label="Atención"
        className="flex items-center gap-3 rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] px-4 py-3"
      >
        <CheckCircle2 className="size-4 shrink-0 text-[var(--logistica-success)]" />
        <div>
          <h2 className="font-heading text-sm font-semibold text-[var(--logistica-ink)]">
            Sin pendientes críticos
          </h2>
          <p className="text-xs text-[var(--logistica-muted)]">
            No hay fallidas, programadas ni locales sin GPS en la muestra actual.
          </p>
        </div>
      </section>
    );
  }

  return (
    <section
      aria-label="Atención"
      className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)]"
    >
      <header className="flex items-center gap-2 border-b border-[var(--logistica-line)] px-4 py-3">
        <AlertTriangle className="size-4 text-[var(--logistica-warning)]" />
        <div>
          <h2 className="font-heading text-[15px] font-semibold">Atención</h2>
          <p className="text-xs text-[var(--logistica-muted)]">
            Señales que requieren seguimiento del hub
          </p>
        </div>
      </header>
      <ul className="divide-y divide-[var(--logistica-line)]">
        {items.map((item) => (
          <li key={item.id}>
            <Link
              href={item.href}
              className={`flex items-center justify-between gap-3 border-l-2 px-4 py-3 transition-colors hover:bg-[var(--logistica-subtle)] ${toneBorder[item.tone]}`}
            >
              <div>
                <p className="text-sm font-semibold text-[var(--logistica-ink)]">
                  {item.title}
                </p>
                <p className="text-xs text-[var(--logistica-muted)]">
                  {item.detail}
                </p>
              </div>
              <ArrowRight className="size-4 shrink-0 text-[var(--logistica-faint)]" />
            </Link>
          </li>
        ))}
      </ul>
    </section>
  );
}
