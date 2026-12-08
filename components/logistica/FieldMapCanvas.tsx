"use client";

import { useEffect, useMemo, useRef } from "react";
import L from "leaflet";
import { MarkerClusterGroup } from "leaflet.markercluster";
import "leaflet/dist/leaflet.css";
import "leaflet.markercluster/dist/MarkerCluster.Default.css";
import type { FieldMapPoint } from "@/lib/logistics/field-read";
import {
  latLngsFromGeoJson,
  type CoverageZone,
} from "@/lib/logistics/coverage-zones";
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
};

function establishmentIcon(active: boolean, approximate: boolean) {
  const border = active ? "#C90012" : approximate ? "#0B3A66" : "#171A20";
  const bg = active ? "#C90012" : approximate ? "#FFD000" : "#fff";
  const color = active ? "#fff" : "#171A20";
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

function clusterIcon(count: number) {
  const size = count < 10 ? 36 : count < 50 ? 44 : 52;
  return L.divIcon({
    html: `<div class="field-map-cluster" style="width:${size}px;height:${size}px;line-height:${size}px">${count}</div>`,
    className: "field-map-cluster-wrap",
    iconSize: L.point(size, size),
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
}: Props) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const mapRef = useRef<L.Map | null>(null);
  const establishmentClusterRef = useRef<MarkerClusterGroup | null>(null);
  const visitLayerRef = useRef<L.LayerGroup | null>(null);
  const draftLayerRef = useRef<L.LayerGroup | null>(null);
  const coverageLayerRef = useRef<L.LayerGroup | null>(null);
  const onMapClickRef = useRef(onMapClick);
  const onSelectRef = useRef(onSelect);
  const didFitRef = useRef(false);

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

    const establishmentCluster = new MarkerClusterGroup({
      showCoverageOnHover: false,
      maxClusterRadius: 48,
      spiderfyOnMaxZoom: true,
      disableClusteringAtZoom: 17,
      iconCreateFunction: (cluster) => clusterIcon(cluster.getChildCount()),
    });
    const coverageLayer = L.layerGroup();
    const visitLayer = L.layerGroup();
    const draftLayer = L.layerGroup();

    // leaflet.markercluster@2 tipa FeatureGroup al estilo Leaflet 2; con @types/leaflet (1.9)
    // MarkerClusterGroup no se ve como Layer — el runtime sí lo es.
    map.addLayer(coverageLayer);
    map.addLayer(establishmentCluster as unknown as L.Layer);
    map.addLayer(visitLayer);
    map.addLayer(draftLayer);

    mapRef.current = map;
    establishmentClusterRef.current = establishmentCluster;
    visitLayerRef.current = visitLayer;
    draftLayerRef.current = draftLayer;
    coverageLayerRef.current = coverageLayer;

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
      establishmentClusterRef.current = null;
      visitLayerRef.current = null;
      draftLayerRef.current = null;
      coverageLayerRef.current = null;
      didFitRef.current = false;
    };
  }, []);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;
    map.getContainer().style.cursor = pickMode ? "crosshair" : "";
  }, [pickMode]);

  useEffect(() => {
    const map = mapRef.current;
    const establishmentCluster = establishmentClusterRef.current;
    const visitLayer = visitLayerRef.current;
    const draftLayer = draftLayerRef.current;
    const coverageLayer = coverageLayerRef.current;
    if (
      !map ||
      !establishmentCluster ||
      !visitLayer ||
      !draftLayer ||
      !coverageLayer
    ) {
      return;
    }

    establishmentCluster.clearLayers();
    visitLayer.clearLayers();
    draftLayer.clearLayers();
    coverageLayer.clearLayers();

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
            isApproximatePrecision(point.geoPrecision)
          ),
          title: point.customerName,
        });
        marker.bindTooltip(point.customerName, {
          direction: "top",
          offset: [0, -10],
        });
        marker.on("click", (event) => {
          L.DomEvent.stopPropagation(event);
          onSelectRef.current?.(point.locationId);
        });
        establishmentCluster.addLayer(marker);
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
  ]);

  useEffect(() => {
    const map = mapRef.current;
    if (!map) return;

    // Solo locales visibles definen el encuadre (no un check-in lejano).
    const coords: L.LatLngExpression[] = showEstablishments
      ? points.map((p) => [p.lat, p.lng] as L.LatLngExpression)
      : [];
    if (draftPin) coords.push([draftPin.lat, draftPin.lng]);

    if (coords.length === 0) {
      map.setView(
        [FIELD_MAP_DEFAULT_CENTER.lat, FIELD_MAP_DEFAULT_CENTER.lng],
        FIELD_MAP_DEFAULT_ZOOM
      );
      return;
    }
    if (coords.length === 1) {
      map.setView(coords[0], 15);
      return;
    }

    map.fitBounds(L.latLngBounds(coords), {
      padding: [40, 40],
      maxZoom: 14,
    });
    didFitRef.current = true;
  }, [pointsKey, draftPin, points, showEstablishments]);

  return (
    <div
      ref={containerRef}
      className={`field-map-canvas w-full overflow-hidden rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-subtle)] ${heightClassName}`}
      role="application"
      aria-label="Mapa de campo OpenStreetMap"
    />
  );
}
