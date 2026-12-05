import type { LucideIcon } from "lucide-react";

export type MonitorKpi = {
  label: string;
  value: string | number;
  hint: string;
  icon: LucideIcon;
  tone: "primary" | "success" | "warning" | "error";
};

const toneIcon: Record<MonitorKpi["tone"], string> = {
  primary: "text-[var(--logistica-primary)]",
  success: "text-[var(--logistica-success)]",
  warning: "text-[var(--logistica-warning)]",
  error: "text-[var(--logistica-error)]",
};

export default function MonitorKpiStrip({ items }: { items: MonitorKpi[] }) {
  return (
    <section
      aria-label="Indicadores de monitoreo"
      className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6"
    >
      {items.map((kpi) => {
        const Icon = kpi.icon;
        return (
          <article
            key={kpi.label}
            className="flex flex-col gap-2 border-b border-[var(--logistica-line)] bg-[var(--logistica-surface)] px-3.5 py-3 sm:border sm:rounded-md"
          >
            <header className="flex items-center justify-between gap-1.5">
              <h2 className="text-[11px] font-semibold text-[var(--logistica-muted)]">
                {kpi.label}
              </h2>
              <Icon className={`size-4 shrink-0 ${toneIcon[kpi.tone]}`} />
            </header>
            <div className="flex items-end justify-between gap-2">
              <span
                className={`font-heading text-2xl font-bold tabular-nums ${
                  kpi.tone === "error"
                    ? "text-[var(--logistica-error)]"
                    : "text-[var(--logistica-ink)]"
                }`}
              >
                {kpi.value}
              </span>
              <span className="text-right text-[11px] leading-tight text-[var(--logistica-faint)]">
                {kpi.hint}
              </span>
            </div>
          </article>
        );
      })}
    </section>
  );
}
