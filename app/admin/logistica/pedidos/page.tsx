"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Loader2,
  RefreshCw,
  ShoppingCart,
} from "lucide-react";
import { toast } from "sonner";
import { createBrowserSupabase } from "@/lib/supabase-client";
import { useAdminRole } from "@/hooks/use-admin-role";
import {
  fetchOrders,
  isLogisticsSchemaMissing,
  ORDER_STATUS_FLOW,
  ORDER_STATUS_LABELS,
  type LogisticsOrder,
  type OrderStatus,
} from "@/lib/logistics/orders";

const STATUSES: Array<OrderStatus | "all"> = ["all", ...ORDER_STATUS_FLOW];

export default function PedidosPage() {
  const supabase = useMemo(() => createBrowserSupabase(), []);
  const { role, userId } = useAdminRole();
  const [rows, setRows] = useState<LogisticsOrder[]>([]);
  const [status, setStatus] = useState<OrderStatus | "all">("all");
  const [loading, setLoading] = useState(true);
  const [schemaMissing, setSchemaMissing] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchOrders(supabase, { role, userId, status });
      setRows(data);
      setSchemaMissing(false);
    } catch (e: unknown) {
      const err = e as { message?: string };
      if (isLogisticsSchemaMissing(err) || /orders/i.test(err.message || "")) {
        setSchemaMissing(true);
        setRows([]);
      } else {
        toast.error(err.message || "No se pudieron cargar pedidos");
      }
    } finally {
      setLoading(false);
    }
  }, [supabase, role, userId, status]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="mx-auto max-w-6xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <Link
            href="/admin/logistica"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--admin-muted)] hover:text-[var(--admin-ink)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Centro logístico
          </Link>
          <div className="flex items-center gap-2">
            <ShoppingCart className="h-5 w-5 text-[var(--admin-accent)]" />
            <h1 className="text-2xl font-semibold text-[var(--admin-ink)]">Pedidos</h1>
          </div>
          <p className="max-w-xl text-sm text-[var(--admin-muted)]">
            Pedidos confirmados y seguimiento de estados. Puedes crearlos desde una cotización.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-2 rounded-lg border border-[var(--admin-line)] px-3 py-2 text-sm"
        >
          <RefreshCw className="h-4 w-4" />
          Actualizar
        </button>
      </div>

      {schemaMissing && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 text-sm text-amber-100">
          <p className="font-semibold text-amber-50">Falta la migración SQL de Fase 3</p>
          <p className="mt-2">
            Ejecuta <code className="rounded bg-black/30 px-1.5 py-0.5">supabase_logistics_orders.sql</code> en
            Supabase SQL Editor.
          </p>
        </div>
      )}

      <div className="flex flex-wrap gap-2">
        {STATUSES.map((value) => (
          <button
            key={value}
            type="button"
            onClick={() => setStatus(value)}
            className={`rounded-full px-3 py-1.5 text-xs font-semibold ${
              status === value
                ? "bg-[var(--admin-accent)] text-black"
                : "border border-[var(--admin-line)] text-[var(--admin-muted)]"
            }`}
          >
            {value === "all" ? "Todos" : ORDER_STATUS_LABELS[value]}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-[var(--admin-muted)]">
          <Loader2 className="h-4 w-4 animate-spin" />
          Cargando pedidos…
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--admin-line)] p-8 text-center text-sm text-[var(--admin-muted)]">
          No hay pedidos. Abre una cotización y usa <strong>Convertir a pedido</strong>.
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[var(--admin-line)]">
          <table className="w-full text-left text-sm">
            <thead className="bg-[var(--admin-panel)] text-xs uppercase tracking-wide text-[var(--admin-muted)]">
              <tr>
                <th className="px-4 py-3">Código</th>
                <th className="px-4 py-3">Cliente</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3">Unidades</th>
                <th className="px-4 py-3">Vendedor</th>
                <th className="px-4 py-3 text-right">Detalle</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((row) => (
                <tr key={row.id} className="border-t border-[var(--admin-line)]">
                  <td className="px-4 py-3 font-mono text-[var(--admin-ink)]">{row.code}</td>
                  <td className="px-4 py-3">
                    <div className="text-[var(--admin-ink)]">{row.client_name || "—"}</div>
                    <div className="text-xs text-[var(--admin-muted)]">
                      {[row.city, row.phone].filter(Boolean).join(" · ")}
                    </div>
                  </td>
                  <td className="px-4 py-3">
                    <span className="rounded-full bg-[var(--admin-accent)]/15 px-2.5 py-1 text-[10px] font-semibold uppercase text-[var(--admin-accent)]">
                      {ORDER_STATUS_LABELS[row.status] || row.status}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-[var(--admin-muted)]">{row.total_units}</td>
                  <td className="px-4 py-3 text-[var(--admin-muted)]">{row.seller_name || "—"}</td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/admin/logistica/pedidos/${row.code}`}
                      className="rounded-lg border border-[var(--admin-line)] px-3 py-1.5 text-xs font-medium"
                    >
                      Abrir
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
