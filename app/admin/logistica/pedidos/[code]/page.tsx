"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { createBrowserSupabase } from "@/lib/supabase-client";
import { useAdminRole } from "@/hooks/use-admin-role";
import {
  fetchOrderByCode,
  fetchOrderHistory,
  ORDER_STATUS_FLOW,
  ORDER_STATUS_LABELS,
  updateOrderStatus,
  type LogisticsOrder,
  type OrderStatus,
  type OrderStatusEvent,
} from "@/lib/logistics/orders";
import { createPickListFromOrder } from "@/lib/logistics/picking";

export default function PedidoDetailPage() {
  const params = useParams<{ code: string }>();
  const code = decodeURIComponent(params.code || "");
  const supabase = useMemo(() => createBrowserSupabase(), []);
  const { userId, role } = useAdminRole();
  const canChange =
    role === "admin" || role === "supervisor" || role === "vendor" || role === "almacen";

  const [order, setOrder] = useState<LogisticsOrder | null>(null);
  const [history, setHistory] = useState<OrderStatusEvent[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [creatingPick, setCreatingPick] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchOrderByCode(supabase, code);
      setOrder(data);
      if (data) {
        const events = await fetchOrderHistory(supabase, data.id);
        setHistory(events);
      } else {
        setHistory([]);
      }
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "No se pudo cargar el pedido");
      setOrder(null);
    } finally {
      setLoading(false);
    }
  }, [supabase, code]);

  useEffect(() => {
    void load();
  }, [load]);

  async function onStatus(next: OrderStatus) {
    if (!order || next === order.status || !canChange) return;
    setSaving(true);
    try {
      await updateOrderStatus(supabase, {
        orderId: order.id,
        fromStatus: order.status,
        toStatus: next,
        changedBy: userId,
      });
      toast.success(`Estado: ${ORDER_STATUS_LABELS[next]}`);
      await load();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "No se pudo actualizar");
    } finally {
      setSaving(false);
    }
  }

  async function onCreatePicking() {
    if (!order) return;
    setCreatingPick(true);
    try {
      const pick = await createPickListFromOrder(supabase, {
        orderId: order.id,
        createdBy: userId,
        assignedTo: userId,
      });
      toast.success(`Picking ${pick.code} creado`);
      window.location.href = `/admin/logistica/picking/${pick.code}`;
    } catch (e: unknown) {
      const message = e instanceof Error ? e.message : "No se pudo crear picking";
      if (/pick_lists/i.test(message)) {
        toast.error("Falta ejecutar supabase_logistics_picking.sql");
      } else {
        toast.error(message);
      }
    } finally {
      setCreatingPick(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-20 text-[var(--admin-muted)]">
        <Loader2 className="h-5 w-5 animate-spin text-[var(--admin-accent)]" />
        Cargando pedido
      </div>
    );
  }

  if (!order) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-[var(--admin-line)] bg-[var(--admin-panel)] px-6 py-12 text-center">
        <h1 className="text-2xl text-[var(--admin-ink)]">Pedido no encontrado</h1>
        <p className="mt-2 text-sm text-[var(--admin-muted)]">
          Código <span className="font-mono">{code}</span>
        </p>
        <Link href="/admin/logistica/pedidos" className="mt-4 inline-flex text-sm text-[var(--admin-accent)]">
          Volver a pedidos
        </Link>
      </div>
    );
  }

  const lines = order.lines || [];

  return (
    <div className="mx-auto max-w-3xl space-y-6 pb-10">
      <Link
        href="/admin/logistica/pedidos"
        className="inline-flex items-center gap-1.5 text-sm text-[var(--admin-muted)] hover:text-[var(--admin-ink)]"
      >
        <ArrowLeft className="h-4 w-4" />
        Pedidos
      </Link>

      <div className="rounded-2xl border border-[var(--admin-line)] bg-[var(--admin-panel)] p-5 sm:p-6">
        <p className="text-xs font-semibold uppercase tracking-widest text-[var(--admin-muted)]">
          Pedido operativo
        </p>
        <h1 className="mt-2 font-mono text-2xl font-semibold text-[var(--admin-ink)] sm:text-3xl">
          {order.code}
        </h1>
        <p className="mt-2 text-sm text-[var(--admin-muted)]">
          {order.client_name || "Sin cliente"} · {order.city || "—"} · {order.phone || "—"}
        </p>
        <p className="mt-1 text-sm text-[var(--admin-muted)]">
          Estado: <strong className="text-[var(--admin-ink)]">{ORDER_STATUS_LABELS[order.status]}</strong> ·{" "}
          {order.total_units} unidades
        </p>

        {canChange && (
          <div className="mt-4 flex flex-wrap gap-2">
            {ORDER_STATUS_FLOW.map((status) => (
              <button
                key={status}
                type="button"
                disabled={saving || status === order.status}
                onClick={() => void onStatus(status)}
                className={`rounded-full px-3 py-1.5 text-xs font-semibold disabled:opacity-50 ${
                  status === order.status
                    ? "bg-[var(--admin-accent)] text-black"
                    : "border border-[var(--admin-line)] text-[var(--admin-muted)] hover:text-[var(--admin-ink)]"
                }`}
              >
                {ORDER_STATUS_LABELS[status]}
              </button>
            ))}
          </div>
        )}

        <div className="mt-4">
          {order.pick_list_id ? (
            <Link
              href="/admin/logistica/picking"
              className="inline-flex rounded-lg border border-emerald-500/40 bg-emerald-500/10 px-3 py-2 text-xs font-semibold text-emerald-300"
            >
              Ver picking del pedido
            </Link>
          ) : (
            canChange && (
              <button
                type="button"
                disabled={creatingPick}
                onClick={() => void onCreatePicking()}
                className="inline-flex items-center gap-2 rounded-lg bg-[var(--admin-accent)] px-3 py-2 text-xs font-semibold text-black disabled:opacity-60"
              >
                {creatingPick && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
                Crear picking
              </button>
            )
          )}
        </div>
      </div>

      <div className="rounded-2xl border border-[var(--admin-line)] bg-[var(--admin-panel)] p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--admin-muted)]">
          Líneas
        </h2>
        <ul className="mt-3 divide-y divide-[var(--admin-line)]">
          {lines.map((line, index) => (
            <li key={line.id || index} className="flex items-start justify-between gap-3 py-3 text-sm">
              <div>
                <div className="font-medium text-[var(--admin-ink)]">{line.product_name}</div>
                <div className="text-[var(--admin-muted)]">
                  {[line.brand, line.presentation_label].filter(Boolean).join(" · ") || "—"}
                </div>
              </div>
              <div className="font-semibold text-[var(--admin-ink)]">x{line.quantity}</div>
            </li>
          ))}
        </ul>
        {order.notes && (
          <p className="mt-3 rounded-xl border border-[var(--admin-line)] px-3 py-2 text-sm text-[var(--admin-muted)]">
            {order.notes}
          </p>
        )}
      </div>

      <div className="rounded-2xl border border-[var(--admin-line)] bg-[var(--admin-panel)] p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--admin-muted)]">
          Historial
        </h2>
        {history.length === 0 ? (
          <p className="mt-3 text-sm text-[var(--admin-muted)]">Sin eventos.</p>
        ) : (
          <ul className="mt-3 space-y-2 text-sm">
            {history.map((event) => (
              <li key={event.id} className="rounded-xl border border-[var(--admin-line)] px-3 py-2">
                <div className="text-[var(--admin-ink)]">
                  {event.from_status
                    ? `${ORDER_STATUS_LABELS[event.from_status as OrderStatus] || event.from_status} → `
                    : ""}
                  {ORDER_STATUS_LABELS[event.to_status as OrderStatus] || event.to_status}
                </div>
                <div className="text-xs text-[var(--admin-muted)]">
                  {new Date(event.created_at).toLocaleString("es-PE")}
                  {event.note ? ` · ${event.note}` : ""}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
