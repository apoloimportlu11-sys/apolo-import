"use client";

import { useCallback, useEffect, useMemo, useState, type FormEvent } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ExternalLink,
  Loader2,
  MapPin,
  Plus,
  RefreshCw,
} from "lucide-react";
import { toast } from "sonner";
import { createBrowserSupabase } from "@/lib/supabase-client";
import { useAdminRole } from "@/hooks/use-admin-role";
import {
  createSalesVisit,
  fetchCrmCustomers,
  fetchSalesVisits,
  isLogisticsSchemaMissing,
  mapsUrl,
  readBrowserPosition,
  VISIT_OUTCOME_LABELS,
  type CrmCustomer,
  type SalesVisit,
  type VisitOutcome,
} from "@/lib/logistics/customers";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";

const fieldClass =
  "w-full rounded-lg border border-[var(--admin-line)] bg-[var(--admin-input)] px-3 py-2 text-sm text-[var(--admin-ink)] placeholder:text-[var(--admin-faint)] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[var(--admin-accent)]";

export default function VisitasLogisticaPage() {
  const supabase = useMemo(() => createBrowserSupabase(), []);
  const { role, userId } = useAdminRole();
  const canManage = role === "admin" || role === "supervisor" || role === "vendor";

  const [visits, setVisits] = useState<SalesVisit[]>([]);
  const [customers, setCustomers] = useState<CrmCustomer[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [geoLoading, setGeoLoading] = useState(false);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [open, setOpen] = useState(false);
  const [form, setForm] = useState({
    customer_id: "",
    outcome: "realizada" as VisitOutcome,
    notes: "",
    checkin_lat: "",
    checkin_lng: "",
  });

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [visitRows, customerRows] = await Promise.all([
        fetchSalesVisits(supabase, { role, userId }),
        fetchCrmCustomers(supabase, { role, userId }),
      ]);
      setVisits(visitRows);
      setCustomers(customerRows);
      setSchemaMissing(false);
    } catch (e: unknown) {
      const err = e as { message?: string };
      if (isLogisticsSchemaMissing(err) || /sales_visits/i.test(err.message || "")) {
        setSchemaMissing(true);
        setVisits([]);
      } else {
        toast.error(err.message || "No se pudieron cargar visitas");
      }
    } finally {
      setLoading(false);
    }
  }, [supabase, role, userId]);

  useEffect(() => {
    void load();
  }, [load]);

  function openCreate() {
    setForm({
      customer_id: customers[0]?.id || "",
      outcome: "realizada",
      notes: "",
      checkin_lat: "",
      checkin_lng: "",
    });
    setOpen(true);
  }

  async function captureGeo() {
    setGeoLoading(true);
    try {
      const pos = await readBrowserPosition();
      setForm((f) => ({
        ...f,
        checkin_lat: String(pos.lat),
        checkin_lng: String(pos.lng),
      }));
      toast.success("Check-in GPS capturado");
    } catch (e: unknown) {
      const err = e as { message?: string };
      toast.error(err.message || "Error de geolocalización");
    } finally {
      setGeoLoading(false);
    }
  }

  async function onSubmit(event: FormEvent) {
    event.preventDefault();
    if (!canManage || !userId) {
      toast.error("Sesión no válida para registrar visita");
      return;
    }
    if (!form.customer_id) {
      toast.error("Selecciona un cliente");
      return;
    }
    setSaving(true);
    try {
      const lat = form.checkin_lat.trim() === "" ? null : Number(form.checkin_lat);
      const lng = form.checkin_lng.trim() === "" ? null : Number(form.checkin_lng);
      await createSalesVisit(supabase, {
        customer_id: form.customer_id,
        seller_user_id: userId,
        outcome: form.outcome,
        notes: form.notes,
        checkin_lat: lat,
        checkin_lng: lng,
      });
      toast.success("Visita registrada");
      setOpen(false);
      await load();
    } catch (e: unknown) {
      const err = e as { message?: string };
      if (isLogisticsSchemaMissing(err) || /sales_visits/i.test(err.message || "")) {
        setSchemaMissing(true);
        toast.error("Falta ejecutar la migración SQL de Fase 2");
      } else {
        toast.error(err.message || "No se pudo guardar la visita");
      }
    } finally {
      setSaving(false);
    }
  }

  return (
    <div className="mx-auto max-w-5xl space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div className="space-y-2">
          <Link
            href="/admin/logistica"
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--admin-muted)] hover:text-[var(--admin-ink)]"
          >
            <ArrowLeft className="h-3.5 w-3.5" />
            Centro logístico
          </Link>
          <div className="flex items-center gap-2">
            <MapPin className="h-5 w-5 text-[var(--admin-accent)]" />
            <h1 className="text-2xl font-semibold text-[var(--admin-ink)]">Visitas comerciales</h1>
          </div>
          <p className="max-w-xl text-sm text-[var(--admin-muted)]">
            Check-in de campo con GPS, resultado y notas del vendedor.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex items-center gap-2 rounded-lg border border-[var(--admin-line)] px-3 py-2 text-sm"
          >
            <RefreshCw className="h-4 w-4" />
            Actualizar
          </button>
          {canManage && !schemaMissing && (
            <button
              type="button"
              onClick={openCreate}
              className="inline-flex items-center gap-2 rounded-lg bg-[var(--admin-accent)] px-3 py-2 text-sm font-semibold text-black"
            >
              <Plus className="h-4 w-4" />
              Registrar visita
            </button>
          )}
        </div>
      </div>

      {schemaMissing && (
        <div className="rounded-2xl border border-amber-500/30 bg-amber-500/10 p-5 text-sm text-amber-100">
          <p className="font-semibold text-amber-50">Falta la migración SQL de Fase 2</p>
          <p className="mt-2">
            Ejecuta <code className="rounded bg-black/30 px-1.5 py-0.5">supabase_logistics_crm_field.sql</code> en
            Supabase.
          </p>
        </div>
      )}

      {loading ? (
        <div className="flex items-center gap-2 text-sm text-[var(--admin-muted)]">
          <Loader2 className="h-4 w-4 animate-spin" />
          Cargando visitas…
        </div>
      ) : visits.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-[var(--admin-line)] p-8 text-center text-sm text-[var(--admin-muted)]">
          Aún no hay visitas registradas.
        </div>
      ) : (
        <div className="space-y-3">
          {visits.map((visit) => (
            <article
              key={visit.id}
              className="rounded-2xl border border-[var(--admin-line)] bg-[var(--admin-panel)] p-4"
            >
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="font-semibold text-[var(--admin-ink)]">
                    {visit.customer?.name || "Cliente"}
                  </h2>
                  <p className="mt-1 text-sm text-[var(--admin-muted)]">
                    {new Date(visit.visited_at).toLocaleString("es-PE")} ·{" "}
                    {visit.seller?.name || "Vendedor"} ·{" "}
                    {VISIT_OUTCOME_LABELS[visit.outcome] || visit.outcome}
                  </p>
                  {visit.notes && (
                    <p className="mt-2 text-sm text-[var(--admin-ink)]">{visit.notes}</p>
                  )}
                </div>
                {visit.checkin_lat != null && visit.checkin_lng != null && (
                  <a
                    href={mapsUrl(Number(visit.checkin_lat), Number(visit.checkin_lng))}
                    target="_blank"
                    rel="noreferrer"
                    className="inline-flex items-center gap-1 rounded-lg border border-[var(--admin-line)] px-3 py-1.5 text-xs"
                  >
                    Ver check-in <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="max-w-lg border-[var(--admin-line)] bg-[var(--admin-panel)] text-[var(--admin-ink)]">
          <DialogHeader>
            <DialogTitle>Registrar visita</DialogTitle>
            <DialogDescription className="text-[var(--admin-muted)]">
              Captura el resultado y, si puedes, la ubicación GPS del check-in.
            </DialogDescription>
          </DialogHeader>
          <form onSubmit={onSubmit} className="space-y-3">
            <label className="block space-y-1 text-xs font-semibold uppercase tracking-wide text-[var(--admin-muted)]">
              Cliente
              <select
                className={fieldClass}
                value={form.customer_id}
                onChange={(e) => setForm((f) => ({ ...f, customer_id: e.target.value }))}
                required
              >
                <option value="">Seleccionar…</option>
                {customers.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.city ? ` — ${c.city}` : ""}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1 text-xs font-semibold uppercase tracking-wide text-[var(--admin-muted)]">
              Resultado
              <select
                className={fieldClass}
                value={form.outcome}
                onChange={(e) =>
                  setForm((f) => ({ ...f, outcome: e.target.value as VisitOutcome }))
                }
              >
                {Object.entries(VISIT_OUTCOME_LABELS).map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>
            <label className="block space-y-1 text-xs font-semibold uppercase tracking-wide text-[var(--admin-muted)]">
              Notas
              <textarea
                className={`${fieldClass} min-h-[80px]`}
                value={form.notes}
                onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
              />
            </label>
            <div className="grid grid-cols-2 gap-3">
              <label className="space-y-1 text-xs font-semibold uppercase tracking-wide text-[var(--admin-muted)]">
                Lat check-in
                <input
                  className={fieldClass}
                  value={form.checkin_lat}
                  onChange={(e) => setForm((f) => ({ ...f, checkin_lat: e.target.value }))}
                />
              </label>
              <label className="space-y-1 text-xs font-semibold uppercase tracking-wide text-[var(--admin-muted)]">
                Lng check-in
                <input
                  className={fieldClass}
                  value={form.checkin_lng}
                  onChange={(e) => setForm((f) => ({ ...f, checkin_lng: e.target.value }))}
                />
              </label>
            </div>
            <div className="flex flex-wrap justify-between gap-2 pt-1">
              <button
                type="button"
                onClick={() => void captureGeo()}
                disabled={geoLoading}
                className="inline-flex items-center gap-2 rounded-lg border border-[var(--admin-line)] px-3 py-2 text-sm"
              >
                {geoLoading ? <Loader2 className="h-4 w-4 animate-spin" /> : <MapPin className="h-4 w-4" />}
                Usar mi GPS
              </button>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  className="rounded-lg border border-[var(--admin-line)] px-3 py-2 text-sm"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="inline-flex items-center gap-2 rounded-lg bg-[var(--admin-accent)] px-3 py-2 text-sm font-semibold text-black disabled:opacity-60"
                >
                  {saving && <Loader2 className="h-4 w-4 animate-spin" />}
                  Guardar
                </button>
              </div>
            </div>
          </form>
        </DialogContent>
      </Dialog>
    </div>
  );
}
