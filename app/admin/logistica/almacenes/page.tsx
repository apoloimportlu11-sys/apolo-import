"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Building2,
  Loader2,
  Plus,
  RefreshCw,
  Star,
} from "lucide-react";
import { toast } from "sonner";
import { createBrowserSupabase } from "@/lib/supabase-client";
import { useAdminRole } from "@/hooks/use-admin-role";
import {
  fetchWarehousesWithStats,
  isLogisticsSchemaMissing,
  setWarehouseActive,
  upsertWarehouse,
  type WarehouseWithStats,
} from "@/lib/logistics/warehouses";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const emptyForm = {
  code: "",
  name: "",
  address: "",
  city: "",
  notes: "",
  is_active: true,
  is_default: false,
  sort_order: 0,
};

const fieldClass =
  "w-full rounded-lg border border-[var(--admin-line)] bg-[var(--admin-input)] px-3 py-2 text-sm text-[var(--admin-ink)] placeholder:text-[var(--admin-faint)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--admin-accent)]";

export default function AlmacenesPage() {
  const supabase = useMemo(() => createBrowserSupabase(), []);
  const { role } = useAdminRole();
  const canManage = role === "admin" || role === "supervisor" || role === "almacen";

  const [rows, setRows] = useState<WarehouseWithStats[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [open, setOpen] = useState(false);
  const [editing, setEditing] = useState<WarehouseWithStats | null>(null);
  const [form, setForm] = useState(emptyForm);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchWarehousesWithStats(supabase);
      setRows(data);
      setSchemaMissing(false);
    } catch (e: unknown) {
      const err = e as { message?: string };
      if (isLogisticsSchemaMissing(err)) {
        setSchemaMissing(true);
        setRows([]);
      } else {
        toast.error(err.message || "No se pudieron cargar los almacenes");
      }
    } finally {
      setLoading(false);
    }
  }, [supabase]);

  useEffect(() => {
    void load();
  }, [load]);

  function openCreate() {
    setEditing(null);
    setForm({
      ...emptyForm,
      code: rows.length === 0 ? "WH-01" : `WH-${String(rows.length + 1).padStart(2, "0")}`,
      sort_order: rows.length + 1,
      is_default: rows.length === 0,
    });
    setOpen(true);
  }

  function openEdit(row: WarehouseWithStats) {
    setEditing(row);
    setForm({
      code: row.code,
      name: row.name,
      address: row.address || "",
      city: row.city || "",
      notes: row.notes || "",
      is_active: row.is_active !== false,
      is_default: Boolean(row.is_default),
      sort_order: row.sort_order || 0,
    });
    setOpen(true);
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!canManage) return;
    setSaving(true);
    try {
      await upsertWarehouse(supabase, {
        id: editing?.id,
        ...form,
      });
      toast.success(editing ? "Almacén actualizado" : "Almacén creado");
      setOpen(false);
      await load();
    } catch (e: unknown) {
      const err = e as { message?: string };
      toast.error(err.message || "No se pudo guardar");
    } finally {
      setSaving(false);
    }
  }

  async function toggleActive(row: WarehouseWithStats) {
    if (!canManage) return;
    try {
      await setWarehouseActive(supabase, row.id, !row.is_active);
      toast.success(row.is_active ? "Almacén pausado" : "Almacén activado");
      await load();
    } catch (e: unknown) {
      const err = e as { message?: string };
      toast.error(err.message || "No se pudo cambiar el estado");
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
            <Building2 className="h-5 w-5 text-[var(--admin-accent)]" />
            <h1 className="text-2xl font-semibold text-[var(--admin-ink)]">Almacenes</h1>
          </div>
          <p className="max-w-xl text-sm text-[var(--admin-muted)]">
            Configura las bodegas físicas. El stock por almacén convive con el inventario global hasta la unificación.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-2 rounded-lg border border-[var(--admin-line)] px-3 py-2 text-sm text-[var(--admin-ink)] hover:bg-[var(--admin-panel)]"
          >
            <RefreshCw className="h-4 w-4" />
            Actualizar
          </button>
          {canManage && !schemaMissing && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--admin-accent)] px-3 py-2 text-sm font-semibold text-black hover:opacity-90"
            >
              <Plus className="h-4 w-4" />
              Nuevo almacén
            </button>
          )}
        </div>
      </div>

      {schemaMissing && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 text-sm text-amber-100">
          <p className="font-semibold text-amber-50">Falta ejecutar la migración SQL</p>
          <p className="mt-2 text-amber-100/90">
            En el SQL Editor de Supabase ejecuta{" "}
            <code className="rounded bg-black/30 px-1.5 py-0.5">supabase_logistics_foundation.sql</code>{" "}
            (también en <code className="rounded bg-black/30 px-1.5 py-0.5">logistica/sql/001_logistics_foundation.sql</code>).
            Creará WH-01 y WH-02 e inicializará stock por almacén sin tocar el stock legacy.
          </p>
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-[var(--admin-muted)]">
          <Loader2 className="h-4 w-4 animate-spin" />
          Cargando almacenes…
        </div>
      ) : rows.length === 0 && !schemaMissing ? (
        <div className="rounded-2xl border border-dashed border-[var(--admin-line)] p-8 text-center text-sm text-[var(--admin-muted)]">
          No hay almacenes registrados.
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2">
          {rows.map((row) => (
            <article
              key={row.id}
              className="rounded-2xl border border-[var(--admin-line)] bg-[var(--admin-panel)] p-5"
            >
              <div className="flex items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <h2 className="text-lg font-semibold text-[var(--admin-ink)]">{row.name}</h2>
                    {row.is_default && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-[var(--admin-accent)]/15 px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--admin-accent)]">
                        <Star className="h-3 w-3" />
                        Default
                      </span>
                    )}
                  </div>
                  <p className="mt-1 font-mono text-xs text-[var(--admin-muted)]">{row.code}</p>
                </div>
                <span
                  className={`rounded-full px-2.5 py-1 text-[10px] font-semibold uppercase ${
                    row.is_active
                      ? "bg-emerald-500/15 text-emerald-400"
                      : "bg-zinc-500/15 text-zinc-400"
                  }`}
                >
                  {row.is_active ? "Activo" : "Pausado"}
                </span>
              </div>

              <dl className="mt-4 grid grid-cols-2 gap-3 text-sm">
                <div>
                  <dt className="text-[var(--admin-faint)]">SKUs (nivel producto)</dt>
                  <dd className="font-semibold text-[var(--admin-ink)]">{row.sku_count}</dd>
                </div>
                <div>
                  <dt className="text-[var(--admin-faint)]">Unidades</dt>
                  <dd className="font-semibold text-[var(--admin-ink)]">{row.units_on_hand}</dd>
                </div>
                <div className="col-span-2">
                  <dt className="text-[var(--admin-faint)]">Ubicación</dt>
                  <dd className="text-[var(--admin-ink)]">
                    {[row.address, row.city].filter(Boolean).join(" · ") || "Sin dirección"}
                  </dd>
                </div>
              </dl>

              {canManage && (
                <div className="mt-5 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => openEdit(row)}
                    className="rounded-lg border border-[var(--admin-line)] px-3 py-1.5 text-xs font-medium text-[var(--admin-ink)] hover:bg-black/10"
                  >
                    Editar
                  </button>
                  <button
                    type="button"
                    onClick={() => void toggleActive(row)}
                    className="rounded-lg border border-[var(--admin-line)] px-3 py-1.5 text-xs font-medium text-[var(--admin-ink)] hover:bg-black/10"
                  >
                    {row.is_active ? "Pausar" : "Activar"}
                  </button>
                </div>
              )}
            </article>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg border-[var(--admin-line)] bg-[var(--admin-panel)] text-[var(--admin-ink)]">
          <DialogHeader>
            <DialogTitle>{editing ? "Editar almacén" : "Nuevo almacén"}</DialogTitle>
            <DialogDescription className="text-[var(--admin-muted)]">
              Solo admin, supervisor o almacén pueden gestionar bodegas.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={onSubmit} className="space-y-3">
            <div className="grid gap-3 sm:grid-cols-2">
              <label className="space-y-1 text-xs font-semibold uppercase tracking-wide text-[var(--admin-muted)]">
                Código
                <input
                  className={fieldClass}
                  value={form.code}
                  onChange={(e) => setForm((f) => ({ ...f, code: e.target.value }))}
                  required
                />
              </label>
              <label className="space-y-1 text-xs font-semibold uppercase tracking-wide text-[var(--admin-muted)]">
                Orden
                <input
                  type="number"
                  className={fieldClass}
                  value={form.sort_order}
                  onChange={(e) => setForm((f) => ({ ...f, sort_order: Number(e.target.value) || 0 }))}
                />
              </label>
            </div>
            <label className="block space-y-1 text-xs font-semibold uppercase tracking-wide text-[var(--admin-muted)]">
              Nombre
              <input
                className={fieldClass}
                value={form.name}
                onChange={(e) => setForm((f) => ({ ...f, name: e.target.value }))}
                required
              />
            </label>
            <label className="block space-y-1 text-xs font-semibold uppercase tracking-wide text-[var(--admin-muted)]">
              Dirección
              <input
                className={fieldClass}
                value={form.address}
                onChange={(e) => setForm((f) => ({ ...f, address: e.target.value }))}
              />
            </label>
            <label className="block space-y-1 text-xs font-semibold uppercase tracking-wide text-[var(--admin-muted)]">
              Ciudad
              <input
                className={fieldClass}
                value={form.city}
                onChange={(e) => setForm((f) => ({ ...f, city: e.target.value }))}
              />
            </label>
            <label className="block space-y-1 text-xs font-semibold uppercase tracking-wide text-[var(--admin-muted)]">
              Notas
              <textarea
                className={`${fieldClass} min-h-[80px]`}
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              />
            </label>
            <div className="flex flex-wrap gap-4 pt-1 text-sm">
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={form.is_active}
                  onChange={(e) => setForm((f) => ({ ...f, is_active: e.target.checked }))}
                />
                Activo
              </label>
              <label className="inline-flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={form.is_default}
                  onChange={(e) => setForm((f) => ({ ...f, is_default: e.target.checked }))}
                />
                Almacén por defecto
              </label>
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setOpen(false)}
                className="rounded-lg border border-[var(--admin-line)] px-3 py-2 text-sm"
              >
                Cancelar
              </button>
              <button
                type="submit"
                disabled={saving}
                className="inline-flex items-center gap-2 rounded-lg bg-[var(--admin-accent)] px-3 py-2 text-sm font-semibold text-black disabled:opacity-60"
              >
                {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                Guardar
              </button>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
