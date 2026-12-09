"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  ExternalLink,
  MapPinned,
  XCircle,
} from "lucide-react";
import type { SupabaseClient } from "@supabase/supabase-js";
import VisitEvidencePanel from "@/components/logistica/VisitEvidencePanel";
import { VISIT_OUTCOME_LABELS } from "@/lib/logistics/field-read";
import {
  listVisitEvidences,
  VISIT_VALIDATION_LABELS,
  type VisitAuditDetail as VisitAuditDetailData,
  type VisitEvidence,
  type VisitValidationStatus,
} from "@/lib/logistics/visit-ops";
import { presenceBadgeClass } from "@/lib/logistics/visit-presence";

function formatWhen(iso: string | null | undefined) {
  if (!iso) return "—";
  try {
    return new Intl.DateTimeFormat("es-PE", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

function formatDistance(meters: number | null) {
  if (meters == null || !Number.isFinite(meters)) return "Sin cálculo";
  if (meters < 1000) return `${meters} m del local`;
  return `${(meters / 1000).toFixed(meters < 10000 ? 1 : 0)} km del local`;
}

export default function VisitAuditDetail({
  detail,
  supabase,
  userId,
  canValidate,
  saving,
  onValidate,
}: {
  detail: VisitAuditDetailData;
  supabase: SupabaseClient;
  userId: string | null;
  canValidate: boolean;
  saving: boolean;
  onValidate: (status: Exclude<VisitValidationStatus, "pendiente">) => void;
}) {
  const {
    visit,
    seller,
    local,
    distanceMeters,
    checkinMapsUrl,
    checkoutMapsUrl,
    presenceStatus,
    presenceLabel,
    presenceRadiusMeters,
    presenceNote,
  } = detail;
  const status = (visit.validation_status || "pendiente") as VisitValidationStatus;
  const evidenceCount = Number(visit.evidence_count) || 0;
  const [selfie, setSelfie] = useState<VisitEvidence | null>(null);

  useEffect(() => {
    let cancelled = false;
    void listVisitEvidences(supabase, visit.id)
      .then((rows) => {
        if (cancelled) return;
        setSelfie(rows.find((r) => r.kind === "selfie") || null);
      })
      .catch(() => {
        if (!cancelled) setSelfie(null);
      });
    return () => {
      cancelled = true;
    };
  }, [supabase, visit.id, visit.evidence_count]);

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <header className="space-y-3">
        <Link
          href="/logistica/visitas"
          className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--logistica-muted)] hover:text-[var(--logistica-ink)]"
        >
          <ArrowLeft className="size-4" />
          Volver a visitas
        </Link>
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--logistica-accent)]">
            Auditoría de visita
          </p>
          <h1 className="font-heading text-2xl font-bold tracking-tight sm:text-3xl">
            {local.name}
          </h1>
          <p className="mt-1 text-sm text-[var(--logistica-muted)]">
            {formatWhen(visit.visited_at)}
            {local.zone || local.city
              ? ` · ${[local.zone, local.city].filter(Boolean).join(" · ")}`
              : ""}
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="rounded-full bg-[var(--logistica-accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--logistica-accent)]">
            {VISIT_OUTCOME_LABELS[visit.outcome] || visit.outcome}
          </span>
          <span
            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
              status === "aprobada"
                ? "bg-emerald-100 text-emerald-800"
                : status === "rechazada"
                  ? "bg-red-100 text-red-800"
                  : "bg-[var(--logistica-canvas)] text-[var(--logistica-muted)]"
            }`}
          >
            {VISIT_VALIDATION_LABELS[status]}
          </span>
          <span
            className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${presenceBadgeClass(presenceStatus)}`}
            title={`Umbral ${presenceRadiusMeters} m`}
          >
            {presenceLabel}
            {distanceMeters != null ? ` · ${distanceMeters} m` : ""}
          </span>
          {evidenceCount > 0 && evidenceCount < 3 ? (
            <span className="rounded-full bg-amber-100 px-2.5 py-1 text-[11px] font-semibold text-amber-900">
              Menos de 3 fotos
            </span>
          ) : null}
          {evidenceCount === 0 ? (
            <span className="rounded-full bg-[var(--logistica-canvas)] px-2.5 py-1 text-[11px] font-semibold text-[var(--logistica-muted)]">
              Evidencia sin fotos
            </span>
          ) : null}
        </div>
      </header>

      <section className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-[var(--logistica-muted)]">
          Vendedor
        </p>
        <div className="mt-3 flex items-center gap-3">
          {seller?.photoUrl ? (
            // eslint-disable-next-line @next/next/no-img-element
            <img
              src={seller.photoUrl}
              alt=""
              className="size-14 rounded-full object-cover"
            />
          ) : (
            <div className="flex size-14 items-center justify-center rounded-full bg-[var(--logistica-canvas)] text-sm font-semibold text-[var(--logistica-muted)]">
              {(seller?.name || "?").slice(0, 1).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <p className="font-semibold text-[var(--logistica-ink)]">
              {seller?.name || "Vendedor no disponible"}
            </p>
            <p className="text-sm text-[var(--logistica-muted)]">
              {seller?.roleLabel || "Sin rol"}
              {seller?.email ? ` · ${seller.email}` : ""}
            </p>
            <p className="mt-1 text-xs text-[var(--logistica-faint)]">
              Foto de carnet/staff (identidad). Selfie de check-in abajo.
            </p>
          </div>
        </div>
      </section>

      <section className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-[var(--logistica-muted)]">
          Selfie de check-in
        </p>
        {selfie?.signed_url ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={selfie.signed_url}
            alt="Selfie de check-in"
            className="mt-3 max-h-72 w-full rounded-md object-contain bg-[var(--logistica-canvas)]"
          />
        ) : (
          <p className="mt-2 text-sm text-[var(--logistica-faint)]">
            Sin selfie de check-in en esta visita.
          </p>
        )}
      </section>

      <section className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4 space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-[var(--logistica-muted)]">
          Ubicación y GPS
        </p>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <p className="text-xs text-[var(--logistica-muted)]">Local</p>
            <p className="text-sm font-medium text-[var(--logistica-ink)]">
              {[local.address, local.city].filter(Boolean).join(" · ") || "Sin dirección"}
            </p>
            {local.mapsUrl ? (
              <a
                href={local.mapsUrl}
                target="_blank"
                rel="noreferrer"
                className="mt-1 inline-flex items-center gap-1 text-xs font-semibold text-[var(--logistica-accent)] hover:underline"
              >
                Ver local en mapa
                <ExternalLink className="size-3" />
              </a>
            ) : (
              <p className="mt-1 text-xs text-[var(--logistica-faint)]">Local sin GPS</p>
            )}
          </div>
          <div>
            <p className="text-xs text-[var(--logistica-muted)]">Check-in</p>
            {checkinMapsUrl ? (
              <>
                <a
                  href={checkinMapsUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1 text-sm font-semibold text-[var(--logistica-accent)] hover:underline"
                >
                  <MapPinned className="size-3.5" />
                  Abrir check-in
                  <ExternalLink className="size-3" />
                </a>
                <p className="mt-1 text-sm text-[var(--logistica-ink)]">
                  {formatDistance(distanceMeters)}
                </p>
              </>
            ) : (
              <p className="text-sm text-[var(--logistica-faint)]">Sin check-in GPS</p>
            )}
          </div>
        </div>
        <div>
          <p className="text-xs text-[var(--logistica-muted)]">Checkout</p>
          {visit.checkout_at ? (
            <p className="text-sm text-[var(--logistica-ink)]">
              {formatWhen(visit.checkout_at)}
              {checkoutMapsUrl ? (
                <>
                  {" · "}
                  <a
                    href={checkoutMapsUrl}
                    target="_blank"
                    rel="noreferrer"
                    className="font-semibold text-[var(--logistica-accent)] hover:underline"
                  >
                    ver punto
                  </a>
                </>
              ) : null}
            </p>
          ) : (
            <p className="text-sm text-[var(--logistica-faint)]">Sin checkout</p>
          )}
        </div>
        <p className="rounded-md bg-[var(--logistica-canvas)] px-3 py-2 text-xs text-[var(--logistica-muted)]">
          {presenceNote}
        </p>
      </section>

      <section className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4 space-y-3">
        <p className="text-xs font-semibold uppercase tracking-wide text-[var(--logistica-muted)]">
          Resultado comercial
        </p>
        <p className="text-sm font-semibold text-[var(--logistica-ink)]">
          {VISIT_OUTCOME_LABELS[visit.outcome] || visit.outcome}
        </p>
        {visit.notes ? (
          <p className="text-sm text-[var(--logistica-muted)] whitespace-pre-wrap">{visit.notes}</p>
        ) : (
          <p className="text-sm text-[var(--logistica-faint)]">Sin notas</p>
        )}
      </section>

      <section className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4 space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-[var(--logistica-muted)]">
              Validación
            </p>
            <p className="mt-1 text-sm font-semibold text-[var(--logistica-ink)]">
              {VISIT_VALIDATION_LABELS[status]}
            </p>
            {visit.validated_at ? (
              <p className="text-xs text-[var(--logistica-muted)]">
                {formatWhen(visit.validated_at)}
                {visit.validation_notes ? ` · ${visit.validation_notes}` : ""}
              </p>
            ) : null}
          </div>
          {canValidate && status === "pendiente" ? (
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => onValidate("aprobada")}
                className="inline-flex items-center gap-1 rounded-md border border-emerald-300 px-3 py-2 text-sm font-semibold text-emerald-800"
              >
                <CheckCircle2 className="size-4" />
                Aprobar
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => onValidate("rechazada")}
                className="inline-flex items-center gap-1 rounded-md border border-red-300 px-3 py-2 text-sm font-semibold text-red-800"
              >
                <XCircle className="size-4" />
                Rechazar
              </button>
            </div>
          ) : null}
        </div>
      </section>

      <section className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4">
        <p className="text-xs font-semibold uppercase tracking-wide text-[var(--logistica-muted)]">
          Evidencias fotográficas
        </p>
        {userId ? (
          <VisitEvidencePanel
            supabase={supabase}
            visitId={visit.id}
            userId={userId}
            canUpload={false}
            evidenceCount={visit.evidence_count}
            minPhotos={3}
          />
        ) : (
          <p className="mt-2 text-sm text-[var(--logistica-faint)]">Evidencia sin fotos</p>
        )}
      </section>
    </div>
  );
}
