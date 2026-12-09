"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  CheckCircle2,
  ExternalLink,
  LogOut,
  RefreshCw,
  XCircle,
} from "lucide-react";
import { toast } from "sonner";
import { createBrowserSupabase } from "@/lib/supabase-client";
import { useAdminRole } from "@/hooks/use-admin-role";
import {
  FieldEmpty,
  FieldError,
  FieldLoading,
} from "@/components/logistica/FieldState";
import VisitEvidencePanel from "@/components/logistica/VisitEvidencePanel";
import {
  VISIT_OUTCOME_LABELS,
  fetchFieldVisits,
  isLogisticsSchemaMissing,
  mapsUrl,
  type SalesVisit,
} from "@/lib/logistics/field-read";
import { readBrowserPosition } from "@/lib/logistics/customers";
import {
  VISIT_VALIDATION_LABELS,
  attachPresenceToVisits,
  checkoutSalesVisit,
  validateSalesVisit,
} from "@/lib/logistics/visit-ops";
import {
  presenceBadgeClass,
  type VisitPresenceStatus,
} from "@/lib/logistics/visit-presence";
import { isLogisticsRole } from "@/lib/logistics-access";

type VisitListRow = SalesVisit & {
  presenceStatus?: VisitPresenceStatus;
  presenceLabel?: string;
  distanceMeters?: number | null;
};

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

function LogisticaVisitasContent() {
  const supabase = useMemo(() => createBrowserSupabase(), []);
  const { role, userId, loading: roleLoading } = useAdminRole();
  const canOperate = isLogisticsRole(role);

  const [visits, setVisits] = useState<VisitListRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [schemaMissing, setSchemaMissing] = useState(false);

  const load = useCallback(async () => {
    if (roleLoading) return;
    setLoading(true);
    setError(null);
    try {
      const visitRows = await fetchFieldVisits(
        supabase,
        { role, userId },
        { limit: 200 }
      );
      const withPresence = await attachPresenceToVisits(supabase, visitRows);
      setVisits(withPresence);
      setSchemaMissing(false);
    } catch (e: unknown) {
      const err = e as { message?: string };
      if (
        isLogisticsSchemaMissing(err) ||
        /sales_visits/i.test(err.message || "")
      ) {
        setSchemaMissing(true);
        setVisits([]);
      } else {
        setError(err.message || "No se pudieron cargar las visitas");
      }
    } finally {
      setLoading(false);
    }
  }, [supabase, role, userId, roleLoading]);

  useEffect(() => {
    void load();
  }, [load]);

  function canSuperviseVisit(visit: SalesVisit) {
    if (!canOperate || !userId) return false;
    if (role === "admin" || role === "supervisor") return true;
    return visit.seller_user_id === userId;
  }

  function canValidate(_visit: SalesVisit) {
    if (!userId) return false;
    return role === "admin" || role === "supervisor";
  }

  async function handleCheckout(visit: SalesVisit) {
    if (!canSuperviseVisit(visit)) return;
    setSaving(true);
    try {
      let lat: number | null = null;
      let lng: number | null = null;
      try {
        const pos = await readBrowserPosition();
        lat = pos.lat;
        lng = pos.lng;
      } catch {
        /* GPS opcional en checkout */
      }
      await checkoutSalesVisit(supabase, visit.id, { lat, lng });
      toast.success("Checkout registrado");
      await load();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "No se pudo hacer checkout");
    } finally {
      setSaving(false);
    }
  }

  async function handleValidate(
    visit: SalesVisit,
    status: "aprobada" | "rechazada"
  ) {
    if (!userId || !canValidate(visit)) return;
    setSaving(true);
    try {
      await validateSalesVisit(supabase, visit.id, {
        status,
        validatedBy: userId,
        notes: status === "rechazada" ? "Rechazada por supervisor" : null,
      });
      toast.success(status === "aprobada" ? "Visita aprobada" : "Visita rechazada");
      await load();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "No se pudo validar");
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <header className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--logistica-accent)]">
          Monitoreo · sales_visits
        </p>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-heading text-2xl font-bold tracking-tight sm:text-3xl">
              Visitas
            </h1>
            <p className="mt-1 text-sm text-[var(--logistica-muted)]">
              Supervisión: checkout, evidencias y validación. El check-in de
              calle se registra en la app móvil.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-2 rounded-md border border-[var(--logistica-line)] px-3 py-2 text-sm font-medium"
          >
            <RefreshCw className="size-4" />
            Actualizar
          </button>
        </div>
      </header>

      {!loading && !error && !schemaMissing ? (
        <p className="text-xs text-[var(--logistica-muted)]">
          {visits.length} visitas recientes
          {role === "vendor" ? " · filtradas a tu usuario" : ""}
        </p>
      ) : null}

      {error ? <FieldError message={error} /> : null}

      {loading || roleLoading ? (
        <FieldLoading label="Consultando visitas…" />
      ) : schemaMissing ? (
        <FieldEmpty
          title="Tabla de visitas no disponible"
          description="`sales_visits` no está accesible en este entorno."
        />
      ) : visits.length === 0 ? (
        <FieldEmpty
          title="Sin visitas registradas"
          description="Cuando el vendedor registre visitas en el móvil, aparecen aquí para validar."
        />
      ) : (
        <ul className="space-y-3">
          {visits.map((visit) => {
            const hasGeo =
              typeof visit.checkin_lat === "number" &&
              typeof visit.checkin_lng === "number" &&
              Number.isFinite(visit.checkin_lat) &&
              Number.isFinite(visit.checkin_lng);
            const supervise = canSuperviseVisit(visit);
            return (
              <li
                key={visit.id}
                className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4"
              >
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="font-semibold text-[var(--logistica-ink)]">
                      {visit.customer?.name || "Establecimiento"}
                    </p>
                    <p className="text-sm text-[var(--logistica-muted)]">
                      {formatWhen(visit.visited_at)}
                      {visit.seller?.name ? ` · ${visit.seller.name}` : ""}
                    </p>
                  </div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full bg-[var(--logistica-accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--logistica-accent)]">
                      {VISIT_OUTCOME_LABELS[visit.outcome] || visit.outcome}
                    </span>
                    {visit.validation_status ? (
                      <span
                        className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${
                          visit.validation_status === "aprobada"
                            ? "bg-emerald-100 text-emerald-800"
                            : visit.validation_status === "rechazada"
                              ? "bg-red-100 text-red-800"
                              : "bg-[var(--logistica-canvas)] text-[var(--logistica-muted)]"
                        }`}
                      >
                        {VISIT_VALIDATION_LABELS[visit.validation_status]}
                      </span>
                    ) : null}
                    {visit.presenceStatus && visit.presenceLabel ? (
                      <span
                        className={`rounded-full px-2.5 py-1 text-[11px] font-semibold ${presenceBadgeClass(visit.presenceStatus)}`}
                      >
                        {visit.presenceLabel}
                        {visit.distanceMeters != null
                          ? ` · ${visit.distanceMeters} m`
                          : ""}
                      </span>
                    ) : null}
                    <Link
                      href={`/logistica/visitas/${visit.id}`}
                      className="text-xs font-semibold text-[var(--logistica-red)] hover:underline"
                    >
                      Ver ficha
                    </Link>
                  </div>
                </div>
                {visit.notes ? (
                  <p className="mt-2 text-sm text-[var(--logistica-muted)]">
                    {visit.notes}
                  </p>
                ) : null}
                <div className="mt-3 flex flex-wrap items-center gap-3 text-xs">
                  {hasGeo ? (
                    <a
                      href={mapsUrl(visit.checkin_lat!, visit.checkin_lng!)}
                      target="_blank"
                      rel="noreferrer"
                      className="inline-flex items-center gap-1.5 font-semibold text-[var(--logistica-accent)] underline-offset-2 hover:underline"
                    >
                      Check-in GPS
                      <ExternalLink className="size-3" />
                    </a>
                  ) : (
                    <span className="text-[var(--logistica-faint)]">Sin check-in GPS</span>
                  )}
                  {visit.checkout_at ? (
                    <span className="text-[var(--logistica-muted)]">
                      Checkout {formatWhen(visit.checkout_at)}
                    </span>
                  ) : supervise ? (
                    <button
                      type="button"
                      disabled={saving}
                      onClick={() => void handleCheckout(visit)}
                      className="inline-flex items-center gap-1 rounded-md border border-[var(--logistica-line)] px-2 py-1 font-semibold"
                    >
                      <LogOut className="size-3.5" />
                      Checkout
                    </button>
                  ) : null}
                  {canValidate(visit) &&
                  (visit.validation_status || "pendiente") === "pendiente" ? (
                    <>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleValidate(visit, "aprobada")}
                        className="inline-flex items-center gap-1 rounded-md border border-emerald-300 px-2 py-1 font-semibold text-emerald-800"
                      >
                        <CheckCircle2 className="size-3.5" />
                        Aprobar
                      </button>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleValidate(visit, "rechazada")}
                        className="inline-flex items-center gap-1 rounded-md border border-red-300 px-2 py-1 font-semibold text-red-800"
                      >
                        <XCircle className="size-3.5" />
                        Rechazar
                      </button>
                    </>
                  ) : null}
                </div>
                {userId && canOperate ? (
                  <VisitEvidencePanel
                    supabase={supabase}
                    visitId={visit.id}
                    userId={userId}
                    canUpload={false}
                    evidenceCount={visit.evidence_count}
                    onChanged={() => void load()}
                  />
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

export default function LogisticaVisitasPage() {
  return (
    <Suspense fallback={<FieldLoading label="Cargando visitas…" />}>
      <LogisticaVisitasContent />
    </Suspense>
  );
}
