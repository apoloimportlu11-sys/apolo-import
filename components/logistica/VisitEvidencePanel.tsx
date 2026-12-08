"use client";

import { useCallback, useEffect, useState } from "react";
import { ImagePlus, Loader2, Trash2 } from "lucide-react";
import { toast } from "sonner";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  deleteVisitEvidence,
  listVisitEvidences,
  uploadVisitEvidence,
  type VisitEvidence,
} from "@/lib/logistics/visit-ops";

export default function VisitEvidencePanel({
  supabase,
  visitId,
  userId,
  canUpload,
  evidenceCount,
  onChanged,
}: {
  supabase: SupabaseClient;
  visitId: string;
  userId: string;
  canUpload: boolean;
  evidenceCount?: number | null;
  onChanged?: () => void;
}) {
  const [items, setItems] = useState<VisitEvidence[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      setItems(await listVisitEvidences(supabase, visitId));
    } catch (e: unknown) {
      const err = e as { message?: string };
      if (!/visit_evidences|schema cache|PGRST205/i.test(err.message || "")) {
        toast.error(err.message || "No se pudieron cargar evidencias");
      }
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [supabase, visitId]);

  useEffect(() => {
    void load();
  }, [load]);

  async function onFile(file: File | null) {
    if (!file || !canUpload) return;
    setBusy(true);
    try {
      await uploadVisitEvidence(supabase, { visitId, userId, file });
      toast.success("Evidencia subida");
      await load();
      onChanged?.();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "No se pudo subir");
    } finally {
      setBusy(false);
    }
  }

  async function onDelete(item: VisitEvidence) {
    if (!canUpload) return;
    setBusy(true);
    try {
      await deleteVisitEvidence(supabase, item);
      toast.success("Evidencia eliminada");
      await load();
      onChanged?.();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "No se pudo eliminar");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mt-3 space-y-2 border-t border-[var(--logistica-line)] pt-3">
      <div className="flex items-center justify-between gap-2">
        <p className="text-xs font-semibold uppercase tracking-wide text-[var(--logistica-muted)]">
          Evidencias
          {typeof evidenceCount === "number" ? ` · ${evidenceCount}` : ""}
        </p>
        {canUpload ? (
          <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-md border border-[var(--logistica-line)] px-2 py-1 text-xs font-semibold">
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <ImagePlus className="size-3.5" />}
            Subir foto
            <input
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              disabled={busy}
              onChange={(e) => {
                const file = e.target.files?.[0] || null;
                e.target.value = "";
                void onFile(file);
              }}
            />
          </label>
        ) : null}
      </div>
      {loading ? (
        <p className="text-xs text-[var(--logistica-muted)]">Cargando…</p>
      ) : !items.length ? (
        <p className="text-xs text-[var(--logistica-faint)]">Sin fotos todavía.</p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {items.map((item) => (
            <li key={item.id} className="relative">
              {item.signed_url ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={item.signed_url}
                  alt="Evidencia de visita"
                  className="h-20 w-20 rounded-md object-cover"
                />
              ) : (
                <div className="flex h-20 w-20 items-center justify-center rounded-md bg-[var(--logistica-canvas)] text-[10px] text-[var(--logistica-muted)]">
                  Sin URL
                </div>
              )}
              {canUpload ? (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void onDelete(item)}
                  className="absolute right-1 top-1 rounded bg-black/60 p-1 text-white"
                  aria-label="Eliminar evidencia"
                >
                  <Trash2 className="size-3" />
                </button>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
