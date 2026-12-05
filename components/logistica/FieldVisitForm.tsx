"use client";

import { useEffect, useState, type FormEvent } from "react";
import { Loader2, MapPin, Navigation, Save, X } from "lucide-react";
import {
  VISIT_OUTCOME_LABELS,
  readBrowserPosition,
  type CrmCustomer,
  type SalesVisit,
  type VisitOutcome,
} from "@/lib/logistics/customers";

export type FieldVisitFormValues = {
  customer_id: string;
  outcome: VisitOutcome;
  notes: string;
  checkin_lat: string;
  checkin_lng: string;
};

const emptyValues = (customerId = ""): FieldVisitFormValues => ({
  customer_id: customerId,
  outcome: "realizada",
  notes: "",
  checkin_lat: "",
  checkin_lng: "",
});

function valuesFromVisit(visit: SalesVisit): FieldVisitFormValues {
  return {
    customer_id: visit.customer_id,
    outcome: visit.outcome,
    notes: visit.notes || "",
    checkin_lat:
      visit.checkin_lat != null && Number.isFinite(Number(visit.checkin_lat))
        ? String(visit.checkin_lat)
        : "",
    checkin_lng:
      visit.checkin_lng != null && Number.isFinite(Number(visit.checkin_lng))
        ? String(visit.checkin_lng)
        : "",
  };
}

const fieldClass =
  "w-full rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-canvas)] px-3 py-2 text-sm text-[var(--logistica-ink)] outline-none focus:border-[var(--logistica-primary)] focus:ring-1 focus:ring-[var(--logistica-primary)]";

export default function FieldVisitForm({
  mode,
  customers,
  initialVisit = null,
  initialCustomerId = "",
  saving = false,
  onCancel,
  onSubmit,
}: {
  mode: "create" | "edit";
  customers: CrmCustomer[];
  initialVisit?: SalesVisit | null;
  initialCustomerId?: string;
  saving?: boolean;
  onCancel: () => void;
  onSubmit: (values: {
    customer_id: string;
    outcome: VisitOutcome;
    notes: string | null;
    checkin_lat: number | null;
    checkin_lng: number | null;
  }) => Promise<void> | void;
}) {
  const [form, setForm] = useState<FieldVisitFormValues>(() =>
    initialVisit
      ? valuesFromVisit(initialVisit)
      : emptyValues(initialCustomerId || customers[0]?.id || "")
  );
  const [geoLoading, setGeoLoading] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);

  useEffect(() => {
    if (initialVisit) {
      setForm(valuesFromVisit(initialVisit));
      return;
    }
    setForm(emptyValues(initialCustomerId || customers[0]?.id || ""));
  }, [initialVisit, initialCustomerId, customers]);

  async function captureGeo() {
    setGeoLoading(true);
    setLocalError(null);
    try {
      const pos = await readBrowserPosition();
      setForm((f) => ({
        ...f,
        checkin_lat: pos.lat.toFixed(6),
        checkin_lng: pos.lng.toFixed(6),
      }));
    } catch (e: unknown) {
      const err = e as { message?: string };
      setLocalError(err.message || "No se pudo leer el GPS");
    } finally {
      setGeoLoading(false);
    }
  }

  async function handleSubmit(event: FormEvent) {
    event.preventDefault();
    setLocalError(null);
    if (!form.customer_id) {
      setLocalError("Selecciona un establecimiento");
      return;
    }

    const latRaw = form.checkin_lat.trim();
    const lngRaw = form.checkin_lng.trim();
    let checkin_lat: number | null = null;
    let checkin_lng: number | null = null;

    if (latRaw !== "" || lngRaw !== "") {
      const lat = Number(latRaw);
      const lng = Number(lngRaw);
      if (!Number.isFinite(lat) || !Number.isFinite(lng)) {
        setLocalError("Coordenadas inválidas");
        return;
      }
      checkin_lat = lat;
      checkin_lng = lng;
    }

    await onSubmit({
      customer_id: form.customer_id,
      outcome: form.outcome,
      notes: form.notes.trim() || null,
      checkin_lat,
      checkin_lng,
    });
  }

  return (
    <form
      onSubmit={(e) => void handleSubmit(e)}
      className="space-y-3 rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4"
    >
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className="font-heading text-lg font-semibold">
            {mode === "create" ? "Nueva visita" : "Editar visita"}
          </h2>
          <p className="mt-0.5 text-xs text-[var(--logistica-muted)]">
            Resultado comercial y check-in GPS opcional.
          </p>
        </div>
        <button
          type="button"
          onClick={onCancel}
          className="rounded-md border border-[var(--logistica-line)] p-1.5 text-[var(--logistica-muted)] hover:bg-[var(--logistica-subtle)]"
          aria-label="Cerrar formulario"
        >
          <X className="size-4" />
        </button>
      </div>

      <label className="block space-y-1.5">
        <span className="text-xs font-semibold text-[var(--logistica-muted)]">
          Establecimiento
        </span>
        <select
          className={fieldClass}
          value={form.customer_id}
          disabled={mode === "edit"}
          onChange={(e) =>
            setForm((f) => ({ ...f, customer_id: e.target.value }))
          }
          required
        >
          <option value="">Seleccionar…</option>
          {customers.map((c) => (
            <option key={c.id} value={c.id}>
              {c.name}
              {c.zone ? ` · ${c.zone}` : c.city ? ` · ${c.city}` : ""}
            </option>
          ))}
        </select>
      </label>

      <label className="block space-y-1.5">
        <span className="text-xs font-semibold text-[var(--logistica-muted)]">
          Resultado
        </span>
        <select
          className={fieldClass}
          value={form.outcome}
          onChange={(e) =>
            setForm((f) => ({
              ...f,
              outcome: e.target.value as VisitOutcome,
            }))
          }
        >
          {Object.entries(VISIT_OUTCOME_LABELS).map(([value, label]) => (
            <option key={value} value={value}>
              {label}
            </option>
          ))}
        </select>
      </label>

      <label className="block space-y-1.5">
        <span className="text-xs font-semibold text-[var(--logistica-muted)]">
          Notas
        </span>
        <textarea
          className={`${fieldClass} min-h-[84px]`}
          value={form.notes}
          onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
          placeholder="Observaciones del check-in…"
        />
      </label>

      <div className="grid grid-cols-2 gap-2">
        <label className="space-y-1.5">
          <span className="text-xs font-semibold text-[var(--logistica-muted)]">
            Lat check-in
          </span>
          <input
            className={`${fieldClass} font-mono text-xs`}
            value={form.checkin_lat}
            onChange={(e) =>
              setForm((f) => ({ ...f, checkin_lat: e.target.value }))
            }
            inputMode="decimal"
            placeholder="-12.0686"
          />
        </label>
        <label className="space-y-1.5">
          <span className="text-xs font-semibold text-[var(--logistica-muted)]">
            Lng check-in
          </span>
          <input
            className={`${fieldClass} font-mono text-xs`}
            value={form.checkin_lng}
            onChange={(e) =>
              setForm((f) => ({ ...f, checkin_lng: e.target.value }))
            }
            inputMode="decimal"
            placeholder="-75.2103"
          />
        </label>
      </div>

      {localError ? (
        <p className="text-xs font-medium text-[var(--logistica-error)]">
          {localError}
        </p>
      ) : null}

      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <button
          type="button"
          onClick={() => void captureGeo()}
          disabled={geoLoading || saving}
          className="inline-flex items-center gap-1.5 rounded-md border border-[var(--logistica-line)] px-3 py-2 text-sm font-semibold disabled:opacity-50"
        >
          {geoLoading ? (
            <Loader2 className="size-4 animate-spin" />
          ) : (
            <Navigation className="size-4" />
          )}
          Mi ubicación
        </button>
        <div className="flex gap-2">
          <button
            type="button"
            onClick={onCancel}
            className="rounded-md border border-[var(--logistica-line)] px-3 py-2 text-sm font-semibold"
          >
            Cancelar
          </button>
          <button
            type="submit"
            disabled={saving}
            className="inline-flex items-center gap-1.5 rounded-md bg-[var(--logistica-cta)] px-3 py-2 text-sm font-semibold text-[var(--logistica-on-cta)] disabled:opacity-50"
          >
            {saving ? (
              <Loader2 className="size-4 animate-spin" />
            ) : mode === "create" ? (
              <MapPin className="size-4" />
            ) : (
              <Save className="size-4" />
            )}
            {mode === "create" ? "Registrar" : "Guardar"}
          </button>
        </div>
      </div>
    </form>
  );
}
