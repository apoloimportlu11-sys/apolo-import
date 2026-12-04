"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { RefreshCw } from "lucide-react";
import { createBrowserSupabase } from "@/lib/supabase-client";
import { useAdminRole } from "@/hooks/use-admin-role";
import FieldMapBoard from "@/components/logistica/FieldMapBoard";
import {
  FieldEmpty,
  FieldError,
  FieldLoading,
} from "@/components/logistica/FieldState";
import {
  fetchFieldMapPoints,
  isLogisticsSchemaMissing,
  type FieldMapPoint,
} from "@/lib/logistics/field-read";

export default function LogisticaMapaPage() {
  const supabase = useMemo(() => createBrowserSupabase(), []);
  const { role, userId, loading: roleLoading } = useAdminRole();
  const [points, setPoints] = useState<FieldMapPoint[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [schemaMissing, setSchemaMissing] = useState(false);

  const load = useCallback(async () => {
    if (roleLoading) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchFieldMapPoints(supabase, { role, userId });
      setPoints(data);
      setSchemaMissing(false);
    } catch (e: unknown) {
      const err = e as { message?: string };
      if (isLogisticsSchemaMissing(err)) {
        setSchemaMissing(true);
        setPoints([]);
      } else {
        setError(err.message || "No se pudieron cargar ubicaciones");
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
          Lectura · customer_locations
        </p>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-heading text-2xl font-bold tracking-tight sm:text-3xl">
              Mapa
            </h1>
            <p className="mt-1 text-sm text-[var(--logistica-muted)]">
              Solo ubicaciones con latitud y longitud válidas. Sin coordenadas
              inventadas.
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

      {error ? <FieldError message={error} /> : null}

      {loading || roleLoading ? (
        <FieldLoading label="Consultando ubicaciones…" />
      ) : schemaMissing ? (
        <FieldEmpty
          title="Ubicaciones no disponibles"
          description="`customer_locations` no está accesible en este entorno."
        />
      ) : points.length === 0 ? (
        <FieldEmpty
          title="Sin coordenadas para mapear"
          description={
            role === "vendor"
              ? "Tu cartera no tiene locales con GPS válido, o aún no tienes asignaciones."
              : "Hay establecimientos, pero ninguno tiene lat/lng válidos en `customer_locations`."
          }
        />
      ) : (
        <FieldMapBoard points={points} />
      )}
    </div>
  );
}
