"use client";

export type MapPrecisionFilter = "all" | "exact" | "approx";

export type FieldMapFilterState = {
  showEstablishments: boolean;
  showVisits: boolean;
  showCoverageZones: boolean;
  showTrail: boolean;
  precision: MapPrecisionFilter;
  zone: string;
};

export const DEFAULT_MAP_FILTERS: FieldMapFilterState = {
  // Locales apagados por defecto: el mapa sirve primero para personal en vivo.
  showEstablishments: false,
  showVisits: false,
  showCoverageZones: true,
  showTrail: true,
  precision: "all",
  zone: "",
};

/** Seguimiento de un vendedor: traza al frente, zonas de cobertura fuera. */
export const TRACKING_MAP_FILTERS: FieldMapFilterState = {
  showEstablishments: true,
  showVisits: true,
  showCoverageZones: false,
  showTrail: true,
  precision: "all",
  zone: "",
};

export default function FieldMapFilters({
  value,
  onChange,
  zones,
  counts,
  compact = false,
}: {
  value: FieldMapFilterState;
  onChange: (next: FieldMapFilterState) => void;
  zones: string[];
  counts: {
    establishments: number;
    visits: number;
    visibleEstablishments: number;
    coverageZones?: number;
    trailPoints?: number;
    liveSellers?: number;
  };
  compact?: boolean;
}) {
  return (
    <div
      className={`flex flex-wrap items-center gap-2 ${
        compact ? "" : "rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-3"
      }`}
    >
      <label className="inline-flex items-center gap-1.5 rounded-md border border-[var(--logistica-line)] px-2.5 py-1.5 text-xs font-semibold">
        <input
          type="checkbox"
          checked={value.showEstablishments}
          onChange={(e) =>
            onChange({ ...value, showEstablishments: e.target.checked })
          }
          className="accent-[var(--logistica-cta)]"
        />
        Locales ({counts.visibleEstablishments}/{counts.establishments})
      </label>

      <label className="inline-flex items-center gap-1.5 rounded-md border border-[var(--logistica-line)] px-2.5 py-1.5 text-xs font-semibold">
        <input
          type="checkbox"
          checked={value.showVisits}
          onChange={(e) => onChange({ ...value, showVisits: e.target.checked })}
          className="accent-[var(--logistica-cta)]"
        />
        Check-ins ({counts.visits})
      </label>

      {(counts.coverageZones ?? 0) > 0 || value.showCoverageZones ? (
        <label className="inline-flex items-center gap-1.5 rounded-md border border-[var(--logistica-line)] px-2.5 py-1.5 text-xs font-semibold">
          <input
            type="checkbox"
            checked={value.showCoverageZones}
            onChange={(e) =>
              onChange({ ...value, showCoverageZones: e.target.checked })
            }
            className="accent-[var(--logistica-cta)]"
          />
          Cobertura ({counts.coverageZones ?? 0})
        </label>
      ) : null}

      <label className="inline-flex items-center gap-1.5 rounded-md border border-[var(--logistica-line)] px-2.5 py-1.5 text-xs font-semibold">
        <input
          type="checkbox"
          checked={value.showTrail}
          onChange={(e) =>
            onChange({ ...value, showTrail: e.target.checked })
          }
          className="accent-[var(--logistica-cta)]"
        />
        Traza ({counts.liveSellers ?? 0} en vivo · {counts.trailPoints ?? 0} pts)
      </label>

      {!compact ? (
        <>
          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--logistica-muted)]">
            Precisión
            <select
              value={value.precision}
              onChange={(e) =>
                onChange({
                  ...value,
                  precision: e.target.value as MapPrecisionFilter,
                })
              }
              className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-canvas)] px-2 py-1.5 text-xs font-semibold text-[var(--logistica-ink)] outline-none"
            >
              <option value="all">Todas</option>
              <option value="exact">Exacta</option>
              <option value="approx">Aproximada</option>
            </select>
          </label>

          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--logistica-muted)]">
            Zona
            <select
              value={value.zone}
              onChange={(e) => onChange({ ...value, zone: e.target.value })}
              className="max-w-[10rem] rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-canvas)] px-2 py-1.5 text-xs font-semibold text-[var(--logistica-ink)] outline-none"
            >
              <option value="">Todas</option>
              {zones.map((zone) => (
                <option key={zone} value={zone}>
                  {zone}
                </option>
              ))}
            </select>
          </label>
        </>
      ) : null}
    </div>
  );
}
