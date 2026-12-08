"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { MapPinned, X } from "lucide-react";
import type { FieldMapPoint, SalesVisit } from "@/lib/logistics/field-read";
import type { CoverageZone } from "@/lib/logistics/coverage-zones";
import type { FieldVisitPin } from "@/components/logistica/FieldMapCanvas";
import FieldMapFilters, {
  DEFAULT_MAP_FILTERS,
  type FieldMapFilterState,
} from "@/components/logistica/FieldMapFilters";
import FieldMapPointSheet from "@/components/logistica/FieldMapPointSheet";
import { isApproximatePrecision } from "@/lib/logistics/map-geo";

const FieldMapCanvas = dynamic(
  () => import("@/components/logistica/FieldMapCanvas"),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[320px] items-center justify-center rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-subtle)] text-sm text-[var(--logistica-muted)] sm:h-[420px]">
        Cargando mapa…
      </div>
    ),
  }
);

function matchesPrecision(
  point: FieldMapPoint,
  precision: FieldMapFilterState["precision"]
) {
  if (precision === "all") return true;
  if (precision === "exact") return point.geoPrecision === "street";
  return isApproximatePrecision(point.geoPrecision);
}

export default function FieldMapBoard({
  points,
  visitPins = [],
  visits = [],
  coverageZones = [],
  heightClassName,
  pickMode = false,
  draftPin = null,
  onMapClick,
  selectedId: controlledSelectedId,
  onSelect,
  onDeleteSelected,
  onAssignSelected,
  onClearDraft,
  deleting = false,
  showList = true,
  filterMode = "full",
}: {
  points: FieldMapPoint[];
  visitPins?: FieldVisitPin[];
  visits?: SalesVisit[];
  coverageZones?: CoverageZone[];
  heightClassName?: string;
  pickMode?: boolean;
  draftPin?: { lat: number; lng: number } | null;
  onMapClick?: (lat: number, lng: number) => void;
  selectedId?: string | null;
  onSelect?: (locationId: string) => void;
  onDeleteSelected?: (point: FieldMapPoint) => void;
  onAssignSelected?: (point: FieldMapPoint) => void;
  onClearDraft?: () => void;
  deleting?: boolean;
  showList?: boolean;
  filterMode?: "full" | "compact" | "none";
}) {
  const [filters, setFilters] = useState<FieldMapFilterState>(DEFAULT_MAP_FILTERS);
  const [internalSelected, setInternalSelected] = useState<string | null>(
    points[0]?.locationId ?? null
  );

  const zones = useMemo(() => {
    const set = new Set<string>();
    for (const point of points) {
      const zone = (point.zone || "").trim();
      if (zone) set.add(zone);
    }
    return [...set].sort((a, b) => a.localeCompare(b, "es"));
  }, [points]);

  const filteredPoints = useMemo(() => {
    return points.filter((point) => {
      if (!matchesPrecision(point, filters.precision)) return false;
      if (filters.zone && (point.zone || "").trim() !== filters.zone) {
        return false;
      }
      return true;
    });
  }, [points, filters.precision, filters.zone]);

  const visibleVisitPins = filters.showVisits ? visitPins : [];

  useEffect(() => {
    if (controlledSelectedId !== undefined) return;
    if (
      filteredPoints.length > 0 &&
      !filteredPoints.some((p) => p.locationId === internalSelected)
    ) {
      setInternalSelected(filteredPoints[0].locationId);
    }
    if (filteredPoints.length === 0) setInternalSelected(null);
  }, [filteredPoints, internalSelected, controlledSelectedId]);

  const selectedId =
    controlledSelectedId !== undefined ? controlledSelectedId : internalSelected;

  const selected = useMemo(
    () => filteredPoints.find((p) => p.locationId === selectedId) ?? null,
    [filteredPoints, selectedId]
  );

  useEffect(() => {
    if (controlledSelectedId === undefined) return;
    if (
      filteredPoints.length > 0 &&
      !filteredPoints.some((p) => p.locationId === controlledSelectedId)
    ) {
      onSelect?.(filteredPoints[0].locationId);
    }
  }, [filteredPoints, controlledSelectedId, onSelect]);

  const lastVisitByCustomer = useMemo(() => {
    const map = new Map<string, SalesVisit>();
    for (const visit of visits) {
      const prev = map.get(visit.customer_id);
      if (!prev || visit.visited_at > prev.visited_at) {
        map.set(visit.customer_id, visit);
      }
    }
    return map;
  }, [visits]);

  const handleSelect = (id: string) => {
    if (controlledSelectedId === undefined) setInternalSelected(id);
    onSelect?.(id);
  };

  return (
    <div className="space-y-4">
      {filterMode !== "none" ? (
        <FieldMapFilters
          value={filters}
          onChange={setFilters}
          zones={zones}
          compact={filterMode === "compact"}
          counts={{
            establishments: points.length,
            visits: visitPins.length,
            visibleEstablishments: filteredPoints.length,
            coverageZones: coverageZones.filter((z) => z.is_active).length,
          }}
        />
      ) : null}

      <div className="overflow-hidden rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)]">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--logistica-line)] px-3 py-2">
          <p className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--logistica-muted)]">
            <MapPinned className="size-3.5 text-[var(--logistica-red)]" />
            {filters.showEstablishments ? filteredPoints.length : 0} locales ·{" "}
            {visibleVisitPins.length} check-ins
            {filters.showCoverageZones
              ? ` · ${coverageZones.filter((z) => z.is_active).length} zonas`
              : ""}
            {pickMode ? " · clic para fijar pin" : ""}
          </p>
          <p className="text-[10px] uppercase tracking-wide text-[var(--logistica-faint)]">
            OpenStreetMap · clusters
          </p>
        </div>

        <FieldMapCanvas
          points={filteredPoints}
          visitPins={visibleVisitPins}
          selectedId={selected?.locationId ?? null}
          onSelect={handleSelect}
          heightClassName={heightClassName}
          pickMode={pickMode}
          draftPin={draftPin}
          onMapClick={onMapClick}
          showEstablishments={filters.showEstablishments}
          showVisits={filters.showVisits}
          coverageZones={coverageZones}
          showCoverageZones={filters.showCoverageZones}
        />

        {draftPin ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--logistica-line)] bg-[var(--logistica-red-soft)]/40 px-4 py-2.5">
            <p className="text-xs font-medium text-[var(--logistica-ink)]">
              Pin borrador · {draftPin.lat.toFixed(6)}, {draftPin.lng.toFixed(6)}
            </p>
            {onClearDraft ? (
              <button
                type="button"
                onClick={onClearDraft}
                className="inline-flex items-center gap-1 rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] px-2 py-1 text-xs font-semibold"
              >
                <X className="size-3.5" />
                Quitar pin
              </button>
            ) : null}
          </div>
        ) : null}

        {selected ? (
          <div className="border-t border-[var(--logistica-line)] p-4">
            <FieldMapPointSheet
              point={selected}
              lastVisit={lastVisitByCustomer.get(selected.customerId) ?? null}
              deleting={deleting}
              onDelete={onDeleteSelected}
              onAssign={onAssignSelected}
            />
          </div>
        ) : filteredPoints.length === 0 &&
          visibleVisitPins.length === 0 &&
          !draftPin ? (
          <div className="border-t border-[var(--logistica-line)] px-4 py-3 text-sm text-[var(--logistica-muted)]">
            Sin resultados con los filtros actuales. Ajusta zona/precisión o
            registra GPS.
          </div>
        ) : null}
      </div>

      {showList && filteredPoints.length > 0 ? (
        <ul className="divide-y divide-[var(--logistica-line)] overflow-hidden rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)]">
          {filteredPoints.slice(0, 80).map((point, index) => (
            <li key={point.locationId}>
              <button
                type="button"
                className="flex w-full items-start gap-3 px-4 py-3 text-left hover:bg-[var(--logistica-subtle)]"
                onClick={() => handleSelect(point.locationId)}
              >
                <span className="mt-0.5 inline-flex size-6 shrink-0 items-center justify-center rounded-full bg-[var(--logistica-red-soft)] text-[11px] font-bold text-[var(--logistica-red)]">
                  {index + 1}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block truncate text-sm font-semibold">
                    {point.customerName}
                  </span>
                  <span className="block truncate text-xs text-[var(--logistica-muted)]">
                    {[point.zone, point.city, point.address]
                      .filter(Boolean)
                      .join(" · ") || point.label}
                  </span>
                </span>
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </div>
  );
}
