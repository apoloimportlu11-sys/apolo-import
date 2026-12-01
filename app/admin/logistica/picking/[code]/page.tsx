"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { createBrowserSupabase } from "@/lib/supabase-client";
import { useAdminRole } from "@/hooks/use-admin-role";
import {
  completePickList,
  fetchPickListByCode,
  PICK_STATUS_LABELS,
  updatePickLineQty,
  type PickList,
} from "@/lib/logistics/picking";

export default function PickListDetailPage() {
  const params = useParams<{ code: string }>();
  const code = decodeURIComponent(params.code || "");
  const supabase = useMemo(() => createBrowserSupabase(), []);
  const { userId, role } = useAdminRole();
  const canEdit = role === "admin" || role === "supervisor" || role === "almacen";

  const [pick, setPick] = useState<PickList | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [qtys, setQtys] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchPickListByCode(supabase, code);
      setPick(data);
      const next: Record<string, string> = {};
      for (const line of data?.lines || []) {
        next[line.id] = String(line.qty_picked ?? 0);
      }
      setQtys(next);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "No se pudo cargar");
      setPick(null);
    } finally {
      setLoading(false);
    }
  }, [supabase, code]);

  useEffect(() => {
    void load();
  }, [load]);

  async function saveLine(lineId: string) {
    if (!canEdit || !pick || pick.status === "completada") return;
    setSaving(true);
    try {
      await updatePickLineQty(supabase, lineId, Number(qtys[lineId] || 0));
      toast.success("Cantidad guardada");
      await load();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "Error al guardar");
    } finally {
      setSaving(false);
    }
  }

  async function fillAllRequested() {
    if (!pick?.lines) return;
    const next = { ...qtys };
    for (const line of pick.lines) {
      next[line.id] = String(line.qty_requested);
    }
    setQtys(next);
  }

  async function onComplete() {
    if (!pick || !canEdit) return;
    setSaving(true);
    try {
      for (const line of pick.lines || []) {
        const qty = Number(qtys[line.id] || 0);
        if (qty !== line.qty_picked) {
          await updatePickLineQty(supabase, line.id, qty);
        }
      }
      await completePickList(supabase, { pickListId: pick.id, completedBy: userId });
      toast.success("Picking completado · stock descontado");
      await load();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "No se pudo completar");
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-20 text-[var(--admin-muted)]">
        <Loader2 className="h-5 w-5 animate-spin text-[var(--admin-accent)]" />
        Cargando picking
      </div>
    );
  }

  if (!pick) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-[var(--admin-line)] p-8 text-center">
        <p className="text-[var(--admin-ink)]">Picking no encontrado</p>
        <Link href="/admin/logistica/picking" className="mt-3 inline-block text-sm text-[var(--admin-accent)]">
          Volver
        </Link>
      </div>
    );
  }

  const locked = pick.status === "completada" || pick.status === "cancelada";

  return (
    <div className="mx-auto max-w-3xl space-y-6 pb-10">
      <Link
        href="/admin/logistica/picking"
        className="inline-flex items-center gap-1.5 text-sm text-[var(--admin-muted)] hover:text-[var(--admin-ink)]"
      >
        <ArrowLeft className="h-4 w-4" />
        Picking
      </Link>

      <div className="rounded-2xl border border-[var(--admin-line)] bg-[var(--admin-panel)] p-5">
        <p className="text-xs font-semibold uppercase tracking-widest text-[var(--admin-muted)]">
          Lista de preparación
        </p>
        <h1 className="mt-2 font-mono text-2xl font-semibold text-[var(--admin-ink)]">{pick.code}</h1>
        <p className="mt-2 text-sm text-[var(--admin-muted)]">
          Pedido {pick.order_code || "—"} · {pick.client_name || "Cliente"} ·{" "}
          {pick.warehouse_name || "Almacén"} · {PICK_STATUS_LABELS[pick.status]}
        </p>

        {canEdit && !locked && (
          <div className="mt-4 flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void fillAllRequested()}
              className="rounded-lg border border-[var(--admin-line)] px-3 py-2 text-xs font-medium"
            >
              Marcar todo lo solicitado
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void onComplete()}
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--admin-accent)] px-3 py-2 text-xs font-semibold text-black disabled:opacity-60"
            >
              {saving && <Loader2 className="h-3.5 w-3.5 animate-spin" />}
              Completar y descontar stock
            </button>
          </div>
        )}
      </div>

      <div className="rounded-2xl border border-[var(--admin-line)] bg-[var(--admin-panel)] p-5">
        <h2 className="text-sm font-semibold uppercase tracking-wide text-[var(--admin-muted)]">
          Líneas
        </h2>
        <ul className="mt-3 divide-y divide-[var(--admin-line)]">
          {(pick.lines || []).map((line) => (
            <li key={line.id} className="flex flex-wrap items-center justify-between gap-3 py-3">
              <div className="min-w-0 flex-1">
                <div className="font-medium text-[var(--admin-ink)]">{line.product_name}</div>
                <div className="text-sm text-[var(--admin-muted)]">
                  {[line.brand, line.presentation_label].filter(Boolean).join(" · ") || "—"} ·
                  solicitado {line.qty_requested}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <input
                  type="number"
                  min={0}
                  max={line.qty_requested}
                  disabled={locked || !canEdit}
                  value={qtys[line.id] ?? "0"}
                  onChange={(e) => setQtys((q) => ({ ...q, [line.id]: e.target.value }))}
                  className="w-20 rounded-lg border border-[var(--admin-line)] bg-[var(--admin-input)] px-2 py-1.5 text-sm"
                />
                {!locked && canEdit && (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void saveLine(line.id)}
                    className="rounded-lg border border-[var(--admin-line)] px-2 py-1.5 text-xs"
                  >
                    OK
                  </button>
                )}
              </div>
            </li>
          ))}
        </ul>
      </div>
    </div>
  );
}
