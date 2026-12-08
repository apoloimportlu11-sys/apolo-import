import type { FieldEstablishmentSignal } from "@/lib/logistics/field-read";
import { fieldSignalLabel } from "@/lib/logistics/field-read";

const STYLES: Record<FieldEstablishmentSignal, string> = {
  nuevo:
    "bg-[var(--logistica-success-soft)] text-[var(--logistica-on-success-soft)]",
  venta:
    "bg-[var(--logistica-warning-soft)] text-[var(--logistica-on-warning-soft)]",
  normal: "bg-[var(--logistica-subtle)] text-[var(--logistica-muted)]",
};

export function establishmentSignalAccent(
  signal: FieldEstablishmentSignal
): string {
  if (signal === "nuevo") return "border-l-[var(--logistica-success)]";
  if (signal === "venta") return "border-l-[var(--logistica-warning)]";
  return "border-l-transparent";
}

export default function EstablishmentSignalBadge({
  signal,
}: {
  signal: FieldEstablishmentSignal;
}) {
  if (signal === "normal") return null;
  return (
    <span
      className={`inline-flex items-center rounded px-2 py-0.5 text-[10px] font-bold uppercase tracking-wide ${STYLES[signal]}`}
    >
      {fieldSignalLabel(signal)}
    </span>
  );
}
