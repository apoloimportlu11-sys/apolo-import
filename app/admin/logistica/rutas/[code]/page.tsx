"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useParams } from "next/navigation";
import { ArrowLeft, ExternalLink, Loader2, MapPin } from "lucide-react";
import { toast } from "sonner";
import { createBrowserSupabase } from "@/lib/supabase-client";
import { useAdminRole } from "@/hooks/use-admin-role";
import {
  applySuggestedStopSequence,
  closeRoute,
  fetchRouteByCode,
  mapsUrl,
  readBrowserPosition,
  ROUTE_STATUS_LABELS,
  routeShiftBlockReason,
  startRoute,
  STOP_STATUS_LABELS,
  updateStopDelivery,
  type DeliveryRoute,
  type RouteStop,
  type StopStatus,
} from "@/lib/logistics/routes";

type RouteDetail = DeliveryRoute & { stops?: RouteStop[] };

export default function RutaDetailPage() {
  const params = useParams<{ code: string }>();
  const code = decodeURIComponent(params.code || "");
  const supabase = useMemo(() => createBrowserSupabase(), []);
  const { role, userId } = useAdminRole();

  const canManage = role === "admin" || role === "supervisor" || role === "almacen";
  const canDeliver = canManage || role === "repartidor";

  const [route, setRoute] = useState<RouteDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const data = await fetchRouteByCode(supabase, code);
      setRoute(data);
      const next: Record<string, string> = {};
      for (const stop of data?.stops || []) {
        next[stop.id] = stop.pod_notes || "";
      }
      setNotes(next);
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "No se pudo cargar la ruta");
      setRoute(null);
    } finally {
      setLoading(false);
    }
  }, [supabase, code]);

  useEffect(() => {
    void load();
  }, [load]);

  async function onStart() {
    if (!route) return;
    setBusy(true);
    try {
      await startRoute(supabase, { routeId: route.id, actorId: userId });
      toast.success("Ruta iniciada · pedidos en ruta");
      await load();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "No se pudo iniciar");
    } finally {
      setBusy(false);
    }
  }

  async function onClose() {
    if (!route) return;
    setBusy(true);
    try {
      await closeRoute(supabase, { routeId: route.id, actorId: userId });
      toast.success("Ruta cerrada");
      await load();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "No se pudo cerrar");
    } finally {
      setBusy(false);
    }
  }

  async function onSuggestSequence() {
    if (!route) return;
    setBusy(true);
    try {
      const count = await applySuggestedStopSequence(supabase, route.id);
      toast.success(`Secuencia optimizada (${count} paradas)`);
      await load();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "No se pudo sugerir secuencia");
    } finally {
      setBusy(false);
    }
  }

  async function onStopResult(stopId: string, status: Extract<StopStatus, "entregado" | "parcial" | "fallido">) {
    if (!canDeliver) return;
    setBusy(true);
    try {
      let lat: number | null = null;
      let lng: number | null = null;
      try {
        const pos = await readBrowserPosition();
        lat = pos.lat;
        lng = pos.lng;
      } catch {
        // GPS opcional
      }
      await updateStopDelivery(supabase, {
        stopId,
        status,
        podNotes: notes[stopId] || null,
        failedReason: status === "fallido" ? notes[stopId] || "Sin detalle" : null,
        checkinLat: lat,
        checkinLng: lng,
        actorId: userId,
        enforceShift: role === "repartidor",
      });
      toast.success(STOP_STATUS_LABELS[status]);
      await load();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "No se pudo actualizar la parada");
    } finally {
      setBusy(false);
    }
  }

  if (loading) {
    return (
      <div className="flex items-center justify-center gap-2 py-20 text-[var(--admin-muted)]">
        <Loader2 className="h-5 w-5 animate-spin text-[var(--admin-accent)]" />
        Cargando ruta
      </div>
    );
  }

  if (!route) {
    return (
      <div className="mx-auto max-w-lg rounded-2xl border border-[var(--admin-line)] p-8 text-center">
        <p className="text-[var(--admin-ink)]">Ruta no encontrada</p>
        <Link href="/admin/logistica/rutas" className="mt-3 inline-block text-sm text-[var(--admin-accent)]">
          Volver
        </Link>
      </div>
    );
  }

  const stops = route.stops || [];
  const shiftBlock =
    role === "repartidor" && route.status === "en_curso"
      ? routeShiftBlockReason(route)
      : null;

  return (
    <div className="mx-auto max-w-3xl space-y-6 pb-10">
      <Link
        href="/admin/logistica/rutas"
        className="inline-flex items-center gap-1.5 text-sm text-[var(--admin-muted)] hover:text-[var(--admin-ink)]"
      >
        <ArrowLeft className="h-4 w-4" />
        Rutas
      </Link>

      <div className="rounded-2xl border border-[var(--admin-line)] bg-[var(--admin-panel)] p-5">
        <p className="text-xs font-semibold uppercase tracking-widest text-[var(--admin-muted)]">
          Ruta de entrega
        </p>
        <h1 className="mt-2 font-mono text-2xl font-semibold text-[var(--admin-ink)]">{route.code}</h1>
        <p className="mt-2 text-sm text-[var(--admin-muted)]">
          {route.route_date} · {route.driver_name || "Sin repartidor"} ·{" "}
          {route.warehouse_name || "Sin almacén"} · {ROUTE_STATUS_LABELS[route.status]}
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          {canManage && route.status === "planificada" && (
            <>
              <button
                type="button"
                disabled={busy}
                onClick={() => void onSuggestSequence()}
                className="rounded-lg border border-[var(--admin-line)] px-3 py-2 text-xs font-semibold disabled:opacity-60"
              >
                Optimizar secuencia
              </button>
              <button
                type="button"
                disabled={busy}
                onClick={() => void onStart()}
                className="rounded-lg bg-[var(--admin-accent)] px-3 py-2 text-xs font-semibold text-black disabled:opacity-60"
              >
                Iniciar ruta
              </button>
            </>
          )}
          {canManage && route.status === "en_curso" && (
            <button
              type="button"
              disabled={busy}
              onClick={() => void onClose()}
              className="rounded-lg border border-[var(--admin-line)] px-3 py-2 text-xs font-semibold disabled:opacity-60"
            >
              Cerrar ruta
            </button>
          )}
        </div>
      </div>

      <div className="space-y-3">
        {stops.map((stop) => {
          const done =
            stop.status === "entregado" || stop.status === "parcial" || stop.status === "fallido";
          return (
            <article
              key={stop.id}
              className="rounded-2xl border border-[var(--admin-line)] bg-[var(--admin-panel)] p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex items-center gap-2">
                    <span className="inline-flex h-6 w-6 items-center justify-center rounded-full bg-[var(--admin-accent)]/20 text-xs font-bold text-[var(--admin-accent)]">
                      {stop.sequence}
                    </span>
                    <h2 className="font-semibold text-[var(--admin-ink)]">
                      {stop.client_name || "Cliente"}
                    </h2>
                  </div>
                  <p className="mt-1 text-sm text-[var(--admin-muted)]">
                    {stop.order_code || "Pedido"} · {stop.city || "—"} · {stop.phone || "—"}
                  </p>
                  <p className="mt-1 text-xs font-semibold uppercase text-[var(--admin-accent)]">
                    {STOP_STATUS_LABELS[stop.status]}
                  </p>
                </div>
                {stop.checkin_lat != null && stop.checkin_lng != null && (
                  <a
                    href={mapsUrl(Number(stop.checkin_lat), Number(stop.checkin_lng))}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 text-xs text-[var(--admin-accent)]"
                  >
                    Ver GPS <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>

              {!done && shiftBlock && (
                <p className="mt-3 rounded-lg border border-[var(--admin-line)] px-3 py-2 text-xs text-[var(--admin-muted)]">
                  {shiftBlock} Complétalo en la app del repartidor para registrar la entrega.
                </p>
              )}

              {!done && route.status === "en_curso" && canDeliver && !shiftBlock && (
                <div className="mt-3 space-y-2">
                  <textarea
                    className="w-full rounded-lg border border-[var(--admin-line)] bg-[var(--admin-input)] px-3 py-2 text-sm"
                    placeholder="Notas POD / motivo de fallo"
                    value={notes[stop.id] || ""}
                    onChange={(e) => setNotes((n) => ({ ...n, [stop.id]: e.target.value }))}
                  />
                  <div className="flex flex-wrap gap-2">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onStopResult(stop.id, "entregado")}
                      className="inline-flex items-center gap-1 rounded-lg bg-emerald-500/20 px-3 py-1.5 text-xs font-semibold text-emerald-300"
                    >
                      <MapPin className="h-3.5 w-3.5" />
                      Entregado
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onStopResult(stop.id, "parcial")}
                      className="rounded-lg border border-[var(--admin-line)] px-3 py-1.5 text-xs font-semibold"
                    >
                      Parcial
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => void onStopResult(stop.id, "fallido")}
                      className="rounded-lg bg-red-500/15 px-3 py-1.5 text-xs font-semibold text-red-300"
                    >
                      Fallido
                    </button>
                  </div>
                </div>
              )}

              {done && stop.pod_notes && (
                <p className="mt-3 text-sm text-[var(--admin-muted)]">{stop.pod_notes}</p>
              )}
            </article>
          );
        })}
      </div>
    </div>
  );
}
