"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowLeftRight,
  Loader2,
  Plus,
  RefreshCw,
  Search,
} from "lucide-react";
import { toast } from "sonner";
import { createBrowserSupabase } from "@/lib/supabase-client";
import { useAdminRole } from "@/hooks/use-admin-role";
import { fetchWarehouses, type Warehouse } from "@/lib/logistics/warehouses";
import {
  confirmTransfer,
  createTransfer,
  fetchTransfers,
  isLogisticsSchemaMissing,
  searchProductsForTransfer,
  TRANSFER_STATUS_LABELS,
  type StockTransfer,
  type StockTransferLine,
} from "@/lib/logistics/transfers";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const fieldClass =
  "w-full rounded-lg border border-[var(--admin-line)] bg-[var(--admin-input)] px-3 py-2 text-sm text-[var(--admin-ink)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--admin-accent)]";

export default function TransferenciasPage() {
  const supabase = useMemo(() => createBrowserSupabase(), []);
  const { userId, role } = useAdminRole();
  const canOps = role === "admin" || role === "supervisor" || role === "almacen";

  const [rows, setRows] = useState<StockTransfer[]>([]);
  const [warehouses, setWarehouses] = useState<Warehouse[]>([]);
  const [loading, setLoading] = useState(true);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [open, setOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [confirmingId, setConfirmingId] = useState<string | null>(null);
  const [fromId, setFromId] = useState("");
  const [toId, setToId] = useState("");
  const [notes, setNotes] = useState("");
  const [productQuery, setProductQuery] = useState("");
  const [productHits, setProductHits] = useState<
    Array<{ id: string; name: string; brand?: string | null; stock: number }>
  >([]);
  const [lines, setLines] = useState<StockTransferLine[]>([]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [transfers, wh] = await Promise.all([
        fetchTransfers(supabase),
        fetchWarehouses(supabase),
      ]);
      setRows(transfers);
      setWarehouses(wh.filter((w) => w.is_active !== false));
      setSchemaMissing(false);
    } catch (e: unknown) {
      const err = e as { message?: string };
      if (isLogisticsSchemaMissing(err) || /stock_transfers/i.test(err.message || "")) {
        setSchemaMissing(true);
        setRows([]);
      } else {
        toast.error(err.message || "No se pudieron cargar transferencias");
      }
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    const q = productQuery.trim();
    if (q.length < 2) {
      setProductHits([]);
      return;
    }
    const timer = setTimeout(() => {
      void searchProductsForTransfer(supabase, q)
        .then(setProductHits)
        .catch(() => setProductHits([]));
    }, 250);
    return () => clearTimeout(timer);
  }, [productQuery, supabase]);

  function openCreate() {
    setFromId(warehouses[0]?.id || "");
    setToId(warehouses[1]?.id || warehouses[0]?.id || "");
    setNotes("");
    setLines([]);
    setProductQuery("");
    setProductHits([]);
    setOpen(true);
  }

  function addProduct(product: { id: string; name: string; brand?: string | null }) {
    setLines((current) => {
      if (current.some((line) => line.product_id === product.id)) return current;
      return [
        ...current,
        {
          product_id: product.id,
          product_name: product.name,
          quantity: 1,
        },
      ];
    });
    setProductQuery("");
    setProductHits([]);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!canOps) return;
    setSaving(true);
    try {
      const transfer = await createTransfer(supabase, {
        fromWarehouseId: fromId,
        toWarehouseId: toId,
        notes,
        createdBy: userId,
        lines,
      });
      toast.success(`Transferencia ${transfer.code} creada`);
      setOpen(false);
      await load();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "No se pudo crear");
    } finally {
      setSaving(false);
    }
  }

  async function onConfirm(id: string) {
    if (!canOps) return;
    setConfirmingId(id);
    try {
      await confirmTransfer(supabase, { transferId: id, confirmedBy: userId });
      toast.success("Transferencia confirmada · stock movido");
      await load();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "No se pudo confirmar");
    } finally {
      setConfirmingId(null);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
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
            <ArrowLeftRight className="h-5 w-5 text-[var(--admin-accent)]" />
            <h1 className="text-2xl font-semibold text-[var(--admin-ink)]">Transferencias</h1>
          </div>
          <p className="max-w-xl text-sm text-[var(--admin-muted)]">
            Mueve stock entre WH-01 y WH-02 (u otros almacenes).
          </p>
        </div>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-2 rounded-lg border border-[var(--admin-line)] px-3 py-2 text-sm"
          >
            <RefreshCw className="h-4 w-4" />
            Actualizar
          </button>
          {canOps && !schemaMissing && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--admin-accent)] px-3 py-2 text-sm font-semibold text-black"
            >
              <Plus className="h-4 w-4" />
              Nueva
            </button>
          )}
        </div>
      </div>

      {schemaMissing && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 text-sm text-amber-100">
          <p className="font-semibold text-amber-50">Falta la migración SQL de Fase 4</p>
          <p className="mt-2">
            Ejecuta <code className="rounded bg-black/30 px-1.5 py-0.5">supabase_logistics_picking.sql</code>.
          </p>
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-[var(--admin-muted)]">
          <Loader2 className="h-4 w-4 animate-spin" />
          Cargando…
        </div>
      ) : rows.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--admin-line)] p-8 text-center text-sm text-[var(--admin-muted)]">
          No hay transferencias.
        </div>
      ) : (
        <div className="space-y-3">
          {rows.map((row) => (
            <article
              key={row.id}
              className="rounded-2xl border border-[var(--admin-line)] bg-[var(--admin-panel)] p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="font-mono font-semibold text-[var(--admin-ink)]">{row.code}</div>
                  <p className="mt-1 text-sm text-[var(--admin-muted)]">
                    {row.from_warehouse_name || "Origen"} → {row.to_warehouse_name || "Destino"} ·{" "}
                    {TRANSFER_STATUS_LABELS[row.status]}
                  </p>
                </div>
                {canOps && row.status === "borrador" && (
                  <button
                    type="button"
                    disabled={confirmingId === row.id}
                    onClick={() => void onConfirm(row.id)}
                    className="rounded-lg bg-[var(--admin-accent)] px-3 py-2 text-xs font-semibold text-black disabled:opacity-60"
                  >
                    {confirmingId === row.id ? (
                      <Loader2 className="h-4 w-4 animate-spin" />
                    ) : (
                      "Confirmar"
                    )}
                  </button>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg border-[var(--admin-line)] bg-[var(--admin-panel)] text-[var(--admin-ink)]">
          <DialogHeader>
            <DialogTitle>Nueva transferencia</DialogTitle>
            <DialogDescription className="text-[var(--admin-muted)]">
              Queda en borrador hasta que la confirmes (ahí mueve stock).
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={onSubmit} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs font-semibold uppercase tracking-wide text-[var(--admin-muted)]">
                Origen
                <select className={fieldClass} value={fromId} onChange={(e) => setFromId(e.target.value)} required>
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.code} · {w.name}
                    </option>
                  ))}
                </select>
              </label>
              <label className="space-y-1 text-xs font-semibold uppercase tracking-wide text-[var(--admin-muted)]">
                Destino
                <select className={fieldClass} value={toId} onChange={(e) => setToId(e.target.value)} required>
                  {warehouses.map((w) => (
                    <option key={w.id} value={w.id}>
                      {w.code} · {w.name}
                    </option>
                  ))}
                </select>
              </label>
            </div>

            <div className="relative">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--admin-faint)]" />
              <input
                className={`${fieldClass} pl-9`}
                placeholder="Buscar producto…"
                value={productQuery}
                onChange={(e) => setProductQuery(e.target.value)}
              />
              {productHits.length > 0 && (
                <ul className="absolute z-10 mt-1 max-h-48 w-full overflow-auto rounded-xl border border-[var(--admin-line)] bg-[var(--admin-panel)] shadow-lg">
                  {productHits.map((p) => (
                    <li key={p.id}>
                      <button
                        type="button"
                        className="w-full px-3 py-2 text-left text-sm hover:bg-black/10"
                        onClick={() => addProduct(p)}
                      >
                        {p.name}
                        <span className="ml-2 text-xs text-[var(--admin-muted)]">stock {p.stock}</span>
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {lines.length > 0 && (
              <ul className="space-y-2">
                {lines.map((line, index) => (
                  <li
                    key={line.product_id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-[var(--admin-line)] px-3 py-2 text-sm"
                  >
                    <span className="min-w-0 truncate">{line.product_name}</span>
                    <input
                      type="number"
                      min={1}
                      className="w-20 rounded-lg border border-[var(--admin-line)] bg-[var(--admin-input)] px-2 py-1"
                      value={line.quantity}
                      onChange={(e) =>
                        setLines((current) =>
                          current.map((row, i) =>
                            i === index
                              ? { ...row, quantity: Math.max(1, Number(e.target.value) || 1) }
                              : row
                          )
                        )
                      }
                    />
                  </li>
                ))}
              </ul>
            )}

            <label className="block space-y-1 text-xs font-semibold uppercase tracking-wide text-[var(--admin-muted)]">
              Notas
              <textarea className={`${fieldClass} min-h-[64px]`} value={notes} onChange={(e) => setNotes(e.target.value)} />
            </label>

            <div className="flex justify-end gap-2">
              <button type="button" onClick={() => setOpen(false)} className="rounded-lg border border-[var(--admin-line)] px-3 py-2 text-sm">
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving || lines.length === 0}
                className="inline-flex items-center gap-2 rounded-lg bg-[var(--admin-accent)] px-3 py-2 text-sm font-semibold text-black disabled:opacity-60"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Crear borrador
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
