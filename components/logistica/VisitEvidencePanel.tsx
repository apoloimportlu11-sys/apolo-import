"use client";

import { useCallback, useEffect, useState } from "react";
import {
  ChevronLeft,
  ChevronRight,
  ImagePlus,
  Loader2,
  Trash2,
  X,
} from "lucide-react";
import { toast } from "sonner";
import type { SupabaseClient } from "@supabase/supabase-js";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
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
  minPhotos = 3,
  /** Por defecto oculta selfies (van en bloque aparte de auditoría). */
  includeSelfie = false,
  onChanged,
}: {
  supabase: SupabaseClient;
  visitId: string;
  userId: string;
  canUpload: boolean;
  evidenceCount?: number | null;
  /** Umbral de cumplimiento fotográfico (badge si hay fotos pero &lt; min). */
  minPhotos?: number;
  includeSelfie?: boolean;
  onChanged?: () => void;
}) {
  const [items, setItems] = useState<VisitEvidence[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [lightboxIndex, setLightboxIndex] = useState<number | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const rows = await listVisitEvidences(supabase, visitId);
      setItems(
        includeSelfie ? rows : rows.filter((row) => row.kind !== "selfie")
      );
    } catch (e: unknown) {
      const err = e as { message?: string };
      if (!/visit_evidences|schema cache|PGRST205/i.test(err.message || "")) {
        toast.error(err.message || "No se pudieron cargar evidencias");
      }
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [supabase, visitId, includeSelfie]);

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

  const count = items.length || (typeof evidenceCount === "number" ? evidenceCount : 0);
  const belowMin = count > 0 && count < minPhotos;
  const active =
    lightboxIndex != null && items[lightboxIndex] ? items[lightboxIndex] : null;

  return (
    <div className="mt-3 space-y-2 border-t border-[var(--logistica-line)] pt-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex flex-wrap items-center gap-2">
          <p className="text-xs font-semibold uppercase tracking-wide text-[var(--logistica-muted)]">
            Evidencias
            {count ? ` · ${count}` : ""}
          </p>
          {belowMin ? (
            <span className="rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-semibold text-amber-900">
              Menos de {minPhotos} fotos
            </span>
          ) : null}
        </div>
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
        <p className="rounded-md bg-[var(--logistica-canvas)] px-3 py-2 text-xs font-medium text-[var(--logistica-muted)]">
          Evidencia sin fotos
        </p>
      ) : (
        <ul className="flex flex-wrap gap-2">
          {items.map((item, index) => (
            <li key={item.id} className="relative">
              {item.signed_url ? (
                <button
                  type="button"
                  className="block overflow-hidden rounded-md focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--logistica-accent)]"
                  onClick={() => setLightboxIndex(index)}
                  aria-label={`Ver foto ${index + 1} de ${items.length}`}
                >
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img
                    src={item.signed_url}
                    alt={`Evidencia ${index + 1}`}
                    className="h-20 w-20 object-cover transition hover:opacity-90"
                  />
                </button>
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

      <Dialog
        open={lightboxIndex != null && Boolean(active?.signed_url)}
        onOpenChange={(open) => {
          if (!open) setLightboxIndex(null);
        }}
      >
        <DialogContent className="max-w-3xl border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-0 sm:rounded-lg">
          <DialogHeader className="sr-only">
            <DialogTitle>Galería de evidencias</DialogTitle>
            <DialogDescription>
              Foto {(lightboxIndex ?? 0) + 1} de {items.length}
            </DialogDescription>
          </DialogHeader>
          <div className="relative flex min-h-[280px] items-center justify-center bg-black/90 p-4">
            {active?.signed_url ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img
                src={active.signed_url}
                alt={`Evidencia ${(lightboxIndex ?? 0) + 1}`}
                className="max-h-[70vh] w-auto max-w-full object-contain"
              />
            ) : null}
            {items.length > 1 ? (
              <>
                <button
                  type="button"
                  className="absolute left-2 top-1/2 -translate-y-1/2 rounded-full bg-black/50 p-2 text-white hover:bg-black/70"
                  aria-label="Foto anterior"
                  onClick={() =>
                    setLightboxIndex((i) =>
                      i == null ? 0 : (i - 1 + items.length) % items.length
                    )
                  }
                >
                  <ChevronLeft className="size-5" />
                </button>
                <button
                  type="button"
                  className="absolute right-2 top-1/2 -translate-y-1/2 rounded-full bg-black/50 p-2 text-white hover:bg-black/70"
                  aria-label="Foto siguiente"
                  onClick={() =>
                    setLightboxIndex((i) =>
                      i == null ? 0 : (i + 1) % items.length
                    )
                  }
                >
                  <ChevronRight className="size-5" />
                </button>
              </>
            ) : null}
            <button
              type="button"
              className="absolute right-3 top-3 rounded-full bg-black/50 p-2 text-white hover:bg-black/70"
              aria-label="Cerrar"
              onClick={() => setLightboxIndex(null)}
            >
              <X className="size-4" />
            </button>
            <p className="absolute bottom-3 left-1/2 -translate-x-1/2 rounded-full bg-black/60 px-3 py-1 text-xs text-white">
              {(lightboxIndex ?? 0) + 1} / {items.length}
            </p>
          </div>
        </DialogContent>
      </Dialog>
    </div>
  );
}
