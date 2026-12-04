"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { ExternalLink, RefreshCw } from "lucide-react";
import { createBrowserSupabase } from "@/lib/supabase-client";
import { useAdminRole } from "@/hooks/use-admin-role";
import {
  FieldEmpty,
  FieldError,
  FieldLoading,
} from "@/components/logistica/FieldState";
import {
  VISIT_OUTCOME_LABELS,
  fetchFieldVisits,
  isLogisticsSchemaMissing,
  mapsUrl,
  type SalesVisit,
} from "@/lib/logistics/field-read";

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

export default function LogisticaVisitasPage() {
  const supabase = useMemo(() => createBrowserSupabase(), []);
  const { role, userId, loading: roleLoading } = useAdminRole();
  const [visits, setVisits] = useState<SalesVisit[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [schemaMissing, setSchemaMissing] = useState(false);

  const load = useCallback(async () => {
    if (roleLoading) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchFieldVisits(supabase, { role, userId }, { limit: 200 });
      setVisits(data);
      setSchemaMissing(false);
    } catch (e: unknown) {
      const err = e as { message?: string };
      if (isLogisticsSchemaMissing(err) || /sales_visits/i.test(err.message || "")) {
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

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <header className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--logistica-accent)]">
          Lectura · sales_visits
        </p>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-heading text-2xl font-bold tracking-tight sm:text-3xl">
              Visitas
            </h1>
            <p className="mt-1 text-sm text-[var(--logistica-muted)]">
              Historial real. Solo lectura; el alta sigue en administración o en
              fases posteriores.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-2 rounded-xl border border-[var(--logistica-line)] px-3 py-2 text-sm font-medium"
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
          description={
            role === "vendor"
              ? "No hay visitas asociadas a tu usuario. Cuando existan check-ins, aparecerán aquí."
              : "No hay filas en `sales_visits` para mostrar."
          }
        />
      ) : (
        <ul className="space-y-3">
          {visits.map((visit) => {
            const hasGeo =
              typeof visit.checkin_lat === "number" &&
              typeof visit.checkin_lng === "number" &&
              Number.isFinite(visit.checkin_lat) &&
              Number.isFinite(visit.checkin_lng);
            return (
              <li
                key={visit.id}
                className="rounded-2xl border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4"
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
                  <span className="rounded-full bg-[var(--logistica-accent-soft)] px-2.5 py-1 text-[11px] font-semibold text-[var(--logistica-accent)]">
                    {VISIT_OUTCOME_LABELS[visit.outcome] || visit.outcome}
                  </span>
                </div>
                {visit.notes ? (
                  <p className="mt-2 text-sm text-[var(--logistica-muted)]">
                    {visit.notes}
                  </p>
                ) : null}
                {hasGeo ? (
                  <a
                    href={mapsUrl(visit.checkin_lat!, visit.checkin_lng!)}
                    target="_blank"
                    rel="noreferrer"
                    className="mt-3 inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--logistica-accent)] underline-offset-2 hover:underline"
                  >
                    Ver check-in GPS
                    <ExternalLink className="size-3" />
                  </a>
                ) : (
                  <p className="mt-3 text-xs text-[var(--logistica-faint)]">
                    Sin coordenadas de check-in
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}
