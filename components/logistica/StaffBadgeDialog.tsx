"use client";

import { useEffect, useState } from "react";
import { Download, X } from "lucide-react";
import { toast } from "sonner";
import {
  renderStaffFace,
  renderStaffSeal,
  shareOrSavePng,
  type StaffBadgePerson,
} from "@/lib/logistics/staff-badge";

export function StaffBadgeDialog({
  person,
  onClose,
}: {
  person: StaffBadgePerson;
  onClose: () => void;
}) {
  const [faceUrl, setFaceUrl] = useState<string | null>(null);
  const [sealUrl, setSealUrl] = useState<string | null>(null);
  const [faceBlob, setFaceBlob] = useState<Blob | null>(null);
  const [sealBlob, setSealBlob] = useState<Blob | null>(null);
  const [error, setError] = useState<string | null>(null);

  const { name, jobTitle, employeeCode, hireDate, photoUrl } = person;

  useEffect(() => {
    const current = { name, jobTitle, employeeCode, hireDate, photoUrl };
    let cancelled = false;
    let faceObject = "";
    let sealObject = "";
    void (async () => {
      try {
        const [face, seal] = await Promise.all([renderStaffFace(current), renderStaffSeal(current)]);
        if (cancelled) return;
        faceObject = URL.createObjectURL(face);
        sealObject = URL.createObjectURL(seal);
        setFaceBlob(face);
        setSealBlob(seal);
        setFaceUrl(faceObject);
        setSealUrl(sealObject);
      } catch (caught) {
        if (!cancelled) setError(caught instanceof Error ? caught.message : "No se pudo armar el carnet.");
      }
    })();
    return () => {
      cancelled = true;
      if (faceObject) URL.revokeObjectURL(faceObject);
      if (sealObject) URL.revokeObjectURL(sealObject);
    };
  }, [name, jobTitle, employeeCode, hireDate, photoUrl]);

  async function save(blob: Blob | null, filename: string) {
    if (!blob) return;
    try {
      const result = await shareOrSavePng(blob, filename);
      toast.success(result === "shared" ? "Carnet listo para compartir." : "Imagen guardada.");
    } catch (caught) {
      if (caught instanceof Error && caught.name === "AbortError") return;
      toast.error("No se pudo guardar la imagen.");
    }
  }

  const slug = person.employeeCode || "carnet";

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-4 sm:items-center" role="dialog" aria-modal="true">
      <div className="max-h-[92vh] w-full max-w-3xl overflow-y-auto rounded-md bg-[var(--logistica-surface)] p-4 text-[var(--logistica-ink)] shadow-lg">
        <div className="flex items-start justify-between gap-3">
          <div>
            <p className="text-sm font-semibold">{person.name}</p>
            <p className="mt-1 text-xs text-[var(--logistica-muted)]">Carnet de las tres marcas. El DNI no sale en la imagen.</p>
          </div>
          <button type="button" onClick={onClose} className="inline-flex size-9 items-center justify-center rounded-md border border-[var(--logistica-line)]" aria-label="Cerrar">
            <X className="size-4" />
          </button>
        </div>
        {error ? <p className="mt-4 text-sm text-[var(--logistica-error)]">{error}</p> : null}
        {!faceUrl && !error ? <p className="mt-4 text-sm text-[var(--logistica-muted)]">Armando el carnet…</p> : null}
        <div className="mt-4 grid gap-4 sm:grid-cols-2">
          {faceUrl ? (
            <figure>
              {/* blob: del canvas; next/image no sirve para object URLs */}
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={faceUrl} alt={`Cara del carnet de ${person.name}`} className="w-full rounded-md border border-[var(--logistica-line)]" />
              <button
                type="button"
                onClick={() => void save(faceBlob, `${slug}-cara.png`)}
                className="mt-2 inline-flex h-9 items-center gap-2 rounded-md border border-[var(--logistica-line)] px-3 text-sm"
              >
                <Download className="size-4" />
                Guardar cara
              </button>
            </figure>
          ) : null}
          {sealUrl ? (
            <figure>
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={sealUrl} alt={`Sello de ${person.name}`} className="w-full rounded-md border border-[var(--logistica-line)]" />
              <button
                type="button"
                onClick={() => void save(sealBlob, `${slug}-sello.png`)}
                className="mt-2 inline-flex h-9 items-center gap-2 rounded-md border border-[var(--logistica-line)] px-3 text-sm"
              >
                <Download className="size-4" />
                Guardar sello
              </button>
            </figure>
          ) : null}
        </div>
      </div>
    </div>
  );
}
