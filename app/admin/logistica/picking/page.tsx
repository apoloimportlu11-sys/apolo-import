"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ClipboardCheck,
  Loader2,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { createBrowserSupabase } from "@/lib/supabase-client";
import { useAdminRole } from "@/hooks/use-admin-role";
import {
  createPickListFromOrder,
  fetchOrdersReadyForPicking,
  fetchPickLists,
  isLogisticsSchemaMissing,
  PICK_STATUS_LABELS,
  type PickList,
  type PickListStatus,
} from "@/lib/logistics/picking";
import type { LogisticsOrder } from "@/lib/logistics/orders";

export default function PickingPage() {
  const supabase = useMemo(() => createBrowserSupabase(), []);
  const { userId, role } = useAdminRole();
  const canOps = role === "admin" || role === "supervisor" || role === "almacen" || role === "vendor";

  const [lists, setLists] = useState<PickList[]>([]);
  const [readyOrders, setReadyOrders] = useState<LogisticsOrder[]>([]);
  const [loading, setLoading] = useState(true);
  const [creatingId, setCreatingId] = useState<string | null>(null);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [status, setStatus] = useState<PickListStatus | "all">("all");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [pickRows, orderRows] = await Promise.all([
        fetchPickLists(supabase, status),
        fetchOrdersReadyForPicking(supabase),
      ]);
      setLists(pickRows);
      setReadyOrders(orderRows);
      setSchemaMissing(false);
    } catch (e: unknown) {
      const err = e as { message?: string };
      if (isLogisticsSchemaMissing(err) || /pick_lists/i.test(err.message || "")) {
        setSchemaMissing(true);
        setLists([]);
        setReadyOrders([]);
      } else {
        toast.error(err.message || "No se pudo cargar picking");
      }
    } finally {
      setLoading(false);
    }
  }, [supabase, status]);

  useEffect(() => {
    void load();
  }, [load]);

  async function onCreate(orderId: string) {
    if (!canOps) return;
    setCreatingId(orderId);
    try {
      const pick = await createPickListFromOrder(supabase, {
        orderId,
        createdBy: userId,
        assignedTo: userId,
      });
      toast.success(`Picking ${pick.code} creado`);
      await load();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "No se pudo crear picking");
    } finally {
      setCreatingId(null);
    }
  }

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
            <ClipboardCheck className="h-5 w-5 text-[var(--admin-accent)]" />
            <h1 className="text-2xl font-semibold text-[var(--admin-ink)]">Picking</h1>
          </div>
          <p className="max-w-xl text-sm text-[var(--admin-muted)]">
            Prepara pedidos, marca cantidades y al completar se descuenta stock del almacén.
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
          <p className="font-semibold text-amber-50">Falta la migración SQL de Fase 4</p>
          <p className="mt-2">
            Ejecuta <code className="rounded bg-black/30 px-1.5 py-0.5">supabase_logistics_picking.sql</code> en
            Supabase.
          </p>
        </div>
      )}

      {!schemaMissing && readyOrders.length > 0 && (
        <section className="space-y-3">
          <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--admin-muted)]">
            Pedidos listos para preparar
          </h2>
          <div className="grid gap-3 md:grid-cols-2">
            {readyOrders.map((order) => (
              <article
                key={order.id}
                className="flex items-center justify-between gap-3 rounded-2xl border border-[var(--admin-line)] bg-[var(--admin-panel)] p-4"
              >
                <div>
                  <div className="font-mono font-semibold text-[var(--admin-ink)]">{order.code}</div>
                  <div className="text-sm text-[var(--admin-muted)]">
                    {order.client_name || "Cliente"} · {order.total_units} uds
                  </div>
                </div>
                {canOps && (
                  <button
                    type="button"
                    disabled={creatingId === order.id}
                    onClick={() => void onCreate(order.id)}
                    className="rounded-lg bg-[var(--admin-accent)] px-3 py-2 text-xs font-semibold text-black disabled:opacity-60"
                  >
                    {creatingId === order.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      "Crear picking"
                    )}
                  </button>
                )}
              </article>
            ))}
          </div>
        </section>
      )}

      <div className="flex flex-wrap gap-2">
        {(["all", "abierta", "en_proceso", "completada", "cancelada"] as const).map((value) => (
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
            {value === "all" ? "Todas" : PICK_STATUS_LABELS[value]}
          </button>
        ))}
      </div>

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-[var(--admin-muted)]">
          <Loader2 className="h-4 w-4 animate-spin" />
          Cargando…
        </div>
      ) : lists.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--admin-line)] p-8 text-center text-sm text-[var(--admin-muted)]">
          No hay listas de picking.
        </div>
      ) : (
        <div className="overflow-hidden rounded-2xl border border-[var(--admin-line)]">
          <table className="w-full text-left text-sm">
            <thead className="bg-[var(--admin-panel)] text-xs uppercase tracking-wide text-[var(--admin-muted)]">
              <tr>
                <th className="px-4 py-3">Código</th>
                <th className="px-4 py-3">Pedido</th>
                <th className="px-4 py-3">Almacén</th>
                <th className="px-4 py-3">Estado</th>
                <th className="px-4 py-3 text-right">Abrir</th>
              </tr>
            </thead>
            <tbody>
              {lists.map((list) => (
                <tr key={list.id} className="border-t border-[var(--admin-line)]">
                  <td className="px-4 py-3 font-mono text-[var(--admin-ink)]">{list.code}</td>
                  <td className="px-4 py-3">
                    <div className="text-[var(--admin-ink)]">{list.order_code || "—"}</div>
                    <div className="text-xs text-[var(--admin-muted)]">{list.client_name || ""}</div>
                  </td>
                  <td className="px-4 py-3 text-[var(--admin-muted)]">{list.warehouse_name || "—"}</td>
                  <td className="px-4 py-3">
                    <span className="rounded-full bg-[var(--admin-accent)]/15 px-2.5 py-1 text-[10px] font-semibold uppercase text-[var(--admin-accent)]">
                      {PICK_STATUS_LABELS[list.status]}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <Link
                      href={`/admin/logistica/picking/${list.code}`}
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
