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
  BriefcaseBusiness,
  Plus,
  RefreshCw,
  Search,
  Trash2,
  Users,
} from "lucide-react";
import { toast } from "sonner";
import { createBrowserSupabase } from "@/lib/supabase-client";
import { useAdminRole } from "@/hooks/use-admin-role";
import {
  FieldEmpty,
  FieldError,
  FieldLoading,
} from "@/components/logistica/FieldState";
import {
  fetchCrmCustomers,
  fetchSellers,
  type CrmCustomer,
} from "@/lib/logistics/customers";
import {
  addCustomersToSellerPortfolio,
  fetchPortfolioCountsBySeller,
  fetchSellerPortfolioAssignments,
  removeCustomerFromSellerPortfolio,
  type PortfolioAssignment,
} from "@/lib/logistics/portfolio";
import {
  fetchCoverageMapEstablishments,
  fetchSellerActiveCoverageZones,
  type CoverageMapEstablishment,
  type CoverageZone,
} from "@/lib/logistics/coverage-zones";
import { pointInAnyPolygon } from "@/lib/logistics/geo";
import { isLogisticsSchemaMissing } from "@/lib/logistics/warehouses";
import { isLogisticsRole } from "@/lib/logistics-access";

type SellerOption = {
  id: string;
  name: string;
  email?: string | null;
  role: string;
};

function CarteraContent() {
  const supabase = useMemo(() => createBrowserSupabase(), []);
  const searchParams = useSearchParams();
  const { role, userId, loading: roleLoading } = useAdminRole();
  const canManage = role === "admin" || role === "supervisor";

  const [sellers, setSellers] = useState<SellerOption[]>([]);
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [sellerId, setSellerId] = useState(
    () => searchParams.get("vendedor") || ""
  );
  const [portfolio, setPortfolio] = useState<PortfolioAssignment[]>([]);
  const [catalog, setCatalog] = useState<CrmCustomer[]>([]);
  const [geoByCustomer, setGeoByCustomer] = useState<
    Map<string, { lat: number; lng: number }>
  >(() => new Map());
  const [sellerZones, setSellerZones] = useState<CoverageZone[]>([]);
  const [query, setQuery] = useState("");
  const [addQuery, setAddQuery] = useState("");
  const [selectedAdd, setSelectedAdd] = useState<Set<string>>(new Set());
  const [loading, setLoading] = useState(true);
  const [loadingPortfolio, setLoadingPortfolio] = useState(false);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const portfolioSeq = useRef(0);

  useEffect(() => {
    const fromUrl = searchParams.get("vendedor");
    if (fromUrl) setSellerId(fromUrl);
  }, [searchParams]);

  const loadBase = useCallback(async () => {
    if (roleLoading) return;
    if (!canManage) {
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [sellerRows, customers, geoRows] = await Promise.all([
        fetchSellers(supabase),
        fetchCrmCustomers(supabase, {
          role,
          userId,
          limit: 3000,
          activeOnly: true,
        }),
        fetchCoverageMapEstablishments(supabase).catch(
          () => [] as CoverageMapEstablishment[]
        ),
      ]);
      const vendors = (sellerRows || []).filter(
        (row) => row.role === "vendor" || row.role === "supervisor"
      ) as SellerOption[];
      setSellers(vendors);
      setCatalog(customers);
      const geoMap = new Map<string, { lat: number; lng: number }>();
      for (const row of geoRows) {
        geoMap.set(row.customerId, { lat: row.lat, lng: row.lng });
      }
      setGeoByCustomer(geoMap);
      const summaries = await fetchPortfolioCountsBySeller(
        supabase,
        vendors.map((v) => v.id)
      );
      const next: Record<string, number> = {};
      for (const row of summaries) next[row.sellerUserId] = row.count;
      setCounts(next);
      setSchemaMissing(false);
      setSellerId((current) => {
        if (current) return current;
        return vendors.length === 1 ? vendors[0].id : current;
      });
    } catch (e: unknown) {
      const err = e as { message?: string };
      if (isLogisticsSchemaMissing(err)) {
        setSchemaMissing(true);
        setSellers([]);
        setCatalog([]);
      } else {
        setError(err.message || "No se pudo cargar cartera");
      }
    } finally {
      setLoading(false);
    }
  }, [canManage, role, roleLoading, supabase, userId]);

  const loadPortfolio = useCallback(async () => {
    if (!sellerId || !canManage) {
      setPortfolio([]);
      setSellerZones([]);
      return;
    }
    const seq = ++portfolioSeq.current;
    const forSeller = sellerId;
    setLoadingPortfolio(true);
    try {
      const [rows, zones] = await Promise.all([
        fetchSellerPortfolioAssignments(supabase, forSeller),
        fetchSellerActiveCoverageZones(supabase, forSeller),
      ]);
      if (seq !== portfolioSeq.current) return;
      setPortfolio(rows);
      setSellerZones(zones);
      setCounts((prev) => ({ ...prev, [forSeller]: rows.length }));
    } catch (e: unknown) {
      if (seq !== portfolioSeq.current) return;
      const err = e as { message?: string };
      toast.error(err.message || "No se pudo leer la cartera del vendedor");
      setPortfolio([]);
      setSellerZones([]);
    } finally {
      if (seq === portfolioSeq.current) setLoadingPortfolio(false);
    }
  }, [canManage, sellerId, supabase]);

  useEffect(() => {
    void loadBase();
  }, [loadBase]);

  useEffect(() => {
    void loadPortfolio();
  }, [loadPortfolio]);

  const assignedIds = useMemo(
    () => new Set(portfolio.map((row) => row.customerId)),
    [portfolio]
  );

  const filteredPortfolio = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return portfolio;
    return portfolio.filter((row) => {
      const c = row.customer;
      return [c.name, c.city, c.zone, c.address, c.document_id, c.phone]
        .filter(Boolean)
        .join(" ")
        .toLowerCase()
        .includes(q);
    });
  }, [portfolio, query]);

  const inSellerZone = useCallback(
    (customerId: string) => {
      if (!sellerZones.length) return false;
      const geo = geoByCustomer.get(customerId);
      if (!geo) return false;
      return pointInAnyPolygon(geo.lng, geo.lat, sellerZones);
    },
    [geoByCustomer, sellerZones]
  );

  const candidates = useMemo(() => {
    const q = addQuery.trim().toLowerCase();
    // Solo locales con GPS dentro del polígono de cobertura del vendedor.
    return catalog
      .filter((c) => !assignedIds.has(c.id))
      .filter((c) => inSellerZone(c.id))
      .filter((c) => {
        if (!q) return true;
        return [c.name, c.city, c.zone, c.address, c.document_id, c.phone]
          .filter(Boolean)
          .join(" ")
          .toLowerCase()
          .includes(q);
      })
      .slice(0, 120);
  }, [addQuery, assignedIds, catalog, inSellerZone]);

  const portfolioOutsideZone = useMemo(() => {
    if (!sellerZones.length) return 0;
    return portfolio.filter((row) => !inSellerZone(row.customerId)).length;
  }, [inSellerZone, portfolio, sellerZones]);

  const sellerName =
    sellers.find((s) => s.id === sellerId)?.name || "Vendedor";

  const toggleAdd = (id: string) => {
    setSelectedAdd((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const handleAdd = async () => {
    if (!sellerId || !role || !isLogisticsRole(role)) return;
    const ids = [...selectedAdd];
    if (!ids.length) {
      toast.error("Marca al menos un establecimiento");
      return;
    }
    setSaving(true);
    try {
      const result = await addCustomersToSellerPortfolio(supabase, {
        sellerUserId: sellerId,
        customerIds: ids,
        assignedBy: userId,
        role,
      });
      toast.success(
        `Cartera: +${result.assigned}` +
          (result.skipped ? ` · ${result.skipped} ya estaban` : "") +
          (result.failed.length ? ` · ${result.failed.length} con error` : "")
      );
      setSelectedAdd(new Set());
      setAddOpen(false);
      setAddQuery("");
      await loadPortfolio();
    } catch (e: unknown) {
      const err = e as { message?: string };
      toast.error(err.message || "No se pudo asignar");
    } finally {
      setSaving(false);
    }
  };

  const handleRemove = async (customerId: string, name: string) => {
    if (!sellerId || !role || !isLogisticsRole(role)) return;
    if (
      !window.confirm(
        `¿Quitar «${name}» de la cartera de ${sellerName}? El local no se elimina.`
      )
    ) {
      return;
    }
    setSaving(true);
    try {
      await removeCustomerFromSellerPortfolio(supabase, {
        sellerUserId: sellerId,
        customerId,
        role,
      });
      toast.success("Quitado de la cartera");
      await loadPortfolio();
    } catch (e: unknown) {
      const err = e as { message?: string };
      toast.error(err.message || "No se pudo quitar");
    } finally {
      setSaving(false);
    }
  };

  if (roleLoading || loading) {
    return <FieldLoading label="Cargando cartera…" />;
  }

  if (!canManage) {
    return (
      <FieldEmpty
        title="Sin acceso"
        description="Solo admin o supervisor pueden asignar cartera de establecimientos."
      />
    );
  }

  if (schemaMissing) {
    return (
      <FieldEmpty
        title="Cartera no disponible"
        description="Faltan tablas CRM / customer_assignments en este entorno."
      />
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--logistica-accent)]">
            Monitoreo · asignación
          </p>
          <h1 className="mt-1.5 font-heading text-2xl font-bold tracking-tight">
            Cartera de vendedores
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-[var(--logistica-muted)]">
            Primero asigna una zona en{" "}
            <Link
              href="/logistica/zonas"
              className="font-semibold text-[var(--logistica-primary)] underline-offset-2 hover:underline"
            >
              Zonas
            </Link>
            . Aquí solo puedes meter a la cartera locales{" "}
            <strong className="font-semibold text-[var(--logistica-ink)]">
              dentro de ese polígono
            </strong>
            .
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              void loadBase();
              void loadPortfolio();
            }}
            className="inline-flex items-center gap-2 rounded-md border border-[var(--logistica-line)] px-3 py-2 text-sm font-medium"
          >
            <RefreshCw className="size-4" />
            Actualizar
          </button>
          <Link
            href="/logistica/rutas"
            className="inline-flex items-center gap-2 rounded-md border border-[var(--logistica-line)] px-3 py-2 text-sm font-medium"
          >
            Rutas del día
          </Link>
        </div>
      </header>

      {error ? <FieldError message={error} onRetry={() => void loadBase()} /> : null}

      <div className="grid gap-5 lg:grid-cols-12">
        <aside className="space-y-3 lg:col-span-4">
          <section className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)]">
            <header className="flex items-center gap-2 border-b border-[var(--logistica-line)] px-4 py-3">
              <Users className="size-4 text-[var(--logistica-primary)]" />
              <h2 className="font-heading text-sm font-semibold">Vendedores</h2>
            </header>
            {sellers.length === 0 ? (
              <div className="p-4">
                <FieldEmpty
                  title="Sin vendedores"
                  description="Crea personal en Vendedores primero."
                />
              </div>
            ) : (
              <ul className="max-h-[420px] divide-y divide-[var(--logistica-line)] overflow-auto">
                {sellers.map((seller) => {
                  const active = seller.id === sellerId;
                  return (
                    <li key={seller.id}>
                      <button
                        type="button"
                        onClick={() => {
                          setSellerId(seller.id);
                          setAddOpen(false);
                          setSelectedAdd(new Set());
                          setQuery("");
                        }}
                        className={`flex w-full items-center justify-between gap-2 px-4 py-3 text-left transition-colors ${
                          active
                            ? "bg-[var(--logistica-red-soft)]"
                            : "hover:bg-[var(--logistica-subtle)]"
                        }`}
                      >
                        <span className="min-w-0">
                          <span className="block truncate text-sm font-semibold text-[var(--logistica-ink)]">
                            {seller.name}
                          </span>
                          <span className="block text-xs text-[var(--logistica-muted)]">
                            {seller.role === "supervisor"
                              ? "Supervisor"
                              : "Vendedor"}
                          </span>
                        </span>
                        <span className="shrink-0 rounded-full bg-[var(--logistica-subtle)] px-2 py-0.5 text-[11px] font-semibold tabular-nums">
                          {counts[seller.id] ?? 0}
                        </span>
                      </button>
                    </li>
                  );
                })}
              </ul>
            )}
          </section>
          <p className="text-xs text-[var(--logistica-muted)]">
            Tip: en móvil, la ruta de hoy y las visitas usan esta cartera (locales
            dentro de la zona asignada).
          </p>
        </aside>

        <section className="lg:col-span-8">
          {!sellerId ? (
            <FieldEmpty
              title="Elige un vendedor"
              description="Selecciona a la izquierda para ver y editar su cartera."
            />
          ) : (
            <div className="space-y-4 rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)]">
              <header className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--logistica-line)] px-4 py-3">
                <div className="flex items-start gap-2">
                  <BriefcaseBusiness className="mt-0.5 size-4 text-[var(--logistica-warning)]" />
                  <div>
                    <h2 className="font-heading text-[15px] font-semibold">
                      {sellerName}
                    </h2>
                    <p className="text-xs text-[var(--logistica-muted)]">
                      {portfolio.length}{" "}
                      {portfolio.length === 1
                        ? "establecimiento"
                        : "establecimientos"}{" "}
                      en cartera
                      {sellerZones.length
                        ? ` · zona: ${sellerZones.map((z) => z.name).join(", ")}`
                        : " · sin polígono asignado"}
                      {portfolioOutsideZone > 0
                        ? ` · ${portfolioOutsideZone} fuera del trazo`
                        : ""}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  disabled={saving || sellerZones.length === 0}
                  onClick={() => setAddOpen((open) => !open)}
                  className="inline-flex items-center gap-1.5 rounded-md bg-[var(--logistica-cta)] px-3 py-2 text-sm font-semibold text-[var(--logistica-on-cta)] disabled:opacity-50"
                  title={
                    sellerZones.length === 0
                      ? "Asigna primero una zona en /logistica/zonas"
                      : undefined
                  }
                >
                  <Plus className="size-4" />
                  {addOpen ? "Cerrar alta" : "Añadir locales"}
                </button>
              </header>

              {sellerZones.length === 0 ? (
                <div className="border-b border-[var(--logistica-line)] px-4 py-3">
                  <p className="text-sm text-[var(--logistica-muted)]">
                    Este vendedor no tiene zona de cobertura activa. Asigna un
                    polígono en{" "}
                    <Link
                      href="/logistica/zonas"
                      className="font-semibold text-[var(--logistica-red)] hover:underline"
                    >
                      Zonas
                    </Link>{" "}
                    (ej. Tambo) antes de armar la cartera — así solo salen
                    locales dentro de ese trazo.
                  </p>
                </div>
              ) : null}

              {addOpen ? (
                <div className="space-y-3 border-b border-[var(--logistica-line)] bg-[var(--logistica-subtle)] px-4 py-3">
                  <p className="text-xs text-[var(--logistica-muted)]">
                    Solo locales con GPS dentro de{" "}
                    <strong className="text-[var(--logistica-ink)]">
                      {sellerZones.map((z) => z.name).join(", ")}
                    </strong>
                    . No aparecen Chilca u otras zonas ajenas.
                  </p>
                  <label className="relative block">
                    <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--logistica-faint)]" />
                    <input
                      value={addQuery}
                      onChange={(e) => setAddQuery(e.target.value)}
                      placeholder="Buscar local dentro de la zona…"
                      className="h-10 w-full rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] pl-9 pr-3 text-sm outline-none focus:border-[var(--logistica-accent)]"
                    />
                  </label>
                  <ul className="max-h-56 space-y-1 overflow-auto rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)]">
                    {candidates.length === 0 ? (
                      <li className="px-3 py-4 text-sm text-[var(--logistica-muted)]">
                        No hay locales con GPS dentro del polígono (o ya están
                        todos en cartera). Amplía la zona o revisa coordenadas.
                      </li>
                    ) : (
                      candidates.map((c) => {
                        const checked = selectedAdd.has(c.id);
                        return (
                          <li key={c.id}>
                            <label className="flex cursor-pointer items-start gap-2 px-3 py-2 hover:bg-[var(--logistica-subtle)]">
                              <input
                                type="checkbox"
                                checked={checked}
                                onChange={() => toggleAdd(c.id)}
                                className="mt-1 accent-[var(--logistica-cta)]"
                              />
                              <span className="min-w-0">
                                <span className="block text-sm font-medium text-[var(--logistica-ink)]">
                                  {c.name}
                                </span>
                                <span className="block text-xs text-[var(--logistica-muted)]">
                                  {[c.city, c.zone, c.address]
                                    .filter(Boolean)
                                    .join(" · ") || "Sin ubicación"}
                                </span>
                              </span>
                            </label>
                          </li>
                        );
                      })
                    )}
                  </ul>
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-xs text-[var(--logistica-muted)]">
                      {selectedAdd.size} seleccionados
                    </p>
                    <button
                      type="button"
                      disabled={saving || selectedAdd.size === 0}
                      onClick={() => void handleAdd()}
                      className="rounded-md bg-[var(--logistica-cta)] px-3 py-2 text-sm font-semibold text-[var(--logistica-on-cta)] disabled:opacity-50"
                    >
                      {saving ? "Guardando…" : "Asignar a cartera"}
                    </button>
                  </div>
                </div>
              ) : null}

              <div className="px-4 pt-3">
                <label className="relative block">
                  <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-[var(--logistica-faint)]" />
                  <input
                    value={query}
                    onChange={(e) => setQuery(e.target.value)}
                    placeholder="Filtrar cartera asignada…"
                    className="h-10 w-full rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-canvas)] pl-9 pr-3 text-sm outline-none focus:border-[var(--logistica-accent)]"
                  />
                </label>
              </div>

              {loadingPortfolio ? (
                <FieldLoading label="Leyendo cartera…" />
              ) : filteredPortfolio.length === 0 ? (
                <div className="p-4">
                  <FieldEmpty
                    title="Cartera vacía"
                    description="Añade establecimientos para que el vendedor los vea en la app. Sus altas propias también quedan en cartera."
                  />
                </div>
              ) : (
                <ul className="divide-y divide-[var(--logistica-line)]">
                  {filteredPortfolio.map((row) => (
                    <li
                      key={row.assignmentId}
                      className="flex items-start justify-between gap-3 px-4 py-3"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-semibold text-[var(--logistica-ink)]">
                          {row.customer.name}
                          {row.customer.is_active === false ? (
                            <span className="ml-2 rounded bg-[var(--logistica-subtle)] px-1.5 py-0.5 text-[10px] font-bold uppercase text-[var(--logistica-muted)]">
                              Inactivo
                            </span>
                          ) : null}
                        </p>
                        <p className="mt-0.5 text-xs text-[var(--logistica-muted)]">
                          {[row.customer.city, row.customer.zone, row.customer.address]
                            .filter(Boolean)
                            .join(" · ") || "Sin dirección"}
                        </p>
                      </div>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() =>
                          void handleRemove(row.customerId, row.customer.name)
                        }
                        className="inline-flex shrink-0 items-center gap-1 rounded border border-[var(--logistica-line)] px-2 py-1.5 text-xs font-semibold text-[var(--logistica-muted)] hover:border-[var(--logistica-error)] hover:text-[var(--logistica-error)] disabled:opacity-50"
                        title="Quitar de cartera"
                      >
                        <Trash2 className="size-3.5" />
                        Quitar
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </section>
      </div>
    </div>
  );
}

export default function LogisticaCarteraPage() {
  return (
    <Suspense fallback={<FieldLoading label="Cargando cartera…" />}>
      <CarteraContent />
    </Suspense>
  );
}
