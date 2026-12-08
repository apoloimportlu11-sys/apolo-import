"use client";

import { useState } from "react";
import Link from "next/link";
import { ChevronDown, Package, Store } from "lucide-react";
import type { FieldOrderFeedItem } from "@/lib/logistics/field-orders";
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

function statusLabel(status: string) {
  const map: Record<string, string> = {
    confirmado: "Confirmado",
    en_preparacion: "En preparación",
    listo_despacho: "Listo despacho",
    en_ruta: "En ruta",
    entregado: "Entregado",
    cancelado: "Cancelado",
  };
  return map[status] || status || "—";
}

export default function FieldOrdersFeed({
  items,
  showAllLink = true,
}: {
  items: FieldOrderFeedItem[];
  showAllLink?: boolean;
}) {
  const [openId, setOpenId] = useState<string | null>(null);

  return (
    <section
      aria-label="Pedidos de campo"
      className="flex flex-col rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)]"
    >
      <header className="flex items-center justify-between gap-2 border-b border-[var(--logistica-line)] px-4 py-3">
        <div className="flex items-start gap-2">
          <Package className="mt-0.5 size-4 text-[var(--logistica-warning)]" />
          <div>
            <h2 className="font-heading text-[15px] font-semibold">
              Pedidos de campo
            </h2>
            <p className="text-xs text-[var(--logistica-muted)]">
              Producto, local y vendedor · sin salir de logística
            </p>
          </div>
        </div>
        {showAllLink ? (
          <Link
            href="/logistica/pedidos"
            className="text-sm font-semibold text-[var(--logistica-red)] hover:underline"
          >
            Ver todos
          </Link>
        ) : null}
      </header>

      {items.length === 0 ? (
        <div className="p-4">
          <FieldEmpty
            title="Sin pedidos de campo"
            description="Cuando un vendedor registre una venta en la app, aparece aquí para alistar."
          />
        </div>
      ) : (
        <ul className="divide-y divide-[var(--logistica-line)]">
          {items.map((item) => {
            const open = openId === item.id;
            return (
              <li key={item.id}>
                <button
                  type="button"
                  onClick={() => setOpenId(open ? null : item.id)}
                  className="flex w-full items-start justify-between gap-3 border-l-4 border-l-[var(--logistica-warning)] px-4 py-3 text-left transition-colors hover:bg-[var(--logistica-subtle)]"
                  aria-expanded={open}
                >
                  <div className="min-w-0">
                    <p className="text-sm text-[var(--logistica-ink)]">
                      <strong>{item.clientName}</strong>
                      <span className="text-[var(--logistica-muted)]">
                        {" "}
                        · {item.code}
                      </span>
                    </p>
                    <p className="mt-0.5 text-sm font-medium text-[var(--logistica-ink)]">
                      {item.productSummary}
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--logistica-muted)]">
                      {item.sellerName || "Vendedor"}
                      {item.totalUnits > 0 ? ` · ${item.totalUnits} und.` : ""}
                      {" · "}
                      {statusLabel(item.status)}
                    </p>
                  </div>
                  <span className="flex shrink-0 items-center gap-1.5">
                    <span className="font-logistica-mono text-xs tabular-nums text-[var(--logistica-muted)]">
                      {formatWhen(item.createdAt)}
                    </span>
                    <ChevronDown
                      className={`size-4 text-[var(--logistica-muted)] transition-transform ${
                        open ? "rotate-180" : ""
                      }`}
                    />
                  </span>
                </button>

                {open ? (
                  <div className="border-t border-[var(--logistica-line)] bg-[var(--logistica-subtle)] px-4 py-3">
                    <ul className="space-y-1.5">
                      {item.lines.length === 0 ? (
                        <li className="text-sm text-[var(--logistica-muted)]">
                          Sin líneas de producto.
                        </li>
                      ) : (
                        item.lines.map((line, idx) => (
                          <li
                            key={`${item.id}-line-${idx}`}
                            className="text-sm text-[var(--logistica-ink)]"
                          >
                            <span className="font-semibold tabular-nums">
                              {line.quantity}×
                            </span>{" "}
                            {[line.brand, line.productName]
                              .filter(Boolean)
                              .join(" ")}
                            {line.presentationLabel
                              ? ` · ${line.presentationLabel}`
                              : ""}
                          </li>
                        ))
                      )}
                    </ul>
                    {item.customerId ? (
                      <Link
                        href={`/logistica/establecimientos?q=${encodeURIComponent(item.clientName)}`}
                        className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--logistica-primary)] hover:underline"
                      >
                        <Store className="size-3.5" />
                        Ver establecimiento
                      </Link>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
