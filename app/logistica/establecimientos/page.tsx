"use client";

import {
  Suspense,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import {
  Crosshair,
  ExternalLink,
  MapPin,
  Package,
  RefreshCw,
  Search,
  Store,
} from "lucide-react";
import { createBrowserSupabase } from "@/lib/supabase-client";
import { useAdminRole } from "@/hooks/use-admin-role";
import {
  FieldEmpty,
  FieldError,
  FieldLoading,
} from "@/components/logistica/FieldState";
import EstablishmentSignalBadge, {
  establishmentSignalAccent,
} from "@/components/logistica/EstablishmentSignalBadge";
import {
  fetchFieldEstablishmentsWithGeo,
  isLogisticsSchemaMissing,
  mapsUrl,
  type EstablishmentListItem,
  type FieldEstablishmentSignal,
} from "@/lib/logistics/field-read";
import {
  fetchCustomerFieldProducts,
  type CustomerFieldProductRow,
} from "@/lib/logistics/field-orders";
import {
  fetchFieldOutboundByCustomer,
  type FieldOutboundRow,
} from "@/lib/logistics/field-outbound";

type SignalFilter = "all" | FieldEstablishmentSignal | "sin_foto";

function formatWhen(iso: string) {
  try {
    return new Intl.DateTimeFormat("es-PE", {
      day: "numeric",
      month: "short",
      hour: "2-digit",
      minute: "2-digit",
    }).format(new Date(iso));
  } catch {
    return "—";
  }
}

function EstablecimientosContent() {
  const supabase = useMemo(() => createBrowserSupabase(), []);
  const searchParams = useSearchParams();
  const { role, userId, loading: roleLoading } = useAdminRole();
  const [rows, setRows] = useState<EstablishmentListItem[]>([]);
  const [query, setQuery] = useState(() => searchParams.get("q") || "");
  const [signalFilter, setSignalFilter] = useState<SignalFilter>("all");
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [expandedId, setExpandedId] = useState<string | null>(null);
  const [productsByCustomer, setProductsByCustomer] = useState<
    Record<string, CustomerFieldProductRow[]>
  >({});
  const [outboundByCustomer, setOutboundByCustomer] = useState<
    Record<string, FieldOutboundRow[]>
  >({});
  const [productsLoadingId, setProductsLoadingId] = useState<string | null>(
    null
  );
  const productsLoadedRef = useRef<Set<string>>(new Set());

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

  useEffect(() => {
    if (!expandedId) return;
    if (productsLoadedRef.current.has(expandedId)) return;
    let alive = true;
    productsLoadedRef.current.add(expandedId);
    setProductsLoadingId(expandedId);
    void Promise.all([
      fetchCustomerFieldProducts(supabase, expandedId),
      fetchFieldOutboundByCustomer(supabase, {
        customerId: expandedId,
        days: 90,
        limit: 40,
      }),
    ])
      .then(([items, outs]) => {
        if (!alive) return;
        setProductsByCustomer((prev) => ({ ...prev, [expandedId]: items }));
        setOutboundByCustomer((prev) => ({ ...prev, [expandedId]: outs }));
      })
      .catch(() => {
        if (!alive) return;
        productsLoadedRef.current.delete(expandedId);
        setProductsByCustomer((prev) => ({ ...prev, [expandedId]: [] }));
        setOutboundByCustomer((prev) => ({ ...prev, [expandedId]: [] }));
      })
      .finally(() => {
        if (alive) setProductsLoadingId(null);
      });
    return () => {
      alive = false;
    };
  }, [expandedId, supabase]);

  const counts = useMemo(() => {
    let nuevo = 0;
    let venta = 0;
    let sinFoto = 0;
    for (const row of rows) {
      if (row.signal === "nuevo") nuevo += 1;
      if (row.signal === "venta") venta += 1;
      if (!row.photoUrl) sinFoto += 1;
    }
    return { nuevo, venta, sinFoto };
  }, [rows]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return rows.filter((row) => {
      if (signalFilter === "nuevo" && row.signal !== "nuevo") return false;
      if (signalFilter === "venta" && row.signal !== "venta") return false;
      if (signalFilter === "normal" && row.signal !== "normal") return false;
      if (signalFilter === "sin_foto" && row.photoUrl) return false;
      if (!q) return true;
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
  }, [rows, query, signalFilter]);

  const withGeo = filtered.filter((r) => r.hasGeo).length;

  const filters: Array<{ id: SignalFilter; label: string; count?: number }> = [
    { id: "all", label: "Todos", count: rows.length },
    { id: "nuevo", label: "Nuevos", count: counts.nuevo },
    { id: "venta", label: "Con venta", count: counts.venta },
    { id: "sin_foto", label: "Sin foto", count: counts.sinFoto },
  ];

  return (
    <div className="space-y-5">
      <header className="space-y-2">
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--logistica-red)]">
          Monitoreo · cartera de campo
        </p>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-heading text-2xl font-bold tracking-tight">
              Establecimientos
            </h1>
            <p className="mt-1 text-sm text-[var(--logistica-muted)]">
              Fotos del local, altas nuevas en verde y ventas recientes en
              ámbar. Clic para ver fachada y referencia.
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

      <div className="flex flex-wrap gap-2">
        {filters.map((item) => {
          const active = signalFilter === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setSignalFilter(item.id)}
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
                active
                  ? item.id === "nuevo"
                    ? "border-[var(--logistica-success)] bg-[var(--logistica-success-soft)] text-[var(--logistica-on-success-soft)]"
                    : item.id === "venta"
                      ? "border-[var(--logistica-warning)] bg-[var(--logistica-warning-soft)] text-[var(--logistica-on-warning-soft)]"
                      : "border-[var(--logistica-primary)] bg-[var(--logistica-primary)] text-white"
                  : "border-[var(--logistica-line)] bg-[var(--logistica-surface)] text-[var(--logistica-ink)]"
              }`}
            >
              {item.label}
              {item.count != null ? (
                <span className="opacity-70">{item.count}</span>
              ) : null}
            </button>
          );
        })}
      </div>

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
          {filtered.length} de {rows.length} · {withGeo} con GPS · verde =
          alta de campo · ámbar = pedido últimos 7 días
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
          description="Ningún establecimiento coincide con la búsqueda o el filtro."
        />
      ) : (
        <ul className="space-y-2">
          {filtered.map((row) => {
            const open = expandedId === row.id;
            return (
              <li
                key={row.id}
                className={`overflow-hidden rounded-md border border-[var(--logistica-line)] border-l-4 bg-[var(--logistica-surface)] ${establishmentSignalAccent(row.signal)}`}
              >
                <button
                  type="button"
                  className="flex w-full items-stretch gap-3 px-3 py-3 text-left hover:bg-[var(--logistica-subtle)]/60"
                  onClick={() => setExpandedId(open ? null : row.id)}
                  aria-expanded={open}
                >
                  <span className="relative size-16 shrink-0 overflow-hidden rounded-md bg-[var(--logistica-subtle)] sm:size-20">
                    {row.photoUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img
                        src={row.photoUrl}
                        alt=""
                        className="size-full object-cover"
                      />
                    ) : (
                      <span className="flex size-full items-center justify-center text-[var(--logistica-faint)]">
                        <Store className="size-6" />
                      </span>
                    )}
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="truncate font-semibold">{row.name}</span>
                      <EstablishmentSignalBadge signal={row.signal} />
                    </span>
                    <span className="mt-0.5 block truncate text-sm text-[var(--logistica-muted)]">
                      {[row.city, row.zone, row.address, row.phone]
                        .filter(Boolean)
                        .join(" · ") || "Sin datos de contacto"}
                    </span>
                    <span className="mt-1 flex flex-wrap gap-2 text-[11px] text-[var(--logistica-faint)]">
                      {row.hasGeo ? (
                        <span className="inline-flex items-center gap-1 font-medium text-[var(--logistica-success)]">
                          <MapPin className="size-3" />
                          En mapa
                        </span>
                      ) : (
                        <span>Sin GPS</span>
                      )}
                      {row.photoUrl ? <span>Con foto</span> : <span>Sin foto</span>}
                      {row.referencePhotoUrl ? (
                        <span>Con referencia</span>
                      ) : null}
                    </span>
                  </span>
                </button>

                {open ? (
                  <div className="space-y-3 border-t border-[var(--logistica-line)] bg-[var(--logistica-subtle)]/40 px-3 py-3">
                    <div className="grid gap-2 sm:grid-cols-2">
                      <PhotoBlock
                        label="Fachada"
                        src={row.photoUrl}
                        empty="Sin foto de fachada"
                      />
                      <PhotoBlock
                        label="Referencia / ubicación"
                        src={row.referencePhotoUrl}
                        empty="Sin foto de referencia"
                      />
                    </div>

                    <div className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-3">
                      <div className="mb-2 flex items-center gap-2">
                        <Package className="size-4 text-[var(--logistica-warning)]" />
                        <p className="text-xs font-semibold uppercase tracking-wide text-[var(--logistica-muted)]">
                          Productos pedidos por el vendedor
                        </p>
                      </div>
                      {productsLoadingId === row.id ? (
                        <p className="text-sm text-[var(--logistica-muted)]">
                          Cargando pedidos…
                        </p>
                      ) : (productsByCustomer[row.id] || []).length === 0 ? (
                        <p className="text-sm text-[var(--logistica-muted)]">
                          Aún no hay pedidos de campo para este local.
                        </p>
                      ) : (
                        <ul className="divide-y divide-[var(--logistica-line)]">
                          {(productsByCustomer[row.id] || []).map((item, idx) => (
                            <li
                              key={`${item.orderId}-${idx}`}
                              className="flex items-start justify-between gap-3 py-2 first:pt-0 last:pb-0"
                            >
                              <div className="min-w-0">
                                <p className="text-sm font-medium text-[var(--logistica-ink)]">
                                  {item.quantity}×{" "}
                                  {[item.brand, item.productName]
                                    .filter(Boolean)
                                    .join(" ")}
                                  {item.presentationLabel
                                    ? ` · ${item.presentationLabel}`
                                    : ""}
                                </p>
                                <p className="text-xs text-[var(--logistica-muted)]">
                                  {item.orderCode}
                                  {item.sellerName
                                    ? ` · ${item.sellerName}`
                                    : ""}
                                </p>
                              </div>
                              <span className="shrink-0 text-[11px] tabular-nums text-[var(--logistica-faint)]">
                                {formatWhen(item.createdAt)}
                              </span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-subtle)] p-3">
                      <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-[var(--logistica-muted)]">
                        Salidas de inventario a este local
                      </p>
                      {productsLoadingId === row.id ? (
                        <p className="text-sm text-[var(--logistica-muted)]">
                          Cargando salidas…
                        </p>
                      ) : (outboundByCustomer[row.id] || []).length === 0 ? (
                        <p className="text-sm text-[var(--logistica-muted)]">
                          Aún no hay salidas de picking para este local.
                        </p>
                      ) : (
                        <ul className="space-y-2">
                          {(outboundByCustomer[row.id] || []).map((out) => (
                            <li key={out.pickListId} className="text-sm">
                              <p className="font-medium text-[var(--logistica-ink)]">
                                {out.orderCode}
                                <span className="ml-1.5 text-xs font-normal text-[var(--logistica-muted)]">
                                  {formatWhen(out.completedAt)} · −
                                  {out.totalUnits} und.
                                </span>
                              </p>
                              <ul className="mt-1 space-y-0.5 text-[var(--logistica-muted)]">
                                {out.lines.map((line, idx) => (
                                  <li key={`${out.pickListId}-o-${idx}`}>
                                    −{line.qtyPicked}{" "}
                                    {[line.brand, line.productName]
                                      .filter(Boolean)
                                      .join(" ")}
                                    {line.presentationLabel
                                      ? ` · ${line.presentationLabel}`
                                      : ""}
                                  </li>
                                ))}
                              </ul>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-2">
                      {row.hasGeo &&
                      row.primaryLat != null &&
                      row.primaryLng != null ? (
                        <>
                          <a
                            href={mapsUrl(row.primaryLat, row.primaryLng)}
                            target="_blank"
                            rel="noreferrer"
                            className="inline-flex items-center gap-1.5 rounded bg-[var(--logistica-red-soft)] px-2.5 py-1.5 text-xs font-semibold text-[var(--logistica-red)]"
                          >
                            <MapPin className="size-3.5" />
                            Google Maps
                            <ExternalLink className="size-3" />
                          </a>
                          <Link
                            href={`/logistica/mapa?assign=${encodeURIComponent(row.id)}`}
                            className="inline-flex items-center gap-1.5 rounded border border-[var(--logistica-line)] bg-[var(--logistica-surface)] px-2.5 py-1.5 text-xs font-semibold"
                          >
                            Ver en mapa vivo
                          </Link>
                        </>
                      ) : (
                        <Link
                          href={`/logistica/mapa?assign=${encodeURIComponent(row.id)}`}
                          className="inline-flex items-center gap-1.5 rounded border border-[var(--logistica-line)] bg-[var(--logistica-surface)] px-2.5 py-1.5 text-xs font-semibold"
                        >
                          <Crosshair className="size-3.5 text-[var(--logistica-red)]" />
                          Fijar GPS
                        </Link>
                      )}
                    </div>
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}

function PhotoBlock({
  label,
  src,
  empty,
}: {
  label: string;
  src?: string | null;
  empty: string;
}) {
  return (
    <figure className="overflow-hidden rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)]">
      {src ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img
          src={src}
          alt={label}
          className="aspect-[4/3] w-full object-cover"
        />
      ) : (
        <div className="flex aspect-[4/3] items-center justify-center px-3 text-center text-xs text-[var(--logistica-faint)]">
          {empty}
        </div>
      )}
      <figcaption className="px-2.5 py-1.5 text-[10px] font-semibold uppercase tracking-wide text-[var(--logistica-muted)]">
        {label}
      </figcaption>
    </figure>
  );
}

export default function LogisticaEstablecimientosPage() {
  return (
    <Suspense fallback={<FieldLoading label="Cargando establecimientos…" />}>
      <EstablecimientosContent />
    </Suspense>
  );
}
