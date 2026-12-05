"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import {
  ExternalLink,
  Pencil,
  Plus,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { createBrowserSupabase } from "@/lib/supabase-client";
import { useAdminRole } from "@/hooks/use-admin-role";
import {
  FieldEmpty,
  FieldError,
  FieldLoading,
} from "@/components/logistica/FieldState";
import FieldVisitForm from "@/components/logistica/FieldVisitForm";
import {
  VISIT_OUTCOME_LABELS,
  fetchFieldEstablishments,
  fetchFieldVisits,
  isLogisticsSchemaMissing,
  mapsUrl,
  type SalesVisit,
} from "@/lib/logistics/field-read";
import {
  createSalesVisit,
  updateSalesVisit,
  type CrmCustomer,
} from "@/lib/logistics/customers";
import { isLogisticsRole } from "@/lib/logistics-access";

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
  const searchParams = useSearchParams();
  const { role, userId, loading: roleLoading } = useAdminRole();
  const canOperate = isLogisticsRole(role);

  const [visits, setVisits] = useState<SalesVisit[]>([]);
  const [customers, setCustomers] = useState<CrmCustomer[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [schemaMissing, setSchemaMissing] = useState(false);

  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<SalesVisit | null>(null);
  const [presetCustomerId, setPresetCustomerId] = useState(
    () => searchParams.get("customer") || ""
  );

  useEffect(() => {
    const fromUrl = searchParams.get("customer");
    if (fromUrl) {
      setPresetCustomerId(fromUrl);
      setEditing(null);
      setFormOpen(true);
    }
  }, [searchParams]);

  const load = useCallback(async () => {
    if (roleLoading) return;
    setLoading(true);
    setError(null);
    try {
      const scope = { role, userId };
      const [visitRows, customerRows] = await Promise.all([
        fetchFieldVisits(supabase, scope, { limit: 200 }),
        fetchFieldEstablishments(supabase, scope),
      ]);
      setVisits(visitRows);
      setCustomers(customerRows);
      setSchemaMissing(false);
    } catch (e: unknown) {
      const err = e as { message?: string };
      if (
        isLogisticsSchemaMissing(err) ||
        /sales_visits/i.test(err.message || "")
      ) {
        setSchemaMissing(true);
        setVisits([]);
        setCustomers([]);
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

  function openCreate() {
    setEditing(null);
    setPresetCustomerId(searchParams.get("customer") || customers[0]?.id || "");
    setFormOpen(true);
  }

  function openEdit(visit: SalesVisit) {
    setEditing(visit);
    setPresetCustomerId(visit.customer_id);
    setFormOpen(true);
  }

  function closeForm() {
    setFormOpen(false);
    setEditing(null);
  }

  function canEditVisit(visit: SalesVisit) {
    if (!canOperate || !userId) return false;
    if (role === "admin" || role === "supervisor") return true;
    return visit.seller_user_id === userId;
  }

  async function handleSubmit(values: {
    customer_id: string;
    outcome: SalesVisit["outcome"];
    notes: string | null;
    checkin_lat: number | null;
    checkin_lng: number | null;
  }) {
    if (!canOperate || !userId) {
      toast.error("Sesión no válida para registrar visita");
      return;
    }
    setSaving(true);
    try {
      if (editing) {
        await updateSalesVisit(supabase, editing.id, {
          outcome: values.outcome,
          notes: values.notes,
          checkin_lat: values.checkin_lat,
          checkin_lng: values.checkin_lng,
        });
        toast.success("Visita actualizada");
      } else {
        await createSalesVisit(supabase, {
          customer_id: values.customer_id,
          seller_user_id: userId,
          outcome: values.outcome,
          notes: values.notes,
          checkin_lat: values.checkin_lat,
          checkin_lng: values.checkin_lng,
        });
        toast.success("Visita registrada");
      }
      closeForm();
      await load();
    } catch (e: unknown) {
      const err = e as { message?: string };
      if (
        isLogisticsSchemaMissing(err) ||
        /sales_visits/i.test(err.message || "")
      ) {
        setSchemaMissing(true);
        toast.error("Tabla de visitas no disponible");
      } else {
        toast.error(err.message || "No se pudo guardar la visita");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <header className="space-y-2">
        <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--logistica-accent)]">
          Operación · sales_visits
        </p>
        <div className="flex flex-wrap items-end justify-between gap-3">
          <div>
            <h1 className="font-heading text-2xl font-bold tracking-tight sm:text-3xl">
              Visitas
            </h1>
            <p className="mt-1 text-sm text-[var(--logistica-muted)]">
              Alta y edición de campo con resultado, notas y check-in GPS.
            </p>
          </div>
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => void load()}
              className="inline-flex items-center gap-2 rounded-md border border-[var(--logistica-line)] px-3 py-2 text-sm font-medium"
            >
              <RefreshCw className="size-4" />
              Actualizar
            </button>
            {canOperate && !schemaMissing ? (
              <button
                type="button"
                onClick={openCreate}
                className="inline-flex items-center gap-2 rounded-md bg-[var(--logistica-cta)] px-3 py-2 text-sm font-semibold text-[var(--logistica-on-cta)]"
              >
                <Plus className="size-4" />
                Nueva visita
              </button>
            ) : null}
          </div>
        </div>
      </header>

      {formOpen && canOperate && !schemaMissing ? (
        <FieldVisitForm
          mode={editing ? "edit" : "create"}
          customers={customers}
          initialVisit={editing}
          initialCustomerId={presetCustomerId}
          saving={saving}
          onCancel={closeForm}
          onSubmit={handleSubmit}
        />
      ) : null}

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
              ? "Aún no tienes visitas. Usa «Nueva visita» para registrar tu primer check-in."
              : "No hay filas en `sales_visits`. Registra la primera desde el botón superior."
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
            const editable = canEditVisit(visit);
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
                    {editable ? (
                      <button
                        type="button"
                        onClick={() => openEdit(visit)}
                        className="inline-flex items-center gap-1 rounded-md border border-[var(--logistica-line)] px-2 py-1 text-xs font-semibold"
                      >
                        <Pencil className="size-3.5" />
                        Editar
                      </button>
                    ) : null}
                  </div>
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

export default function LogisticaVisitasPage() {
  return (
    <Suspense fallback={<FieldLoading label="Cargando visitas…" />}>
      <LogisticaVisitasContent />
    </Suspense>
  );
}
