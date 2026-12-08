"use client";

import Link from "next/link";
import {
  ClipboardCheck,
  Crosshair,
  ExternalLink,
  MapPin,
  Store,
  Trash2,
} from "lucide-react";
import type { FieldMapPoint, SalesVisit } from "@/lib/logistics/field-read";
import { VISIT_OUTCOME_LABELS } from "@/lib/logistics/field-read";
import { geoPrecisionLabel } from "@/lib/logistics/map-geo";
import EstablishmentSignalBadge from "@/components/logistica/EstablishmentSignalBadge";

function formatWhen(iso: string) {
  try {
    return new Intl.DateTimeFormat("es-PE", {
      dateStyle: "medium",
      timeStyle: "short",
    }).format(new Date(iso));
  } catch {
    return iso;
  }
}

export default function FieldMapPointSheet({
  point,
  lastVisit,
  deleting = false,
  onDelete,
  onAssign,
  compact = false,
}: {
  point: FieldMapPoint;
  lastVisit?: SalesVisit | null;
  deleting?: boolean;
  onDelete?: (point: FieldMapPoint) => void;
  onAssign?: (point: FieldMapPoint) => void;
  compact?: boolean;
}) {
  return (
    <div className={compact ? "space-y-2" : "space-y-3"}>
      {(point.photoUrl || point.referencePhotoUrl) && !compact ? (
        <div className="grid grid-cols-2 gap-2">
          {point.photoUrl ? (
            <figure className="overflow-hidden rounded-md border border-[var(--logistica-line)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={point.photoUrl}
                alt={`Fachada ${point.customerName}`}
                className="aspect-[4/3] w-full object-cover"
              />
              <figcaption className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--logistica-muted)]">
                Fachada
              </figcaption>
            </figure>
          ) : null}
          {point.referencePhotoUrl ? (
            <figure className="overflow-hidden rounded-md border border-[var(--logistica-line)]">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={point.referencePhotoUrl}
                alt={`Referencia ${point.customerName}`}
                className="aspect-[4/3] w-full object-cover"
              />
              <figcaption className="px-2 py-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--logistica-muted)]">
                Referencia
              </figcaption>
            </figure>
          ) : null}
        </div>
      ) : null}

      <div>
        <div className="flex flex-wrap items-center gap-2">
          <p className="font-heading text-base font-semibold">
            {point.customerName}
          </p>
          <EstablishmentSignalBadge signal={point.signal} />
        </div>
        <p className="text-sm text-[var(--logistica-muted)]">
          {[point.address, point.zone, point.city]
            .filter(Boolean)
            .join(" · ") || "Sin dirección registrada"}
        </p>
        <div className="mt-2 flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded bg-[var(--logistica-subtle)] px-2 py-0.5 text-[11px] font-semibold text-[var(--logistica-muted)]">
            <MapPin className="size-3" />
            {geoPrecisionLabel(point.geoPrecision)}
          </span>
          {point.zone ? (
            <span className="rounded bg-[var(--logistica-red-soft)] px-2 py-0.5 text-[11px] font-semibold text-[var(--logistica-red)]">
              {point.zone}
            </span>
          ) : null}
        </div>
        <p className="mt-1.5 font-mono text-xs text-[var(--logistica-faint)]">
          {point.lat.toFixed(6)}, {point.lng.toFixed(6)}
        </p>
      </div>

      {lastVisit ? (
        <div className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-subtle)] px-3 py-2 text-xs">
          <p className="font-semibold text-[var(--logistica-ink)]">
            Última visita ·{" "}
            {VISIT_OUTCOME_LABELS[lastVisit.outcome] || lastVisit.outcome}
          </p>
          <p className="mt-0.5 text-[var(--logistica-muted)]">
            {formatWhen(lastVisit.visited_at)}
            {lastVisit.seller?.name ? ` · ${lastVisit.seller.name}` : ""}
          </p>
        </div>
      ) : (
        <p className="text-xs text-[var(--logistica-faint)]">
          Sin visitas recientes en la muestra cargada.
        </p>
      )}

      <div className="flex flex-wrap items-center gap-2">
        <a
          href={point.mapsUrl}
          target="_blank"
          rel="noreferrer"
          className="inline-flex items-center gap-1.5 rounded-md border border-[var(--logistica-line)] px-2.5 py-1.5 text-xs font-semibold"
        >
          Google Maps
          <ExternalLink className="size-3.5" />
        </a>
        <Link
          href={`/logistica/establecimientos?q=${encodeURIComponent(point.customerName)}`}
          className="inline-flex items-center gap-1.5 rounded-md border border-[var(--logistica-line)] px-2.5 py-1.5 text-xs font-semibold"
        >
          <Store className="size-3.5" />
          Ficha
        </Link>
        <Link
          href={`/logistica/visitas?customer=${encodeURIComponent(point.customerId)}`}
          className="inline-flex items-center gap-1.5 rounded-md bg-[var(--logistica-cta)] px-2.5 py-1.5 text-xs font-semibold text-[var(--logistica-on-cta)]"
        >
          <ClipboardCheck className="size-3.5" />
          Registrar visita
        </Link>
        {onAssign ? (
          <button
            type="button"
            onClick={() => onAssign(point)}
            className="inline-flex items-center gap-1.5 rounded-md border border-[var(--logistica-line)] px-2.5 py-1.5 text-xs font-semibold"
          >
            <Crosshair className="size-3.5 text-[var(--logistica-red)]" />
            Actualizar GPS
          </button>
        ) : null}
        {onDelete ? (
          <button
            type="button"
            disabled={deleting}
            onClick={() => onDelete(point)}
            className="inline-flex items-center gap-1.5 rounded-md px-2.5 py-1.5 text-xs font-semibold text-[var(--logistica-error)] disabled:opacity-50"
          >
            <Trash2 className="size-3.5" />
            {deleting ? "Eliminando…" : "Eliminar GPS"}
          </button>
        ) : null}
      </div>
    </div>
  );
}
