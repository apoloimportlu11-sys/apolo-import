"use client";

import { useMemo, useState } from "react";
import { ExternalLink } from "lucide-react";
import type { FieldMapPoint } from "@/lib/logistics/field-read";

function project(
  points: FieldMapPoint[],
  point: FieldMapPoint
): { left: number; top: number } {
  const lats = points.map((p) => p.lat);
  const lngs = points.map((p) => p.lng);
  const minLat = Math.min(...lats);
  const maxLat = Math.max(...lats);
  const minLng = Math.min(...lngs);
  const maxLng = Math.max(...lngs);
  const latSpan = maxLat - minLat || 1;
  const lngSpan = maxLng - minLng || 1;
  return {
    left: 8 + ((point.lng - minLng) / lngSpan) * 84,
    top: 8 + ((maxLat - point.lat) / latSpan) * 84,
  };
}

export default function FieldMapBoard({ points }: { points: FieldMapPoint[] }) {
  const [selectedId, setSelectedId] = useState<string | null>(
    points[0]?.locationId ?? null
  );

  const selected = useMemo(
    () => points.find((p) => p.locationId === selectedId) ?? points[0] ?? null,
    [points, selectedId]
  );

  if (points.length === 0) return null;

  return (
    <div className="space-y-4">
      <div className="relative overflow-hidden rounded-2xl border border-[var(--logistica-line)] bg-[var(--logistica-surface)]">
        <div
          className="relative h-[280px] w-full sm:h-[360px]"
          style={{
            backgroundImage:
              "linear-gradient(to right, color-mix(in oklab, var(--logistica-line) 70%, transparent) 1px, transparent 1px), linear-gradient(to bottom, color-mix(in oklab, var(--logistica-line) 70%, transparent) 1px, transparent 1px)",
            backgroundSize: "32px 32px",
            backgroundColor: "var(--logistica-subtle)",
          }}
        >
          <p className="absolute left-3 top-3 rounded-full bg-[var(--logistica-surface)]/90 px-2.5 py-1 text-[10px] font-semibold uppercase tracking-wide text-[var(--logistica-muted)]">
            {points.length} ubicaciones con GPS
          </p>
          {points.map((point, index) => {
            const pos = project(points, point);
            const active = selected?.locationId === point.locationId;
            return (
              <button
                key={point.locationId}
                type="button"
                aria-label={`${point.customerName} (${point.lat}, ${point.lng})`}
                aria-pressed={active}
                className={`absolute z-10 flex size-7 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border text-[10px] font-bold transition duration-100 ${
                  active
                    ? "border-[var(--logistica-cta)] bg-[var(--logistica-cta)] text-[var(--logistica-on-cta)]"
                    : "border-[var(--logistica-line)] bg-[var(--logistica-surface)] text-[var(--logistica-ink)]"
                }`}
                style={{ left: `${pos.left}%`, top: `${pos.top}%` }}
                onClick={() => setSelectedId(point.locationId)}
              >
                {index + 1}
              </button>
            );
          })}
        </div>

        {selected ? (
          <div className="space-y-3 border-t border-[var(--logistica-line)] p-4">
            <div>
              <p className="font-heading text-base font-semibold">
                {selected.customerName}
              </p>
              <p className="text-sm text-[var(--logistica-muted)]">
                {[selected.label, selected.address, selected.city]
                  .filter(Boolean)
                  .join(" · ") || "Sin dirección registrada"}
              </p>
              <p className="mt-1 font-mono text-xs text-[var(--logistica-faint)]">
                {selected.lat.toFixed(6)}, {selected.lng.toFixed(6)}
              </p>
            </div>

            <div className="overflow-hidden rounded-xl border border-[var(--logistica-line)]">
              <iframe
                title={`Mapa de ${selected.customerName}`}
                className="h-48 w-full bg-[var(--logistica-subtle)]"
                loading="lazy"
                referrerPolicy="no-referrer-when-downgrade"
                src={`https://www.openstreetmap.org/export/embed.html?bbox=${
                  selected.lng - 0.01
                }%2C${selected.lat - 0.008}%2C${selected.lng + 0.01}%2C${
                  selected.lat + 0.008
                }&layer=mapnik&marker=${selected.lat}%2C${selected.lng}`}
              />
            </div>

            <a
              href={selected.mapsUrl}
              target="_blank"
              rel="noreferrer"
              className="inline-flex items-center gap-1.5 text-sm font-semibold text-[var(--logistica-red)] underline-offset-2 hover:underline"
            >
              Abrir en Google Maps
              <ExternalLink className="size-3.5" />
            </a>
          </div>
        ) : null}
      </div>

      <ul className="divide-y divide-[var(--logistica-line)] overflow-hidden rounded-2xl border border-[var(--logistica-line)] bg-[var(--logistica-surface)]">
        {points.map((point, index) => (
          <li key={point.locationId}>
            <button
              type="button"
              className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-[var(--logistica-subtle)]"
              onClick={() => setSelectedId(point.locationId)}
            >
              <span className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-[var(--logistica-red-soft)] text-[11px] font-bold text-[var(--logistica-red)]">
                {index + 1}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-semibold">
                  {point.customerName}
                </span>
                <span className="block truncate text-xs text-[var(--logistica-muted)]">
                  {point.city || point.address || point.label}
                </span>
              </span>
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
