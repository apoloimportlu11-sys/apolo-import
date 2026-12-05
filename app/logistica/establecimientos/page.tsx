"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Crosshair, ExternalLink, MapPin, RefreshCw, Search } from "lucide-react";
import { createBrowserSupabase } from "@/lib/supabase-client";
import { useAdminRole } from "@/hooks/use-admin-role";
import {
  FieldEmpty,
  FieldError,
  FieldLoading,
} from "@/components/logistica/FieldState";
import {
  fetchFieldEstablishmentsWithGeo,
  isLogisticsSchemaMissing,
  mapsUrl,
  type EstablishmentListItem,
} from "@/lib/logistics/field-read";

function EstablecimientosContent() {
  const supabase = useMemo(() => createBrowserSupabase(), []);
  const searchParams = useSearchParams();
  const { role, userId, loading: roleLoading } = useAdminRole();
  const [rows, setRows] = useState<EstablishmentListItem[]>([]);
  const [query, setQuery] = useState(() => searchParams.get("q") || "");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [schemaMissing, setSchemaMissing] = useState(false);

  useEffect(() => {
    const fromUrl = searchParams.get("q");
    if (fromUrl != null) setQuery(fromUrl);
  }, [searchParams]);

  const load = useCallback(async () => {
    if (roleLoading) return;
    setLoading(true);
    setError(null);
    try {
      const data = await fetchFieldEstablishmentsWithGeo(supabase, {
        role,
        userId,
      });
      setRows(data);
      setSchemaMissing(false);
    } catch (e: unknown) {
      const err = e as { message?: string };
      if (isLogisticsSchemaMissing(err)) {
        setSchemaMissing(true);
        setRows([]);
      } else {
        setError(err.message || "No se pudieron cargar establecimientos");
      }
    } finally {
      setLoading(false);
    }
  }, [supabase, role, userId, roleLoading]);

  useEffect(() => {
    void load();
  }, [load]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter((row) => {
      const blob = [
        row.name,
        row.contact_name,
        row.phone,
        row.email,
        row.city,
        row.zone,
        row.document_id,
        row.address,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();
      return blob.includes(q);
    });
  }, [rows, query]);

  const withGeo = filtered.filter((r) => r.hasGeo).length;

  return (
    <div className="space-y-5">
      <header className="space-y-2">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--logistica-red)]">
          Lectura · customers
        </p>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-heading text-2xl font-bold tracking-tight">
              Establecimientos
            </h1>
            <p className="mt-1 text-sm text-[var(--logistica-muted)]">
              Datos reales de customers y coordenadas de customer_locations.
            </p>
          </div>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-2 rounded border border-[var(--logistica-line)] bg-[var(--logistica-surface)] px-3 py-2 text-sm font-medium"
          >
            <RefreshCw className="size-4" />
            Actualizar
          </button>
        </div>
      </header>

      <label className="relative block">
        <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--logistica-faint)]" />
        <input
          value={query}
          onChange={(e) => setQuery(e.target.value)}
          placeholder="Buscar por nombre, ciudad, zona o documento"
          className="w-full rounded border border-[var(--logistica-line)] bg-[var(--logistica-surface)] py-2.5 pl-10 pr-3 text-sm outline-none focus:border-[var(--logistica-primary)] focus:ring-1 focus:ring-[var(--logistica-primary)]"
        />
      </label>

      {!loading && !error && !schemaMissing ? (
        <p className="text-xs text-[var(--logistica-muted)]">
          {filtered.length} de {rows.length} establecimientos · {withGeo} con
          GPS válido
        </p>
      ) : null}

      {error ? <FieldError message={error} /> : null}

      {loading || roleLoading ? (
        <FieldLoading label="Consultando establecimientos…" />
      ) : schemaMissing ? (
        <FieldEmpty
          title="Esquema de CRM no disponible"
          description="La tabla de clientes o ubicaciones no está accesible en este entorno."
        />
      ) : rows.length === 0 ? (
        <FieldEmpty
          title={
            role === "vendor" ? "Sin cartera asignada" : "Sin establecimientos"
          }
          description={
            role === "vendor"
              ? "No hay clientes en tu cartera. Cuando te asignen locales, aparecerán aquí."
              : "No hay filas activas en customers para mostrar."
          }
        />
      ) : filtered.length === 0 ? (
        <FieldEmpty
          title="Sin coincidencias"
          description="Ningún establecimiento coincide con la búsqueda actual."
        />
      ) : (
        <ul className="divide-y divide-[var(--logistica-line)] overflow-hidden rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)]">
          {filtered.map((row) => (
            <li
              key={row.id}
              className="flex flex-col gap-2 px-4 py-3 sm:flex-row sm:items-center sm:justify-between"
            >
              <div className="min-w-0">
                <p className="truncate font-semibold">{row.name}</p>
                <p className="truncate text-sm text-[var(--logistica-muted)]">
                  {[row.city, row.zone, row.address, row.phone]
                    .filter(Boolean)
                    .join(" · ") || "Sin datos de contacto"}
                </p>
              </div>
              <div className="flex shrink-0 items-center gap-2">
                {row.hasGeo &&
                row.primaryLat != null &&
                row.primaryLng != null ? (
                  <a
                    href={mapsUrl(row.primaryLat, row.primaryLng)}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1.5 rounded bg-[var(--logistica-red-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--logistica-red)]"
                  >
                    <MapPin className="size-3.5" />
                    GPS
                    <ExternalLink className="size-3" />
                  </a>
                ) : (
                  <Link
                    href={`/logistica/mapa?assign=${encodeURIComponent(row.id)}`}
                    className="inline-flex items-center gap-1.5 rounded border border-[var(--logistica-line)] px-2.5 py-1.5 text-xs font-semibold text-[var(--logistica-ink)] hover:bg-[var(--logistica-subtle)]"
                  >
                    <Crosshair className="size-3.5 text-[var(--logistica-red)]" />
                    Fijar GPS
                  </Link>
                )}
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function LogisticaEstablecimientosPage() {
  return (
    <Suspense fallback={<FieldLoading label="Cargando establecimientos…" />}>
      <EstablecimientosContent />
    </Suspense>
  );
}
