"use client";

import dynamic from "next/dynamic";
import { useEffect, useMemo, useState } from "react";
import { MapPinned, Store, X } from "lucide-react";
import type { FieldMapPoint, SalesVisit } from "@/lib/logistics/field-read";
import type { CoverageZone } from "@/lib/logistics/coverage-zones";
import type {
  GpsLastPosition,
  GpsTrailPoint,
} from "@/lib/logistics/gps-trail";
import type { FieldVisitPin } from "@/components/logistica/FieldMapCanvas";
import FieldMapFilters, {
  DEFAULT_MAP_FILTERS,
  TRACKING_MAP_FILTERS,
  type FieldMapFilterState,
} from "@/components/logistica/FieldMapFilters";
import FieldMapPointSheet from "@/components/logistica/FieldMapPointSheet";
import EstablishmentSignalBadge, {
  establishmentSignalAccent,
} from "@/components/logistica/EstablishmentSignalBadge";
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
  trailByUser,
  lastPositions = [],
  roleByUser,
  focusTarget = null,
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
  showList = false,
  filterMode = "full",
  trackingMode = false,
}: {
  points: FieldMapPoint[];
  visitPins?: FieldVisitPin[];
  visits?: SalesVisit[];
  coverageZones?: CoverageZone[];
  trailByUser?: Map<string, GpsTrailPoint[]>;
  lastPositions?: GpsLastPosition[];
  roleByUser?: Map<string, string>;
  focusTarget?: {
    userId: string;
    lat: number;
    lng: number;
    nonce: number;
    label: string;
  } | null;
  heightClassName?: string;
  pickMode?: boolean;
  draftPin?: { lat: number; lng: number } | null;
  onMapClick?: (lat: number, lng: number) => void;
  selectedId?: string | null;
  onSelect?: (locationId: string | null) => void;
  onDeleteSelected?: (point: FieldMapPoint) => void;
  onAssignSelected?: (point: FieldMapPoint) => void;
  onClearDraft?: () => void;
  deleting?: boolean;
  showList?: boolean;
  filterMode?: "full" | "compact" | "none";
  /** G3: foco en un vendedor — misma capa viva, filtros de seguimiento. */
  trackingMode?: boolean;
}) {
  const [filters, setFilters] = useState<FieldMapFilterState>(
    trackingMode ? TRACKING_MAP_FILTERS : DEFAULT_MAP_FILTERS
  );

  useEffect(() => {
    setFilters(trackingMode ? TRACKING_MAP_FILTERS : DEFAULT_MAP_FILTERS);
  }, [trackingMode]);
  const [internalSelected, setInternalSelected] = useState<string | null>(null);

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
  const trailMap = trailByUser || new Map<string, GpsTrailPoint[]>();
  const trailPointCount = [...trailMap.values()].reduce(
    (sum, pts) => sum + pts.length,
    0
  );

  useEffect(() => {
    if (controlledSelectedId !== undefined) return;
    if (
      internalSelected &&
      !filteredPoints.some((p) => p.locationId === internalSelected)
    ) {
      setInternalSelected(null);
    }
  }, [filteredPoints, internalSelected, controlledSelectedId]);

  const selectedId =
    controlledSelectedId !== undefined ? controlledSelectedId : internalSelected;

  const selected = useMemo(
    () => filteredPoints.find((p) => p.locationId === selectedId) ?? null,
    [filteredPoints, selectedId]
  );

  useEffect(() => {
    if (controlledSelectedId == null) return;
    if (!filteredPoints.some((p) => p.locationId === controlledSelectedId)) {
      onSelect?.(null);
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
            trailPoints: trailPointCount,
            liveSellers: lastPositions.length,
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
            {filters.showTrail
              ? ` · ${lastPositions.length} en vivo`
              : ""}
            {pickMode ? " · clic para fijar pin" : ""}
          </p>
          <p className="text-[10px] uppercase tracking-wide text-[var(--logistica-faint)]">
            OpenStreetMap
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
          trailByUser={trailMap}
          lastPositions={lastPositions}
          roleByUser={roleByUser}
          focusTarget={focusTarget}
          showTrail={filters.showTrail}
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
        ) : trackingMode &&
          trailPointCount === 0 &&
          lastPositions.length === 0 ? (
          <div className="border-t border-[var(--logistica-line)] px-4 py-3 text-sm text-[var(--logistica-muted)]">
            Sin traza GPS hoy. Pedile al vendedor o repartidor activar la traza
            en su app; al recibir pings, aparecen aquí en vivo.
          </div>
        ) : filteredPoints.length === 0 &&
          visibleVisitPins.length === 0 &&
          !draftPin &&
          !filters.showTrail ? (
          <div className="border-t border-[var(--logistica-line)] px-4 py-3 text-sm text-[var(--logistica-muted)]">
            Sin resultados con los filtros actuales. Ajusta zona/precisión o
            registra GPS.
          </div>
        ) : null}
      </div>

      {showList && filteredPoints.length > 0 ? (
        <ul className="divide-y divide-[var(--logistica-line)] overflow-hidden rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)]">
          {filteredPoints.slice(0, 80).map((point) => {
            const selected = point.locationId === selectedId;
            return (
              <li key={point.locationId}>
                <button
                  type="button"
                  className={`flex w-full items-stretch gap-3 border-l-4 px-3 py-2.5 text-left transition-colors hover:bg-[var(--logistica-subtle)] ${establishmentSignalAccent(point.signal)} ${
                    selected ? "bg-[var(--logistica-subtle)]" : ""
                  }`}
                  onClick={() => handleSelect(point.locationId)}
                >
                  <span className="relative mt-0.5 size-12 shrink-0 overflow-hidden rounded-md bg-[var(--logistica-subtle)]">
                    {point.photoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={point.photoUrl}
                        alt=""
                        className="size-full object-cover"
                      />
                    ) : (
                      <span className="flex size-full items-center justify-center text-[var(--logistica-faint)]">
                        <Store className="size-5" />
                      </span>
                    )}
                  </span>
                  <span className="min-w-0 flex-1 py-0.5">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="truncate text-sm font-semibold">
                        {point.customerName}
                      </span>
                      <EstablishmentSignalBadge signal={point.signal} />
                    </span>
                    <span className="mt-0.5 block truncate text-xs text-[var(--logistica-muted)]">
                      {[point.zone, point.city, point.address]
                        .filter(Boolean)
                        .join(" · ") || point.label}
                    </span>
                    {!point.photoUrl ? (
                      <span className="mt-1 block text-[10px] font-medium text-[var(--logistica-faint)]">
                        Sin foto de fachada
                      </span>
                    ) : null}
                  </span>
                </button>
              </li>
            );
          })}
        </ul>
      ) : null}
    </div>
  );
}
