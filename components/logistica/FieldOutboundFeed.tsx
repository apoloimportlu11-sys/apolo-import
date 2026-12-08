import Link from "next/link";
import { ArrowDownToLine, PackageMinus } from "lucide-react";
import type { FieldOutboundRow } from "@/lib/logistics/field-outbound";
import { FieldEmpty } from "@/components/logistica/FieldState";

function formatWhen(iso: string) {
  try {
    return new Intl.DateTimeFormat("es-PE", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return "—";
  }
}

export default function FieldOutboundFeed({
  items,
  title = "Salidas por cliente",
  description = "Producto descontado al completar picking",
  showAllLink = true,
}: {
  items: FieldOutboundRow[];
  title?: string;
  description?: string;
  showAllLink?: boolean;
}) {
  return (
    <section
      aria-label="Salidas de inventario"
      className="flex flex-col rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)]"
    >
      <header className="flex items-center justify-between gap-2 border-b border-[var(--logistica-line)] px-4 py-3">
        <div className="flex items-start gap-2">
          <PackageMinus className="mt-0.5 size-4 text-[var(--logistica-primary)]" />
          <div>
            <h2 className="font-heading text-[15px] font-semibold">{title}</h2>
            <p className="text-xs text-[var(--logistica-muted)]">{description}</p>
          </div>
        </div>
        {showAllLink ? (
          <Link
            href="/logistica/salidas"
            className="inline-flex items-center gap-1 text-sm font-semibold text-[var(--logistica-red)] hover:underline"
          >
            Ver salidas
            <ArrowDownToLine className="size-3.5" />
          </Link>
        ) : null}
      </header>

      {items.length === 0 ? (
        <div className="p-4">
          <FieldEmpty
            title="Sin salidas recientes"
            description="Cuando completes un picking, aquí verás qué producto salió para qué cliente."
          />
        </div>
      ) : (
        <ul className="divide-y divide-[var(--logistica-line)]">
          {items.map((item) => (
            <li
              key={item.pickListId}
              className="border-l-4 border-l-[var(--logistica-primary)] px-4 py-3"
            >
              <div className="flex items-start justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm text-[var(--logistica-ink)]">
                    <strong>{item.clientName}</strong>
                    <span className="text-[var(--logistica-muted)]">
                      {" "}
                      · {item.orderCode}
                    </span>
                  </p>
                  <p className="mt-0.5 text-xs text-[var(--logistica-muted)]">
                    Picking {item.pickListCode}
                    {item.totalUnits > 0 ? ` · ${item.totalUnits} und.` : ""}
                  </p>
                </div>
                <span className="shrink-0 font-logistica-mono text-xs tabular-nums text-[var(--logistica-muted)]">
                  {formatWhen(item.completedAt)}
                </span>
              </div>
              <ul className="mt-2 space-y-1">
                {item.lines.map((line, idx) => (
                  <li
                    key={`${item.pickListId}-${idx}`}
                    className="text-sm text-[var(--logistica-ink)]"
                  >
                    <span className="font-semibold tabular-nums text-[var(--logistica-primary)]">
                      −{line.qtyPicked}
                    </span>{" "}
                    {[line.brand, line.productName].filter(Boolean).join(" ")}
                    {line.presentationLabel
                      ? ` · ${line.presentationLabel}`
                      : ""}
                  </li>
                ))}
              </ul>
              {item.customerId ? (
                <Link
                  href={`/logistica/establecimientos?q=${encodeURIComponent(item.clientName)}`}
                  className="mt-2 inline-block text-xs font-semibold text-[var(--logistica-primary)] hover:underline"
                >
                  Ver establecimiento
                </Link>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
