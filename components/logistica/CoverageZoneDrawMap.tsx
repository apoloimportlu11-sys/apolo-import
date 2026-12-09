"use client";

import { useEffect, useMemo, useRef } from "react";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import {
  FIELD_MAP_DEFAULT_CENTER,
  FIELD_MAP_DEFAULT_ZOOM,
} from "@/lib/logistics/map-geo";
import {
  latLngsFromGeoJson,
  type CoverageGeoJson,
  type CoverageMapEstablishment,
  type CoverageZone,
} from "@/lib/logistics/coverage-zones";

type DraftPoint = { lat: number; lng: number };

type Props = {
  zones: CoverageZone[];
  selectedZoneId?: string | null;
  draftPoints: DraftPoint[];
  drawMode: boolean;
  /** Locales con GPS (referencia al trazar). Estilo distinto a cartera. */
  establishments?: CoverageMapEstablishment[];
  showEstablishments?: boolean;
  onMapClick?: (lat: number, lng: number) => void;
  heightClassName?: string;
};

const ZONE_STYLE: L.PathOptions = {
  color: "#0B3A66",
  weight: 2,
  fillColor: "#0B3A66",
  fillOpacity: 0.12,
};

const SELECTED_STYLE: L.PathOptions = {
  color: "#C90012",
  weight: 3,
  fillColor: "#C90012",
  fillOpacity: 0.18,
};

const DRAFT_STYLE: L.PathOptions = {
  color: "#C90012",
  weight: 2,
  dashArray: "6 4",
  fillColor: "#C90012",
  fillOpacity: 0.15,
};

function vertexIcon() {
  return L.divIcon({
    className: "coverage-zone-vertex",
    html: `<span style="
      display:block;width:12px;height:12px;border-radius:9999px;
      border:2px solid #C90012;background:#fff;
      box-shadow:0 1px 3px rgba(0,0,0,.25);
    "></span>`,
    iconSize: [12, 12],
    iconAnchor: [6, 6],
  });
}

/** Pin de establecimiento: grafito, no rojo de cartera/parada. */
function establishmentIcon() {
  return L.divIcon({
    className: "coverage-est-pin",
    html: `<span style="
      display:block;width:10px;height:10px;border-radius:9999px;
      border:2px solid #171A20;background:#FFD000;
      box-shadow:0 1px 2px rgba(0,0,0,.28);
    "></span>`,
    iconSize: [10, 10],
    iconAnchor: [5, 5],
  });
}

function polygonLayer(
  geojson: CoverageGeoJson | null | undefined,
  style: L.PathOptions
): L.Polygon | null {
  const pts = latLngsFromGeoJson(geojson);
  if (pts.length < 3) return null;
  return L.polygon(
    pts.map((p) => [p.lat, p.lng] as L.LatLngExpression),
    style
  );
}

export default function CoverageZoneDrawMap({
  zones,
  selectedZoneId = null,
  draftPoints,
  drawMode,
  establishments = [],
  showEstablishments = false,
  onMapClick,
  heightClassName = "h-[360px] sm:h-[480px]",
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const zonesLayerRef = useRef<L.LayerGroup | null>(null);
  const draftLayerRef = useRef<L.LayerGroup | null>(null);
  const estLayerRef = useRef<L.LayerGroup | null>(null);
  const onMapClickRef = useRef(onMapClick);
  const didFitRef = useRef(false);
  const didFitEstRef = useRef(false);

  useEffect(() => {
    onMapClickRef.current = onMapClick;
  }, [onMapClick]);

  const zonesKey = useMemo(
    () =>
      zones
        .map((z) => `${z.id}:${z.is_active}:${JSON.stringify(z.geojson)}`)
        .join("|"),
    [zones]
  );
  const draftKey = useMemo(
    () => draftPoints.map((p) => `${p.lat.toFixed(5)},${p.lng.toFixed(5)}`).join("|"),
    [draftPoints]
  );
  const estKey = useMemo(
    () =>
      showEstablishments
        ? establishments.map((e) => `${e.customerId}:${e.lat}:${e.lng}`).join("|")
        : "off",
    [establishments, showEstablishments]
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

    const zonesLayer = L.layerGroup().addTo(map);
    const estLayer = L.layerGroup().addTo(map);
    const draftLayer = L.layerGroup().addTo(map);

    mapRef.current = map;
    zonesLayerRef.current = zonesLayer;
    estLayerRef.current = estLayer;
    draftLayerRef.current = draftLayer;

    map.on("click", (event: L.LeafletMouseEvent) => {
      onMapClickRef.current?.(event.latlng.lat, event.latlng.lng);
    });

    const resize = () => map.invalidateSize();
    const timer = window.setTimeout(resize, 80);
    window.addEventListener("resize", resize);

    return () => {
      window.clearTimeout(timer);
      window.removeEventListener("resize", resize);
      map.remove();
      mapRef.current = null;
      zonesLayerRef.current = null;
      estLayerRef.current = null;
      draftLayerRef.current = null;
      didFitRef.current = false;
      didFitEstRef.current = false;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getContainer().style.cursor = drawMode ? "crosshair" : "";
    if (!drawMode) didFitEstRef.current = false;
  }, [drawMode]);

  useEffect(() => {
    const map = mapRef.current;
    const zonesLayer = zonesLayerRef.current;
    if (!map || !zonesLayer) return;

    zonesLayer.clearLayers();
    const bounds: L.LatLngExpression[] = [];

    for (const zone of zones) {
      if (!zone.is_active && zone.id !== selectedZoneId) continue;
      const style =
        zone.id === selectedZoneId ? SELECTED_STYLE : ZONE_STYLE;
      const poly = polygonLayer(zone.geojson, style);
      if (!poly) continue;
      poly.bindTooltip(zone.name, { sticky: true });
      zonesLayer.addLayer(poly);
      for (const pt of latLngsFromGeoJson(zone.geojson)) {
        bounds.push([pt.lat, pt.lng]);
      }
    }

    // Si hay establecimientos visibles, el fit lo hace la capa de pines.
    if (
      !didFitRef.current &&
      !showEstablishments &&
      bounds.length >= 2 &&
      draftPoints.length === 0
    ) {
      map.fitBounds(L.latLngBounds(bounds), {
        padding: [36, 36],
        maxZoom: 14,
      });
      didFitRef.current = true;
    }
  }, [zones, zonesKey, selectedZoneId, draftPoints.length, showEstablishments]);

  useEffect(() => {
    const map = mapRef.current;
    const estLayer = estLayerRef.current;
    if (!map || !estLayer) return;
    estLayer.clearLayers();

    if (!showEstablishments || establishments.length === 0) return;

    const bounds: L.LatLngExpression[] = [];
    for (const est of establishments) {
      const marker = L.marker([est.lat, est.lng], {
        icon: establishmentIcon(),
        interactive: true,
        keyboard: false,
      });
      marker.bindTooltip(
        `<strong>${escapeHtml(est.name)}</strong>${
          est.zone ? `<br/><span style="opacity:.8">${escapeHtml(est.zone)}</span>` : ""
        }`,
        { direction: "top", sticky: true }
      );
      // Evitar que el click del pin agregue vértice
      marker.on("click", (event) => {
        L.DomEvent.stopPropagation(event);
      });
      estLayer.addLayer(marker);
      bounds.push([est.lat, est.lng]);
    }

    if (
      showEstablishments &&
      !didFitEstRef.current &&
      bounds.length > 0 &&
      draftPoints.length === 0
    ) {
      map.fitBounds(L.latLngBounds(bounds), {
        padding: [40, 40],
        maxZoom: 15,
      });
      didFitEstRef.current = true;
    }
  }, [establishments, estKey, showEstablishments, draftPoints.length]);

  useEffect(() => {
    const draftLayer = draftLayerRef.current;
    if (!draftLayer) return;
    draftLayer.clearLayers();

    if (draftPoints.length === 0) return;

    for (const point of draftPoints) {
      draftLayer.addLayer(
        L.marker([point.lat, point.lng], {
          icon: vertexIcon(),
          interactive: false,
        })
      );
    }

    if (draftPoints.length >= 2) {
      draftLayer.addLayer(
        L.polyline(
          draftPoints.map((p) => [p.lat, p.lng] as L.LatLngExpression),
          { color: "#C90012", weight: 2, dashArray: "6 4" }
        )
      );
    }

    if (draftPoints.length >= 3) {
      draftLayer.addLayer(
        L.polygon(
          draftPoints.map((p) => [p.lat, p.lng] as L.LatLngExpression),
          DRAFT_STYLE
        )
      );
    }
  }, [draftPoints, draftKey]);

  return (
    <div
      ref={containerRef}
      className={`coverage-zone-map w-full overflow-hidden rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-subtle)] ${heightClassName}`}
      role="application"
      aria-label="Mapa para dibujar zonas de cobertura"
    />
  );
}

function escapeHtml(value: string) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}
