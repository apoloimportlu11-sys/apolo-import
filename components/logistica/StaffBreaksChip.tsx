"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Coffee } from "lucide-react";
import { useStaffBreaks } from "@/components/logistica/StaffBreaksProvider";
import {
  breakOverdueMinutes,
  breakRemainingMinutes,
  formatBreakClock,
} from "@/lib/logistics/staff-breaks";
import { gpsRoleLabel } from "@/lib/logistics/gps-trail";

/** Indicador del encabezado: cuántas personas están en receso y hasta cuándo. */
export default function StaffBreaksChip() {
  const { active, now, schemaMissing } = useStaffBreaks();
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onDown = (event: MouseEvent) => {
      if (ref.current && !ref.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  if (schemaMissing || active.length === 0) return null;

  const overdueCount = active.filter(
    (b) => breakOverdueMinutes(b, now) > 0
  ).length;

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-label={`${active.length} en receso`}
        onClick={() => setOpen((v) => !v)}
        className={`inline-flex h-9 items-center gap-1.5 rounded border px-2.5 text-[13px] font-semibold ${
          overdueCount > 0
            ? "border-[var(--logistica-red)] bg-[var(--logistica-red-soft)] text-[var(--logistica-red)]"
            : "border-[var(--logistica-line)] bg-[var(--logistica-input)] text-[var(--logistica-ink)]"
        }`}
      >
        <Coffee className="size-4" />
        <span className="tabular-nums">{active.length}</span>
        <span className="hidden sm:inline">en receso</span>
      </button>

      {open ? (
        <div className="absolute right-0 top-11 z-50 w-72 rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface,var(--logistica-canvas))] p-2 shadow-lg">
          <p className="px-2 pb-1 text-[11px] font-semibold uppercase tracking-wide text-[var(--logistica-muted)]">
            En receso de almuerzo
          </p>
          <ul className="max-h-72 overflow-y-auto">
            {active.map((b) => {
              const over = breakOverdueMinutes(b, now);
              const left = breakRemainingMinutes(b, now);
              return (
                <li
                  key={b.id}
                  className="rounded px-2 py-1.5 text-[13px] hover:bg-[var(--logistica-red-soft)]"
                >
                  <p className="truncate font-semibold text-[var(--logistica-ink)]">
                    {b.userName}
                  </p>
                  <p className="text-xs text-[var(--logistica-muted)]">
                    {gpsRoleLabel(b.userRole)} · desde{" "}
                    {formatBreakClock(b.startedAt)} ·{" "}
                    {over > 0 ? (
                      <span className="font-semibold text-[var(--logistica-red)]">
                        excedido +{over} min
                      </span>
                    ) : (
                      `quedan ${left} min`
                    )}
                  </p>
                </li>
              );
            })}
          </ul>
          <Link
            href="/logistica/vendedores"
            onClick={() => setOpen(false)}
            className="mt-1 block rounded px-2 py-1.5 text-xs font-semibold text-[var(--logistica-primary)] hover:underline"
          >
            Ver personal de campo
          </Link>
        </div>
      ) : null}
    </div>
  );
}
