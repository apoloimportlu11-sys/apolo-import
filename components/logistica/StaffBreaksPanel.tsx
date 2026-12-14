"use client";

import { Coffee } from "lucide-react";
import { useStaffBreaks } from "@/components/logistica/StaffBreaksProvider";
import {
  breakDurationMinutes,
  breakOverdueMinutes,
  breakRemainingMinutes,
  formatBreakClock,
  isBreakActive,
} from "@/lib/logistics/staff-breaks";
import { gpsRoleLabel } from "@/lib/logistics/gps-trail";

/**
 * Panel de recesos de almuerzo. Con `userId` muestra solo a esa persona;
 * sin él, a todos los que están en receso ahora (y los que ya almorzaron hoy).
 */
export default function StaffBreaksPanel({
  userId,
  onSelectUser,
}: {
  userId?: string;
  onSelectUser?: (userId: string) => void;
}) {
  const { breaks, now, schemaMissing } = useStaffBreaks();
  if (schemaMissing) return null;

  const list = userId ? breaks.filter((b) => b.userId === userId) : breaks;
  const active = list.filter(isBreakActive);
  const done = list.filter((b) => !isBreakActive(b) && b.counts);
  if (active.length === 0 && (userId || done.length === 0)) return null;

  return (
    <div className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4">
      <div className="flex items-center gap-2">
        <Coffee className="size-4 text-[var(--logistica-muted)]" />
        <h2 className="font-heading text-base font-semibold">
          {active.length > 0 ? "En receso ahora" : "Almuerzos de hoy"}
        </h2>
        {active.length > 0 ? (
          <span className="ml-auto rounded-full bg-[var(--logistica-red-soft)] px-2 py-0.5 text-xs font-semibold text-[var(--logistica-red)]">
            {active.length}
          </span>
        ) : null}
      </div>

      {active.length > 0 ? (
        <ul className="mt-3 space-y-1.5">
          {active.map((b) => {
            const over = breakOverdueMinutes(b, now);
            const left = breakRemainingMinutes(b, now);
            const body = (
              <>
                <span className="block truncate text-sm font-semibold text-[var(--logistica-ink)]">
                  {b.userName}
                </span>
                <span className="block text-xs text-[var(--logistica-muted)]">
                  {gpsRoleLabel(b.userRole)} · {formatBreakClock(b.startedAt)} –{" "}
                  {formatBreakClock(b.plannedEndAt)} ·{" "}
                  {over > 0 ? (
                    <strong className="text-[var(--logistica-red)]">
                      excedido +{over} min
                    </strong>
                  ) : (
                    `quedan ${left} min`
                  )}
                </span>
              </>
            );
            return (
              <li key={b.id}>
                {onSelectUser ? (
                  <button
                    type="button"
                    onClick={() => onSelectUser(b.userId)}
                    className="w-full rounded-md border border-[var(--logistica-line)] px-2.5 py-2 text-left hover:bg-[var(--logistica-subtle)]"
                  >
                    {body}
                  </button>
                ) : (
                  <div className="rounded-md border border-[var(--logistica-line)] px-2.5 py-2">
                    {body}
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      ) : null}

      {!userId && done.length > 0 ? (
        <div className="mt-3">
          <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--logistica-muted)]">
            Ya almorzaron
          </p>
          <ul className="mt-1 space-y-1 text-xs text-[var(--logistica-ink)]">
            {done.slice(0, 8).map((b) => {
              const over = breakOverdueMinutes(b);
              return (
                <li key={b.id} className="flex items-center justify-between gap-2">
                  <span className="truncate">{b.userName}</span>
                  <span className="shrink-0 text-[var(--logistica-muted)]">
                    {formatBreakClock(b.startedAt)}–
                    {b.endedAt ? formatBreakClock(b.endedAt) : ""} ·{" "}
                    {breakDurationMinutes(b)} min
                    {over > 0 ? (
                      <strong className="text-[var(--logistica-red)]">
                        {" "}
                        (+{over})
                      </strong>
                    ) : null}
                  </span>
                </li>
              );
            })}
          </ul>
        </div>
      ) : null}
    </div>
  );
}
