"use client";

import StaffBreaksPanel from "@/components/logistica/StaffBreaksPanel";
import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  ArrowLeft,
  Crosshair,
  Loader2,
  MapPin,
  Navigation,
  Radio,
  RefreshCw,
  Save,
  Sparkles,
} from "lucide-react";
import { createBrowserSupabase } from "@/lib/supabase-client";
import { useAdminRole } from "@/hooks/use-admin-role";
import FieldMapBoard from "@/components/logistica/FieldMapBoard";
import FieldMapLegend from "@/components/logistica/FieldMapLegend";
import {
  FieldEmpty,
  FieldError,
  FieldLoading,
} from "@/components/logistica/FieldState";
import {
  fetchFieldEstablishmentsWithGeo,
  fetchFieldMapPoints,
  fetchFieldVisitCheckins,
  fetchFieldVisits,
  isLogisticsSchemaMissing,
  type EstablishmentListItem,
  type FieldMapPoint,
  type FieldVisitCheckinPin,
  type SalesVisit,
} from "@/lib/logistics/field-read";
import {
  deleteCustomerLocation,
  fetchCustomerLocations,
  readBrowserPosition,
  upsertCustomerLocation,
} from "@/lib/logistics/customers";
import {
  encodeGeoPrecisionNote,
  isValidMapCoord,
  type GeoPrecision,
} from "@/lib/logistics/map-geo";
import {
  fetchCoverageZones,
  type CoverageZone,
} from "@/lib/logistics/coverage-zones";
import {
  fetchGpsLastPositions,
  fetchGpsTrailToday,
  filterLivePositions,
  gpsRoleLabel,
  gpsRoleStyle,
  groupTrailByUser,
  type GpsLastPosition,
  type GpsTrailPoint,
} from "@/lib/logistics/gps-trail";

type BulkProgress = {
  done: number;
  total: number;
  ok: number;
  failed: number;
  current: string;
};

function formatSignalAge(iso: string | undefined | null): string {
  if (!iso) return "Sin señal hoy";
  const ms = Date.now() - new Date(iso).getTime();
  if (!Number.isFinite(ms) || ms < 0) return "Sin señal hoy";
  const mins = Math.floor(ms / 60_000);
  if (mins < 1) return "hace unos segundos";
  if (mins < 60) return `hace ${mins} min`;
  const hours = Math.floor(mins / 60);
  if (hours < 24) return `hace ${hours} h`;
  return new Date(iso).toLocaleString("es-PE", {
    day: "2-digit",
    month: "short",
    hour: "2-digit",
    minute: "2-digit",
  });
}

function LogisticaMapaContent() {
  const supabase = useMemo(() => createBrowserSupabase(), []);
  const searchParams = useSearchParams();
  const { role, userId, loading: roleLoading } = useAdminRole();
  const [points, setPoints] = useState<FieldMapPoint[]>([]);
  const [visitPins, setVisitPins] = useState<FieldVisitCheckinPin[]>([]);
  const [visits, setVisits] = useState<SalesVisit[]>([]);
  const [coverageZones, setCoverageZones] = useState<CoverageZone[]>([]);
  const [trailByUser, setTrailByUser] = useState<Map<string, GpsTrailPoint[]>>(
    () => new Map()
  );
  const [roleByUser, setRoleByUser] = useState<Map<string, string>>(
    () => new Map()
  );
  const [lastPositions, setLastPositions] = useState<GpsLastPosition[]>([]);
  const [establishments, setEstablishments] = useState<EstablishmentListItem[]>(
    []
  );
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [focusRequest, setFocusRequest] = useState<{
    userId: string;
    lat: number;
    lng: number;
    nonce: number;
    label: string;
  } | null>(null);

  const [assignCustomerId, setAssignCustomerId] = useState(
    () => searchParams.get("assign") || ""
  );
  const [draftPin, setDraftPin] = useState<{ lat: number; lng: number } | null>(
    null
  );
  const [latInput, setLatInput] = useState("");
  const [lngInput, setLngInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [locating, setLocating] = useState(false);
  const [bulkRunning, setBulkRunning] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<BulkProgress | null>(null);
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [focusName, setFocusName] = useState<string | null>(null);
  const sellerFocus =
    searchParams.get("vendedor") || searchParams.get("repartidor") || "";
  const focusKind = searchParams.get("repartidor")
    ? "repartidor"
    : searchParams.get("vendedor")
      ? "vendedor"
      : null;

  const canWrite =
    role === "admin" || role === "supervisor" || role === "vendor";
  const canBulk = role === "admin" || role === "supervisor";

  useEffect(() => {
    const fromUrl = searchParams.get("assign");
    if (fromUrl) setAssignCustomerId(fromUrl);
  }, [searchParams]);

  const load = useCallback(async () => {
    if (roleLoading) return;
    setLoading(true);
    setError(null);
    try {
      const scope = { role, userId };
      const [
        nextPoints,
        nextVisitRows,
        nextEstablishments,
        nextZones,
        nextTrail,
        nextLast,
      ] = await Promise.all([
        fetchFieldMapPoints(supabase, scope),
        fetchFieldVisits(supabase, scope, { limit: 300 }),
        fetchFieldEstablishmentsWithGeo(supabase, scope),
        fetchCoverageZones(supabase),
        fetchGpsTrailToday(supabase, {
          userId: sellerFocus || undefined,
        }),
        fetchGpsLastPositions(supabase, {
          userIds: sellerFocus ? [sellerFocus] : undefined,
        }),
      ]);
      let points = nextPoints;
      let visitRows = nextVisitRows;
      let listed = nextEstablishments;
      if (sellerFocus) {
        const staff = await supabase
          .from("users")
          .select("name,role")
          .eq("id", sellerFocus)
          .maybeSingle();
        const staffRole = String(staff.data?.role || focusKind || "");
        const isDriverFocus =
          focusKind === "repartidor" || staffRole === "repartidor";
        setFocusName(
          (staff.data?.name as string) ||
            (isDriverFocus ? "este repartidor" : "este vendedor")
        );

        if (isDriverFocus) {
          // Repartidor: locales de su ruta de despacho de hoy (vía pedidos).
          visitRows = [];
          const now = new Date();
          const routeDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
          const routes = await supabase
            .from("delivery_routes")
            .select("id")
            .eq("driver_user_id", sellerFocus)
            .eq("route_date", routeDate)
            .neq("status", "cancelada");
          const routeIds = (routes.data || []).map((row) => row.id as string);
          const customerIds = new Set<string>();
          if (routeIds.length) {
            const stops = await supabase
              .from("route_stops")
              .select("order_id")
              .in("route_id", routeIds);
            const orderIds = [
              ...new Set(
                (stops.data || [])
                  .map((s) => (s.order_id ? String(s.order_id) : null))
                  .filter(Boolean) as string[]
              ),
            ];
            if (orderIds.length) {
              const orders = await supabase
                .from("orders")
                .select("customer_id")
                .in("id", orderIds);
              for (const order of orders.data || []) {
                if (order.customer_id) customerIds.add(String(order.customer_id));
              }
            }
          }
          if (customerIds.size) {
            points = nextPoints.filter((point) =>
              customerIds.has(point.customerId)
            );
            listed = nextEstablishments.filter((row) => customerIds.has(row.id));
          }
        } else {
          visitRows = nextVisitRows.filter(
            (visit) => visit.seller_user_id === sellerFocus
          );
          const now = new Date();
          const routeDate = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
          const routes = await supabase
            .from("field_routes")
            .select("id")
            .eq("seller_user_id", sellerFocus)
            .eq("route_date", routeDate)
            .neq("status", "cancelada");
          const customerIds = new Set(visitRows.map((visit) => visit.customer_id));
          const routeIds = (routes.data || []).map((row) => row.id as string);
          if (routeIds.length) {
            const stops = await supabase
              .from("field_route_stops")
              .select("customer_id")
              .in("route_id", routeIds);
            for (const stop of stops.data || []) {
              customerIds.add(stop.customer_id as string);
            }
          }
          points = nextPoints.filter((point) => customerIds.has(point.customerId));
          listed = nextEstablishments.filter((row) => customerIds.has(row.id));
        }
      } else {
        setFocusName(null);
      }
      const nextVisitPins = await fetchFieldVisitCheckins(supabase, scope, {
        visits: visitRows,
      });
      setPoints(points);
      setVisits(visitRows);
      setVisitPins(nextVisitPins);
      setEstablishments(listed);
      setCoverageZones(
        nextZones.error ? [] : nextZones.data.filter((z) => z.is_active)
      );
      const nextRoles = nextTrail.error
        ? new Map<string, string>()
        : new Map(nextTrail.roleByUser);
      for (const pos of nextLast.error ? [] : nextLast.data) {
        if (pos.userRole) nextRoles.set(pos.userId, pos.userRole);
      }
      setTrailByUser(
        nextTrail.error ? new Map() : groupTrailByUser(nextTrail.data)
      );
      setRoleByUser(nextRoles);
      setLastPositions(
        nextLast.error ? [] : filterLivePositions(nextLast.data)
      );
      setSchemaMissing(false);
      setSelectedId((prev) =>
        prev && points.some((p) => p.locationId === prev) ? prev : null
      );
    } catch (e: unknown) {
      const err = e as { message?: string };
      if (isLogisticsSchemaMissing(err)) {
        setSchemaMissing(true);
        setPoints([]);
        setVisitPins([]);
        setVisits([]);
        setEstablishments([]);
        setCoverageZones([]);
        setTrailByUser(new Map());
        setRoleByUser(new Map());
        setLastPositions([]);
      } else {
        setError(err.message || "No se pudieron cargar ubicaciones");
      }
    } finally {
      setLoading(false);
    }
  }, [supabase, role, userId, roleLoading, sellerFocus, focusKind]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (roleLoading) return;
    const tick = window.setInterval(() => {
      void (async () => {
        const [trail, last] = await Promise.all([
          fetchGpsTrailToday(supabase, {
            userId: sellerFocus || undefined,
          }),
          fetchGpsLastPositions(supabase, {
            userIds: sellerFocus ? [sellerFocus] : undefined,
          }),
        ]);
        if (!trail.error) {
          setTrailByUser(groupTrailByUser(trail.data));
          const nextRoles = new Map(trail.roleByUser);
          if (!last.error) {
            for (const pos of last.data) {
              if (pos.userRole) nextRoles.set(pos.userId, pos.userRole);
            }
          }
          setRoleByUser(nextRoles);
        }
        if (!last.error) setLastPositions(filterLivePositions(last.data));
      })();
    }, 30_000);
    return () => window.clearInterval(tick);
  }, [supabase, roleLoading, sellerFocus]);

  const withoutGeo = useMemo(
    () => establishments.filter((row) => !row.hasGeo),
    [establishments]
  );

  const tracking = Boolean(sellerFocus);
  const trailPointCount = useMemo(
    () =>
      [...trailByUser.values()].reduce((sum, pts) => sum + pts.length, 0),
    [trailByUser]
  );
  const livePos = lastPositions[0] ?? null;
  const signalAge = formatSignalAge(livePos?.recordedAt);
  const liveVendors = useMemo(
    () => lastPositions.filter((p) => p.userRole === "vendor"),
    [lastPositions]
  );
  const liveDrivers = useMemo(
    () => lastPositions.filter((p) => p.userRole === "repartidor"),
    [lastPositions]
  );
  const liveOther = useMemo(
    () =>
      lastPositions.filter(
        (p) => p.userRole !== "vendor" && p.userRole !== "repartidor"
      ),
    [lastPositions]
  );

  const assignOptions = useMemo(() => {
    const selected = establishments.find((row) => row.id === assignCustomerId);
    if (selected && selected.hasGeo) {
      return [selected, ...withoutGeo.filter((row) => row.id !== selected.id)];
    }
    return withoutGeo;
  }, [establishments, withoutGeo, assignCustomerId]);

  const applyDraft = useCallback((lat: number, lng: number) => {
    if (!isValidMapCoord(lat, lng)) {
      setSaveError("Coordenadas inválidas");
      return;
    }
    setDraftPin({ lat, lng });
    setLatInput(lat.toFixed(6));
    setLngInput(lng.toFixed(6));
    setSaveError(null);
    setSaveMessage(null);
  }, []);

  const handleMapClick = useCallback(
    (lat: number, lng: number) => {
      if (!canWrite || !assignCustomerId) return;
      applyDraft(lat, lng);
    },
    [canWrite, assignCustomerId, applyDraft]
  );

  const locateMe = async () => {
    setLocating(true);
    setSaveError(null);
    try {
      const pos = await readBrowserPosition();
      applyDraft(pos.lat, pos.lng);
    } catch (e: unknown) {
      const err = e as { message?: string };
      setSaveError(err.message || "No se pudo leer tu GPS");
    } finally {
      setLocating(false);
    }
  };

  const applyManualCoords = () => {
    const lat = Number(latInput);
    const lng = Number(lngInput);
    applyDraft(lat, lng);
  };

  const saveLocation = async () => {
    if (!assignCustomerId || !draftPin) {
      setSaveError("Elige un local y fija un pin en el mapa");
      return;
    }
    const selected = establishments.find((row) => row.id === assignCustomerId);
    setSaving(true);
    setSaveError(null);
    setSaveMessage(null);
    try {
      const existing = await fetchCustomerLocations(supabase, assignCustomerId);
      const primary =
        existing.find((loc) => loc.is_primary) ?? existing[0] ?? null;
      await upsertCustomerLocation(supabase, {
        id: primary?.id,
        customer_id: assignCustomerId,
        label: primary?.label || "Principal",
        address: selected?.address ?? primary?.address ?? null,
        city: selected?.city ?? primary?.city ?? null,
        reference_note: encodeGeoPrecisionNote("street"),
        lat: draftPin.lat,
        lng: draftPin.lng,
        is_primary: true,
      });
      setSaveMessage("Ubicación guardada");
      setDraftPin(null);
      setAssignCustomerId("");
      setLatInput("");
      setLngInput("");
      await load();
    } catch (e: unknown) {
      const err = e as { message?: string };
      setSaveError(err.message || "No se pudo guardar la ubicación");
    } finally {
      setSaving(false);
    }
  };

  const deleteSelectedGps = async (point: FieldMapPoint) => {
    if (!canWrite) return;
    const ok = window.confirm(
      `¿Eliminar el GPS de «${point.customerName}»? El local quedará sin coordenadas.`
    );
    if (!ok) return;
    setDeleting(true);
    setSaveError(null);
    setSaveMessage(null);
    try {
      await deleteCustomerLocation(supabase, point.locationId);
      setSaveMessage(`GPS eliminado: ${point.customerName}`);
      setSelectedId(null);
      await load();
    } catch (e: unknown) {
      const err = e as { message?: string };
      setSaveError(err.message || "No se pudo eliminar el GPS");
    } finally {
      setDeleting(false);
    }
  };

  const sleep = (ms: number) =>
    new Promise<void>((resolve) => {
      window.setTimeout(resolve, ms);
    });

  const registerAllFromAddresses = async () => {
    if (!canBulk || bulkRunning) return;
    const pending = withoutGeo.filter(
      (row) => (row.address || row.zone || row.city || "").trim().length > 0
    );
    if (pending.length === 0) {
      setSaveError("No hay locales sin GPS con dirección para geocodificar");
      return;
    }

    const confirmed = window.confirm(
      `Se geocodificarán ${pending.length} establecimientos por su dirección (OpenStreetMap). Puede tardar ~${Math.ceil(pending.length * 1.2)} s. ¿Continuar?`
    );
    if (!confirmed) return;

    setBulkRunning(true);
    setSaveError(null);
    setSaveMessage(null);
    setDraftPin(null);
    setAssignCustomerId("");
    let ok = 0;
    let failed = 0;

    try {
      for (let i = 0; i < pending.length; i += 1) {
        const row = pending[i];
        setBulkProgress({
          done: i,
          total: pending.length,
          ok,
          failed,
          current: row.name,
        });

        try {
          const response = await fetch("/api/logistica/geocode", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              address: row.address,
              zone: row.zone,
              city: row.city,
              name: row.name,
              customerId: row.id,
            }),
          });
          const payload = (await response.json()) as {
            lat?: number;
            lng?: number;
            precision?: GeoPrecision;
            message?: string;
          };
          if (!response.ok || payload.lat == null || payload.lng == null) {
            failed += 1;
          } else {
            const precision: GeoPrecision =
              payload.precision === "street" ||
              payload.precision === "zone" ||
              payload.precision === "city"
                ? payload.precision
                : "zone";
            await upsertCustomerLocation(supabase, {
              customer_id: row.id,
              label: "Principal",
              address: row.address ?? null,
              city: row.city ?? row.zone ?? null,
              reference_note: encodeGeoPrecisionNote(precision),
              lat: payload.lat,
              lng: payload.lng,
              is_primary: true,
            });
            ok += 1;
          }
        } catch {
          failed += 1;
        }

        setBulkProgress({
          done: i + 1,
          total: pending.length,
          ok,
          failed,
          current: row.name,
        });

        // Cada local puede hacer hasta 3 búsquedas; margen entre locales.
        if (i < pending.length - 1) await sleep(400);
      }

      setSaveMessage(
        `Registro masivo: ${ok} ubicados, ${failed} sin coincidencia.`
      );
      await load();
    } finally {
      setBulkRunning(false);
      setBulkProgress(null);
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--logistica-accent)]">
          {tracking ? "Seguimiento · misma capa viva" : "Campo · OpenStreetMap"}
        </p>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            {tracking ? (
              <Link
                href="/logistica/vendedores"
                className="mb-2 inline-flex items-center gap-1.5 text-xs font-medium text-[var(--logistica-muted)] hover:text-[var(--logistica-ink)]"
              >
                <ArrowLeft className="size-3.5" />
                Personal
              </Link>
            ) : null}
            <h1 className="font-heading text-2xl font-bold tracking-tight sm:text-3xl">
              {tracking
                ? `Seguimiento · ${focusName || (focusKind === "repartidor" ? "repartidor" : "vendedor")}`
                : "Mapa en vivo"}
            </h1>
            <p className="mt-1 text-sm text-[var(--logistica-muted)]">
              {tracking
                ? "Traza GPS de hoy y posición actual. Misma capa que el mapa en vivo."
                : "Personal en vivo: vendedor rojo (V), repartidor azul (R). Toca un nombre en «En vivo ahora» para ir a su ubicación."}
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            {canBulk && !tracking ? (
              <button
                type="button"
                disabled={bulkRunning || withoutGeo.length === 0}
                onClick={() => void registerAllFromAddresses()}
                className="inline-flex items-center gap-2 rounded-md bg-[var(--logistica-cta)] px-3 py-2 text-sm font-semibold text-[var(--logistica-on-cta)] disabled:opacity-50"
              >
                {bulkRunning ? (
                  <Loader2 className="size-4 animate-spin" />
                ) : (
                  <Sparkles className="size-4" />
                )}
                Registrar todos
              </button>
            ) : null}
            {tracking ? (
              <Link
                href="/logistica/mapa"
                className="inline-flex items-center gap-2 rounded-md border border-[var(--logistica-line)] px-3 py-2 text-sm font-medium"
              >
                Ver mapa completo
              </Link>
            ) : null}
            <button
              type="button"
              onClick={() => void load()}
              disabled={bulkRunning}
              className="inline-flex items-center gap-2 rounded-md border border-[var(--logistica-line)] px-3 py-2 text-sm font-medium disabled:opacity-50"
            >
              <RefreshCw className="size-4" />
              Actualizar
            </button>
          </div>
        </div>
      </header>

      {error ? <FieldError message={error} /> : null}

      {(loading && lastPositions.length === 0 && points.length === 0) ||
      roleLoading ? (
        <FieldLoading label="Consultando ubicaciones…" />
      ) : schemaMissing ? (
        <FieldEmpty
          title="Ubicaciones no disponibles"
          description="`customer_locations` no está accesible en este entorno."
        />
      ) : (
        <div className="grid gap-5 lg:grid-cols-12">
          <div className="lg:col-span-8">
            <FieldMapBoard
              points={points}
              visitPins={visitPins}
              visits={visits}
              coverageZones={coverageZones}
              trailByUser={trailByUser}
              lastPositions={lastPositions}
              roleByUser={roleByUser}
              focusTarget={focusRequest}
              selectedId={selectedId}
              onSelect={setSelectedId}
              pickMode={Boolean(canWrite && assignCustomerId && !tracking)}
              draftPin={draftPin}
              onMapClick={handleMapClick}
              onClearDraft={() => {
                setDraftPin(null);
                setLatInput("");
                setLngInput("");
              }}
              onDeleteSelected={
                canWrite && !tracking ? deleteSelectedGps : undefined
              }
              onAssignSelected={
                canWrite && !tracking
                  ? (point) => {
                      setAssignCustomerId(point.customerId);
                      setDraftPin({ lat: point.lat, lng: point.lng });
                      setLatInput(point.lat.toFixed(6));
                      setLngInput(point.lng.toFixed(6));
                      setSaveMessage(null);
                      setSaveError(null);
                    }
                  : undefined
              }
              deleting={deleting}
              showList={false}
              filterMode="full"
              trackingMode={tracking}
              heightClassName="h-[360px] sm:h-[480px]"
            />
            <p className="mt-2 text-xs text-[var(--logistica-muted)]">
              Pins con pedido reciente en ámbar; altas nuevas en verde. Clic en
              un pin para ver ficha y fotos. Cartera completa:{" "}
              <Link
                href="/logistica/establecimientos"
                className="font-semibold text-[var(--logistica-primary)] underline-offset-2 hover:underline"
              >
                Establecimientos
              </Link>
              .
            </p>
          </div>

          <aside className="space-y-4 lg:col-span-4">
            <StaffBreaksPanel
              userId={tracking ? sellerFocus : undefined}
              onSelectUser={(uid) => {
                const pos = lastPositions.find((p) => p.userId === uid);
                if (!pos) return;
                setFocusRequest({
                  userId: pos.userId,
                  lat: pos.lat,
                  lng: pos.lng,
                  nonce: Date.now(),
                  label: `Última ubicación de ${pos.userName || "Personal"} (en receso)`,
                });
              }}
            />
            {!tracking ? <FieldMapLegend compact /> : null}
            {tracking ? (
              <div className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4">
                <div className="flex items-center gap-2">
                  <Radio
                    className={`size-4 ${
                      livePos
                        ? "text-[var(--logistica-cta)]"
                        : "text-[var(--logistica-muted)]"
                    }`}
                  />
                  <h2 className="font-heading text-base font-semibold">
                    Señal en vivo
                  </h2>
                </div>
                <dl className="mt-3 space-y-2.5 text-sm">
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-[var(--logistica-muted)]">Última señal</dt>
                    <dd className="font-medium text-[var(--logistica-ink)]">
                      {signalAge}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-[var(--logistica-muted)]">
                      Puntos de traza hoy
                    </dt>
                    <dd className="font-heading text-lg font-semibold">
                      {trailPointCount}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-[var(--logistica-muted)]">Visitas hoy</dt>
                    <dd className="font-heading text-lg font-semibold">
                      {visits.length}
                    </dd>
                  </div>
                  <div className="flex items-baseline justify-between gap-3">
                    <dt className="text-[var(--logistica-muted)]">Locales en ruta</dt>
                    <dd className="font-heading text-lg font-semibold">
                      {points.length}
                    </dd>
                  </div>
                  {livePos?.accuracyM != null ? (
                    <div className="flex items-baseline justify-between gap-3">
                      <dt className="text-[var(--logistica-muted)]">Precisión</dt>
                      <dd className="text-[var(--logistica-ink)]">
                        ±{Math.round(livePos.accuracyM)} m
                      </dd>
                    </div>
                  ) : null}
                </dl>
                <p className="mt-3 text-[11px] text-[var(--logistica-faint)]">
                  Actualización automática cada 30 s · fuente app de campo
                  (opt-in).
                </p>
              </div>
            ) : (
              <div className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4">
                <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--logistica-muted)]">
                  Resumen
                </p>
                <dl className="mt-3 grid grid-cols-2 gap-3 text-sm">
                  <div>
                    <dt className="text-[var(--logistica-muted)]">Con GPS</dt>
                    <dd className="font-heading text-xl font-semibold">
                      {points.length}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--logistica-muted)]">Sin GPS</dt>
                    <dd className="font-heading text-xl font-semibold">
                      {withoutGeo.length}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--logistica-muted)]">Vendedores</dt>
                    <dd className="font-heading text-xl font-semibold text-[#C90012]">
                      {liveVendors.length}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--logistica-muted)]">Repartidores</dt>
                    <dd className="font-heading text-xl font-semibold text-[#0B3A66]">
                      {liveDrivers.length}
                    </dd>
                  </div>
                  <div className="col-span-2">
                    <dt className="text-[var(--logistica-muted)]">
                      Check-ins de visita
                    </dt>
                    <dd className="font-heading text-xl font-semibold">
                      {visitPins.length}
                    </dd>
                  </div>
                </dl>

                {lastPositions.length > 0 ? (
                  <div className="mt-4 space-y-2">
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--logistica-muted)]">
                      En vivo ahora
                    </p>
                    <ul className="space-y-1.5">
                      {[...liveVendors, ...liveDrivers, ...liveOther].map((pos) => {
                        const style = gpsRoleStyle(pos.userRole);
                        const roleName = gpsRoleLabel(pos.userRole);
                        const age = formatSignalAge(pos.recordedAt);
                        const active = focusRequest?.userId === pos.userId;
                        return (
                          <li key={pos.userId}>
                            <button
                              type="button"
                              onClick={() =>
                                setFocusRequest({
                                  userId: pos.userId,
                                  lat: pos.lat,
                                  lng: pos.lng,
                                  nonce: Date.now(),
                                  label: `${pos.userName || "Sin nombre"} · ${roleName} · ${age}`,
                                })
                              }
                              className={`flex w-full items-center gap-2 rounded-md border px-2.5 py-2 text-left transition-colors hover:bg-[var(--logistica-subtle)] ${
                                active
                                  ? "bg-[var(--logistica-subtle)]"
                                  : "border-[var(--logistica-line)]"
                              }`}
                              style={
                                active
                                  ? { borderColor: style.marker }
                                  : undefined
                              }
                            >
                              <span
                                aria-hidden
                                className="inline-flex size-6 shrink-0 items-center justify-center rounded-full text-[10px] font-extrabold text-white"
                                style={{ background: style.marker }}
                              >
                                {style.letter}
                              </span>
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-xs font-semibold text-[var(--logistica-ink)]">
                                  {pos.userName || "Sin nombre"}
                                </span>
                                <span className="block text-[11px] text-[var(--logistica-muted)]">
                                  {roleName} · {age}
                                </span>
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                ) : (
                  <p className="mt-3 text-xs text-[var(--logistica-muted)]">
                    Nadie en vivo. En la app del vendedor o del repartidor hay
                    que dejar «Compartir ubicación» activo. Solo cuenta la
                    señal de los últimos 15 minutos.
                  </p>
                )}
                {bulkProgress ? (
                  <div className="mt-3 space-y-1.5">
                    <p className="text-xs text-[var(--logistica-muted)]">
                      Geocodificando {bulkProgress.done}/{bulkProgress.total}:{" "}
                      <span className="font-medium text-[var(--logistica-ink)]">
                        {bulkProgress.current}
                      </span>
                    </p>
                    <div className="h-1.5 overflow-hidden rounded-full bg-[var(--logistica-subtle)]">
                      <div
                        className="h-full bg-[var(--logistica-cta)] transition-all"
                        style={{
                          width: `${Math.round(
                            (bulkProgress.done /
                              Math.max(bulkProgress.total, 1)) *
                              100
                          )}%`,
                        }}
                      />
                    </div>
                    <p className="text-[11px] text-[var(--logistica-faint)]">
                      OK {bulkProgress.ok} · fallidos {bulkProgress.failed}
                    </p>
                  </div>
                ) : canBulk && withoutGeo.length > 0 ? (
                  <p className="mt-3 text-xs text-[var(--logistica-muted)]">
                    Usa «Registrar todos» para ubicar los {withoutGeo.length}{" "}
                    locales sin GPS a partir de su dirección.
                  </p>
                ) : null}
              </div>
            )}

            {canWrite && !tracking ? (
              <details
                className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4"
                open={Boolean(assignCustomerId)}
              >
                <summary className="cursor-pointer list-none">
                  <div className="flex items-center gap-2">
                    <Crosshair className="size-4 text-[var(--logistica-red)]" />
                    <h2 className="font-heading text-base font-semibold">
                      Herramienta · ubicar locales
                    </h2>
                  </div>
                  <p className="mt-1 text-xs text-[var(--logistica-muted)]">
                    Solo para admin: poner o corregir el GPS de un establecimiento
                    en el mapa. No es el seguimiento del vendedor/repartidor.
                  </p>
                </summary>

                <label className="mt-4 block space-y-1.5">
                  <span className="text-xs font-semibold text-[var(--logistica-muted)]">
                    Establecimiento
                  </span>
                  <select
                    value={assignCustomerId}
                    onChange={(e) => {
                      setAssignCustomerId(e.target.value);
                      setSaveMessage(null);
                      setSaveError(null);
                    }}
                    className="w-full rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-canvas)] px-3 py-2 text-sm outline-none focus:border-[var(--logistica-primary)]"
                  >
                    <option value="">Seleccionar…</option>
                    {assignOptions.slice(0, 300).map((row) => (
                      <option key={row.id} value={row.id}>
                        {row.name}
                        {row.city ? ` · ${row.city}` : ""}
                        {row.hasGeo ? " · (actualizar)" : ""}
                      </option>
                    ))}
                    {assignOptions.length === 0 ? (
                      <option value="" disabled>
                        Todos tienen GPS o no hay locales
                      </option>
                    ) : null}
                  </select>
                </label>

                <div className="mt-3 grid grid-cols-2 gap-2">
                  <label className="space-y-1">
                    <span className="text-[11px] font-semibold text-[var(--logistica-muted)]">
                      Lat
                    </span>
                    <input
                      value={latInput}
                      onChange={(e) => setLatInput(e.target.value)}
                      inputMode="decimal"
                      placeholder="-12.0221"
                      className="w-full rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-canvas)] px-2.5 py-2 font-mono text-xs outline-none focus:border-[var(--logistica-primary)]"
                    />
                  </label>
                  <label className="space-y-1">
                    <span className="text-[11px] font-semibold text-[var(--logistica-muted)]">
                      Lng
                    </span>
                    <input
                      value={lngInput}
                      onChange={(e) => setLngInput(e.target.value)}
                      inputMode="decimal"
                      placeholder="-77.0137"
                      className="w-full rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-canvas)] px-2.5 py-2 font-mono text-xs outline-none focus:border-[var(--logistica-primary)]"
                    />
                  </label>
                </div>

                <div className="mt-3 flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={applyManualCoords}
                    disabled={!assignCustomerId}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[var(--logistica-line)] px-2.5 py-2 text-xs font-semibold disabled:opacity-50"
                  >
                    <MapPin className="size-3.5" />
                    Usar coords
                  </button>
                  <button
                    type="button"
                    onClick={() => void locateMe()}
                    disabled={!assignCustomerId || locating}
                    className="inline-flex items-center gap-1.5 rounded-md border border-[var(--logistica-line)] px-2.5 py-2 text-xs font-semibold disabled:opacity-50"
                  >
                    {locating ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Navigation className="size-3.5" />
                    )}
                    Mi ubicación
                  </button>
                  <button
                    type="button"
                    onClick={() => void saveLocation()}
                    disabled={!assignCustomerId || !draftPin || saving}
                    className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-md bg-[var(--logistica-cta)] px-2.5 py-2 text-xs font-semibold text-[var(--logistica-on-cta)] disabled:opacity-50"
                  >
                    {saving ? (
                      <Loader2 className="size-3.5 animate-spin" />
                    ) : (
                      <Save className="size-3.5" />
                    )}
                    Guardar GPS
                  </button>
                </div>

                {assignCustomerId && !draftPin ? (
                  <p className="mt-3 text-xs text-[var(--logistica-muted)]">
                    Con el local elegido, haz clic en el mapa para colocar el pin.
                  </p>
                ) : null}
                {saveError ? (
                  <p className="mt-3 text-xs font-medium text-[var(--logistica-error)]">
                    {saveError}
                  </p>
                ) : null}
                {saveMessage ? (
                  <p className="mt-3 text-xs font-medium text-[var(--logistica-success)]">
                    {saveMessage}
                  </p>
                ) : null}
              </details>
            ) : null}
          </aside>
        </div>
      )}
    </div>
  );
}

export default function LogisticaMapaPage() {
  return (
    <Suspense fallback={<FieldLoading label="Cargando mapa…" />}>
      <LogisticaMapaContent />
    </Suspense>
  );
}
