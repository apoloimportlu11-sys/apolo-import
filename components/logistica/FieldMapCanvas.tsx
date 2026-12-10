"use client";

import { useEffect, useMemo, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import type {
  FieldEstablishmentSignal,
  FieldMapPoint,
} from "@/lib/logistics/field-read";
import {
  latLngsFromGeoJson,
  type CoverageZone,
} from "@/lib/logistics/coverage-zones";
import type {
  GpsLastPosition,
  GpsTrailPoint,
} from "@/lib/logistics/gps-trail";
import {
  gpsRoleLabel,
  gpsRoleStyle,
} from "@/lib/logistics/gps-trail";
import {
  FIELD_MAP_DEFAULT_CENTER,
  FIELD_MAP_DEFAULT_ZOOM,
  isApproximatePrecision,
} from "@/lib/logistics/map-geo";

export type FieldVisitPin = {
  visitId: string;
  customerName: string;
  lat: number;
  lng: number;
  outcomeLabel: string;
};

type Props = {
  points: FieldMapPoint[];
  visitPins?: FieldVisitPin[];
  selectedId?: string | null;
  onSelect?: (locationId: string) => void;
  heightClassName?: string;
  pickMode?: boolean;
  draftPin?: { lat: number; lng: number } | null;
  onMapClick?: (lat: number, lng: number) => void;
  showEstablishments?: boolean;
  showVisits?: boolean;
  coverageZones?: CoverageZone[];
  showCoverageZones?: boolean;
  trailByUser?: Map<string, GpsTrailPoint[]>;
  lastPositions?: GpsLastPosition[];
  /** Rol por userId para colorear traza (vendor / repartidor). */
  roleByUser?: Map<string, string>;
  showTrail?: boolean;
  /** Clic en «En vivo ahora»: centra una vez. El nonce evita flyTo en cada poll. */
  focusTarget?: {
    userId: string;
    lat: number;
    lng: number;
    nonce: number;
    label: string;
  } | null;
};

function establishmentIcon(
  active: boolean,
  approximate: boolean,
  signal: FieldEstablishmentSignal = "normal"
) {
  let border = approximate ? "#0B3A66" : "#171A20";
  let bg = approximate ? "#FFD000" : "#fff";
  let color = "#171A20";
  if (signal === "nuevo") {
    border = "#15803d";
    bg = "#dcfce7";
    color = "#14532d";
  } else if (signal === "venta") {
    border = "#b45309";
    bg = "#fef3c7";
    color = "#78350f";
  }
  if (active) {
    border = "#C90012";
    bg = "#C90012";
    color = "#fff";
  }
  return L.divIcon({
    className: "field-map-marker",
    html: `<span style="
      display:flex;align-items:center;justify-content:center;
      width:${active ? 28 : 22}px;height:${active ? 28 : 22}px;
      border-radius:9999px;border:2px solid ${border};
      background:${bg};color:${color};
      font:700 11px/1 system-ui,sans-serif;
      box-shadow:0 1px 4px rgba(0,0,0,.28);
    ">●</span>`,
    iconSize: [active ? 28 : 22, active ? 28 : 22],
    iconAnchor: [active ? 14 : 11, active ? 14 : 11],
  });
}

function visitIcon() {
  return L.divIcon({
    className: "field-map-marker",
    html: `<span style="
      display:flex;align-items:center;justify-content:center;
      width:18px;height:18px;border-radius:4px;
      border:2px solid #0B3A66;background:#FFD000;color:#0B3A66;
      font:700 10px/1 system-ui,sans-serif;
      box-shadow:0 1px 3px rgba(0,0,0,.25);
    ">V</span>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });
}

function draftIcon() {
  return L.divIcon({
    className: "field-map-marker",
    html: `<span style="
      display:block;width:18px;height:18px;border-radius:9999px;
      border:3px solid #C90012;background:rgba(201,0,18,.25);
      box-shadow:0 0 0 6px rgba(201,0,18,.12);
    "></span>`,
    iconSize: [18, 18],
    iconAnchor: [9, 9],
  });
}

function staffLiveIcon(role?: string | null) {
  const style = gpsRoleStyle(role);
  return L.divIcon({
    className: "field-map-marker",
    html: `<span style="
      display:flex;align-items:center;justify-content:center;
      width:24px;height:24px;border-radius:9999px;
      border:3px solid #fff;background:${style.marker};color:#fff;
      box-shadow:0 0 0 4px ${style.ring},0 1px 4px rgba(0,0,0,.3);
      font:800 10px/1 system-ui,sans-serif;
    ">${style.letter}</span>`,
    iconSize: [24, 24],
    iconAnchor: [12, 12],
  });
}

export default function FieldMapCanvas({
  points,
  visitPins = [],
  selectedId = null,
  onSelect,
  heightClassName = "h-[320px] sm:h-[420px]",
  pickMode = false,
  draftPin = null,
  onMapClick,
  showEstablishments = true,
  showVisits = true,
  coverageZones = [],
  showCoverageZones = true,
  trailByUser = new Map(),
  lastPositions = [],
  roleByUser = new Map(),
  showTrail = true,
  focusTarget = null,
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const establishmentLayerRef = useRef<L.LayerGroup | null>(null);
  const visitLayerRef = useRef<L.LayerGroup | null>(null);
  const draftLayerRef = useRef<L.LayerGroup | null>(null);
  const coverageLayerRef = useRef<L.LayerGroup | null>(null);
  const trailLayerRef = useRef<L.LayerGroup | null>(null);
  const onMapClickRef = useRef(onMapClick);
  const onSelectRef = useRef(onSelect);
  const focusRef = useRef(focusTarget);
  focusRef.current = focusTarget;
  const liveMarkersRef = useRef<Map<string, L.Marker>>(new Map());
  /** true tras el primer encuadre o si la persona movió el mapa. */
  const suppressAutoFitRef = useRef(false);
  const layerKeyRef = useRef("");

  useEffect(() => {
    onMapClickRef.current = onMapClick;
  }, [onMapClick]);

  useEffect(() => {
    onSelectRef.current = onSelect;
  }, [onSelect]);

  const pointsKey = useMemo(
    () => points.map((p) => `${p.locationId}:${p.lat}:${p.lng}:${p.geoPrecision}`).join("|"),
    [points]
  );
  const visitsKey = useMemo(
    () => visitPins.map((p) => `${p.visitId}:${p.lat}:${p.lng}`).join("|"),
    [visitPins]
  );
  const coverageKey = useMemo(
    () =>
      coverageZones
        .map((z) => `${z.id}:${z.is_active}:${JSON.stringify(z.geojson)}`)
        .join("|"),
    [coverageZones]
  );
  const trailKey = useMemo(() => {
    const parts: string[] = [];
    for (const [userId, pts] of trailByUser) {
      const last = pts[pts.length - 1];
      parts.push(`${userId}:${pts.length}:${last?.lat}:${last?.lng}`);
    }
    return parts.join("|");
  }, [trailByUser]);
  const lastPosKey = useMemo(
    () =>
      lastPositions
        .map((p) => `${p.userId}:${p.lat}:${p.lng}:${p.recordedAt}`)
        .join("|"),
    [lastPositions]
  );

  useEffect(() => {
    if (!containerRef.current || mapRef.current) return;

    const map = L.map(containerRef.current, {
      zoomControl: true,
      attributionControl: true,
    }).setView(
      [FIELD_MAP_DEFAULT_CENTER.lat, FIELD_MAP_DEFAULT_CENTER.lng],
      FIELD_MAP_DEFAULT_ZOOM
    );

    L.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19,
      attribution:
        '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);

    const establishmentLayer = L.layerGroup();
    const coverageLayer = L.layerGroup();
    const trailLayer = L.layerGroup();
    const visitLayer = L.layerGroup();
    const draftLayer = L.layerGroup();

    map.addLayer(coverageLayer);
    map.addLayer(establishmentLayer);
    map.addLayer(visitLayer);
    map.addLayer(trailLayer);
    map.addLayer(draftLayer);

    mapRef.current = map;
    establishmentLayerRef.current = establishmentLayer;
    visitLayerRef.current = visitLayer;
    draftLayerRef.current = draftLayer;
    coverageLayerRef.current = coverageLayer;
    trailLayerRef.current = trailLayer;

    map.on("click", (event: L.LeafletMouseEvent) => {
      onMapClickRef.current?.(event.latlng.lat, event.latlng.lng);
    });
    const markUserMove = (event: L.LeafletEvent) => {
      const original = (event as L.LeafletEvent & { originalEvent?: Event })
        .originalEvent;
      if (original) suppressAutoFitRef.current = true;
    };
    map.on("dragstart", markUserMove);
    map.on("zoomstart", markUserMove);

    const resize = () => map.invalidateSize();
    const timer = window.setTimeout(resize, 80);
    window.addEventListener("resize", resize);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", resize);
      map.off("dragstart", markUserMove);
      map.off("zoomstart", markUserMove);
      map.remove();
      mapRef.current = null;
      liveMarkersRef.current = new Map();
      establishmentLayerRef.current = null;
      visitLayerRef.current = null;
      draftLayerRef.current = null;
      coverageLayerRef.current = null;
      trailLayerRef.current = null;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getContainer().style.cursor = pickMode ? "crosshair" : "";
  }, [pickMode]);

  useEffect(() => {
    const map = mapRef.current;
    const establishmentLayer = establishmentLayerRef.current;
    const visitLayer = visitLayerRef.current;
    const draftLayer = draftLayerRef.current;
    const coverageLayer = coverageLayerRef.current;
    const trailLayer = trailLayerRef.current;
    if (
      !map ||
      !establishmentLayer ||
      !visitLayer ||
      !draftLayer ||
      !coverageLayer ||
      !trailLayer
    ) {
      return;
    }

    establishmentLayer.clearLayers();
    visitLayer.clearLayers();
    draftLayer.clearLayers();
    coverageLayer.clearLayers();
    trailLayer.clearLayers();
    liveMarkersRef.current = new Map();

    if (showTrail) {
      const roleFromPos = new Map(
        lastPositions.map((pos) => [pos.userId, pos.userRole || ""])
      );
      for (const [userId, pts] of trailByUser) {
        if (pts.length < 2) continue;
        const role = roleByUser.get(userId) || roleFromPos.get(userId) || "";
        const style = gpsRoleStyle(role);
        const line = L.polyline(
          pts.map((p) => [p.lat, p.lng] as L.LatLngExpression),
          { color: style.trail, weight: 4, opacity: 0.85, lineJoin: "round" }
        );
        line.bindTooltip(
          `Traza · ${gpsRoleLabel(role)} · ${pts.length} pts`,
          { sticky: true }
        );
        trailLayer.addLayer(line);
      }
      for (const pos of lastPositions) {
        const role = pos.userRole || roleByUser.get(pos.userId) || "";
        const roleName = gpsRoleLabel(role);
        const marker = L.marker([pos.lat, pos.lng], {
          icon: staffLiveIcon(role),
          zIndexOffset: 600,
          title: `${pos.userName || roleName} · ${roleName}`,
        });
        const mins = Math.max(
          0,
          Math.floor((Date.now() - new Date(pos.recordedAt).getTime()) / 60_000)
        );
        const age =
          mins < 1 ? "hace un momento" : mins < 60 ? `hace ${mins} min` : `hace ${Math.floor(mins / 60)} h`;
        const focused = focusRef.current?.userId === pos.userId;
        marker.bindTooltip(
          focused && focusRef.current
            ? focusRef.current.label
            : `${pos.userName || "Sin nombre"} · ${roleName} · ${age}`,
          { direction: "top", offset: [0, -12] }
        );
        liveMarkersRef.current.set(pos.userId, marker);
        trailLayer.addLayer(marker);
      }
    }

    if (showCoverageZones) {
      for (const zone of coverageZones) {
        if (!zone.is_active) continue;
        const pts = latLngsFromGeoJson(zone.geojson);
        if (pts.length < 3) continue;
        const poly = L.polygon(
          pts.map((p) => [p.lat, p.lng] as L.LatLngExpression),
          {
            color: "#0B3A66",
            weight: 2,
            fillColor: "#0B3A66",
            fillOpacity: 0.1,
            interactive: false,
          }
        );
        poly.bindTooltip(`Cobertura · ${zone.name}`, { sticky: true });
        coverageLayer.addLayer(poly);
      }
    }

    if (showEstablishments) {
      for (const point of points) {
        const active = point.locationId === selectedId;
        const marker = L.marker([point.lat, point.lng], {
          icon: establishmentIcon(
            active,
            isApproximatePrecision(point.geoPrecision),
            point.signal || "normal"
          ),
          title: point.customerName,
        });
        {
          const signal = point.signal || "normal";
          const signalHint =
            signal === "venta"
              ? " · Pedido reciente"
              : signal === "nuevo"
                ? " · Alta nueva"
                : "";
          marker.bindTooltip(`${point.customerName}${signalHint}`, {
            direction: "top",
            offset: [0, -10],
          });
        }
        marker.on("click", (event) => {
          L.DomEvent.stopPropagation(event);
          onSelectRef.current?.(point.locationId);
        });
        establishmentLayer.addLayer(marker);
      }
    }

    if (showVisits) {
      for (const pin of visitPins) {
        const marker = L.marker([pin.lat, pin.lng], {
          icon: visitIcon(),
          title: `Visita · ${pin.customerName}`,
          opacity: 0.92,
        });
        marker.bindTooltip(
          `Visita · ${pin.customerName} · ${pin.outcomeLabel}`,
          {
            direction: "top",
            offset: [0, -8],
          }
        );
        visitLayer.addLayer(marker);
      }
    }

    if (draftPin) {
        draftLayer.addLayer(
        L.marker([draftPin.lat, draftPin.lng], {
          icon: draftIcon(),
          title: "Nueva ubicación",
          zIndexOffset: 500,
        })
      );
    }

    const focus = focusRef.current;
    if (focus) {
      liveMarkersRef.current.get(focus.userId)?.openTooltip();
    }
  }, [
    points,
    visitPins,
    selectedId,
    draftPin,
    pointsKey,
    visitsKey,
    showEstablishments,
    showVisits,
    coverageZones,
    coverageKey,
    showCoverageZones,
    trailByUser,
    trailKey,
    lastPositions,
    lastPosKey,
    roleByUser,
    showTrail,
  ]);

  const layerKey = `${showEstablishments ? 1 : 0}|${showVisits ? 1 : 0}|${showCoverageZones ? 1 : 0}|${showTrail ? 1 : 0}`;

  useEffect(() => {
    if (layerKeyRef.current === layerKey) return;
    layerKeyRef.current = layerKey;
    // Cambiar capas permite un encuadre nuevo; el GPS posterior no.
    suppressAutoFitRef.current = false;
  }, [layerKey]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map || suppressAutoFitRef.current) return;

    const coords: L.LatLngExpression[] = [];
    if (showEstablishments) {
      for (const p of points) coords.push([p.lat, p.lng]);
    }
    if (showTrail) {
      for (const pos of lastPositions) coords.push([pos.lat, pos.lng]);
    }
    if (draftPin) coords.push([draftPin.lat, draftPin.lng]);

    // Sin puntos: no volver al centro por defecto (eso hacía saltar la vista).
    if (coords.length === 0) return;

    if (coords.length === 1) {
      map.setView(coords[0], 14);
    } else {
      map.fitBounds(L.latLngBounds(coords), {
        padding: [40, 40],
        maxZoom: 14,
      });
    }
    suppressAutoFitRef.current = true;
  }, [
    layerKey,
    pointsKey,
    draftPin,
    points,
    showEstablishments,
    showTrail,
    lastPosKey,
    lastPositions,
  ]);

  useEffect(() => {
    const map = mapRef.current;
    const focus = focusRef.current;
    if (!map || !focus) return;
    suppressAutoFitRef.current = true;
    map.flyTo([focus.lat, focus.lng], 16, { duration: 0.55 });
    const marker = liveMarkersRef.current.get(focus.userId);
    if (marker) {
      marker.unbindTooltip();
      marker.bindTooltip(focus.label, {
        direction: "top",
        offset: [0, -12],
      });
      marker.openTooltip();
    }
  }, [focusTarget?.nonce]);

  return (
    <div
      ref={containerRef}
      className={`field-map-canvas w-full overflow-hidden rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-subtle)] ${heightClassName}`}
      role="application"
      aria-label="Mapa de campo OpenStreetMap"
    />
  );
}
