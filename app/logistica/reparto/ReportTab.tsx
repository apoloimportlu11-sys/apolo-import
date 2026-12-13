"use client";

import { useCallback, useEffect, useState } from "react";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AlertTriangle, Download, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { FieldEmpty, FieldError, FieldLoading } from "@/components/logistica/FieldState";
import {
  deliveryReportCsv,
  fetchDeliveryReport,
  type DeliveryReport,
  type ReportTotals,
} from "@/lib/logistics/delivery-report";
import { ROUTE_STATUS_LABELS, type DriverOption } from "@/lib/logistics/routes";

function dateInput(offsetDays = 0) {
  const now = new Date();
  now.setDate(now.getDate() + offsetDays);
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${now.getFullYear()}-${m}-${d}`;
}

function money(value: number) {
  return new Intl.NumberFormat("es-PE", {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  }).format(value || 0);
}

function formatDay(value: string | null | undefined) {
  if (!value) return "—";
  try {
    return new Intl.DateTimeFormat("es-PE", {
      day: "numeric",
      month: "short",
    }).format(new Date(`${value}T12:00:00`));
  } catch {
    return value;
  }
}

const PRESETS = [
  { id: "hoy", label: "Hoy", days: 0 },
  { id: "7", label: "7 días", days: 6 },
  { id: "30", label: "30 días", days: 29 },
] as const;

const inputClass =
  "h-9 rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] px-2 text-sm text-[var(--logistica-ink)]";

export function ReportTab({
  supabase,
  drivers,
}: {
  supabase: SupabaseClient;
  drivers: DriverOption[];
}) {
  const [from, setFrom] = useState(() => dateInput(-6));
  const [to, setTo] = useState(() => dateInput(0));
  const [driverId, setDriverId] = useState("");
  const [report, setReport] = useState<DeliveryReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!from || !to || from > to) {
      setError("La fecha inicial no puede ser posterior a la final.");
      return;
    }
    setLoading(true);
    setError(null);
    try {
      setReport(await fetchDeliveryReport(supabase, { from, to, driverId: driverId || null }));
    } catch (e: unknown) {
      setError(e instanceof Error ? e.message : "No se pudo armar el reporte");
    } finally {
      setLoading(false);
    }
  }, [supabase, from, to, driverId]);

  useEffect(() => {
    void load();
  }, [load]);

  function applyPreset(days: number) {
    setFrom(dateInput(-days));
    setTo(dateInput(0));
  }

  function exportCsv() {
    if (!report || !report.routes.length) return;
    const blob = new Blob([deliveryReportCsv(report)], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const link = document.createElement("a");
    link.href = url;
    link.download = `reparto_${report.from}_${report.to}.csv`;
    link.click();
    URL.revokeObjectURL(url);
    toast.success("Reporte exportado");
  }

  const totals = report?.totals;
  const delivered = totals ? totals.entregado + totals.parcial : 0;

  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-end gap-3 rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4">
        <label className="grid gap-1 text-xs font-semibold text-[var(--logistica-muted)]">
          Desde
          <input
            type="date"
            value={from}
            max={to}
            onChange={(e) => setFrom(e.target.value)}
            className={inputClass}
          />
        </label>
        <label className="grid gap-1 text-xs font-semibold text-[var(--logistica-muted)]">
          Hasta
          <input
            type="date"
            value={to}
            min={from}
            onChange={(e) => setTo(e.target.value)}
            className={inputClass}
          />
        </label>
        <label className="grid gap-1 text-xs font-semibold text-[var(--logistica-muted)]">
          Repartidor
          <select
            value={driverId}
            onChange={(e) => setDriverId(e.target.value)}
            className={`${inputClass} min-w-48`}
          >
            <option value="">Todos</option>
            {drivers.map((driver) => (
              <option key={driver.id} value={driver.id}>
                {driver.name || driver.email}
              </option>
            ))}
          </select>
        </label>
        <div className="flex flex-wrap gap-2">
          {PRESETS.map((preset) => (
            <button
              key={preset.id}
              type="button"
              onClick={() => applyPreset(preset.days)}
              className="inline-flex h-9 items-center rounded-full border border-[var(--logistica-line)] px-3 text-xs font-semibold text-[var(--logistica-ink)]"
            >
              {preset.label}
            </button>
          ))}
        </div>
        <div className="ml-auto flex gap-2">
          <button
            type="button"
            onClick={() => void load()}
            disabled={loading}
            aria-label="Actualizar reporte"
            className="inline-flex h-9 items-center gap-1 rounded-md border border-[var(--logistica-line)] px-3 text-xs font-semibold disabled:opacity-50"
          >
            <RefreshCw className={`size-3.5 ${loading ? "animate-spin" : ""}`} />
            Actualizar
          </button>
          <button
            type="button"
            onClick={exportCsv}
            disabled={!report?.routes.length}
            className="inline-flex h-9 items-center gap-1 rounded-md bg-[var(--logistica-red)] px-3 text-xs font-semibold text-white disabled:opacity-40"
          >
            <Download className="size-3.5" />
            Exportar CSV
          </button>
        </div>
      </div>

      {error ? <FieldError message={error} onRetry={() => void load()} /> : null}

      {loading && !report ? (
        <FieldLoading label="Armando el reporte…" />
      ) : report && !report.routes.length && !error ? (
        <FieldEmpty
          title="Sin rutas en este rango"
          description="Prueba con otras fechas o con todos los repartidores."
        />
      ) : report && totals ? (
        <>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <Figure label="Rutas" value={String(totals.routes)} hint={`${totals.routesClosed} cerradas`} />
            <Figure
              label="Locales atendidos"
              value={String(delivered)}
              hint={`${totals.fallido} rebotes · ${totals.abiertas} abiertos`}
            />
            <Figure label="Cobrado" value={`S/ ${money(totals.total)}`} hint={`Efectivo S/ ${money(totals.efectivo)}`} />
            <Figure
              label="Alertas"
              value={String(totals.pickupIssues + totals.stockPending)}
              hint={`${totals.pickupIssues} en recojo · ${totals.stockPending} stock`}
              warn={totals.pickupIssues + totals.stockPending > 0}
            />
          </div>

          <div className="overflow-x-auto rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)]">
            <header className="border-b border-[var(--logistica-line)] px-4 py-3">
              <h2 className="font-heading text-sm font-semibold">Por repartidor</h2>
            </header>
            <table className="w-full min-w-[760px] text-left text-sm">
              <thead className="text-xs text-[var(--logistica-muted)]">
                <tr>
                  <Th>Repartidor</Th>
                  <Th right>Rutas</Th>
                  <Th right>Entregas</Th>
                  <Th right>Rebotes</Th>
                  <Th right>Efectivo</Th>
                  <Th right>Yape</Th>
                  <Th right>Transf.</Th>
                  <Th right>Total</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--logistica-line)] tabular-nums">
                {report.drivers.map((row) => (
                  <tr key={row.driverId || "none"}>
                    <td className="px-4 py-2.5 font-semibold text-[var(--logistica-ink)]">
                      {row.driverName}
                    </td>
                    <Td>{row.routes}</Td>
                    <Td>{row.entregado + row.parcial}</Td>
                    <Td warn={row.fallido > 0}>{row.fallido}</Td>
                    <Td>{money(row.efectivo)}</Td>
                    <Td>{money(row.yape)}</Td>
                    <Td>{money(row.transferencia)}</Td>
                    <Td strong>{money(row.total)}</Td>
                  </tr>
                ))}
              </tbody>
              <tfoot className="border-t border-[var(--logistica-line)] font-semibold tabular-nums">
                <tr>
                  <td className="px-4 py-2.5">Total</td>
                  <Td>{totals.routes}</Td>
                  <Td>{delivered}</Td>
                  <Td>{totals.fallido}</Td>
                  <Td>{money(totals.efectivo)}</Td>
                  <Td>{money(totals.yape)}</Td>
                  <Td>{money(totals.transferencia)}</Td>
                  <Td strong>{money(totals.total)}</Td>
                </tr>
              </tfoot>
            </table>
          </div>

          <div className="overflow-x-auto rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)]">
            <header className="border-b border-[var(--logistica-line)] px-4 py-3">
              <h2 className="font-heading text-sm font-semibold">Rutas del período</h2>
            </header>
            <table className="w-full min-w-[820px] text-left text-sm">
              <thead className="text-xs text-[var(--logistica-muted)]">
                <tr>
                  <Th>Fecha</Th>
                  <Th>Ruta</Th>
                  <Th>Repartidor</Th>
                  <Th>Estado</Th>
                  <Th right>Paradas</Th>
                  <Th right>Rebotes</Th>
                  <Th right>Cobrado</Th>
                  <Th>Alertas</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[var(--logistica-line)] tabular-nums">
                {report.routes.map((row) => (
                  <ReportRouteLine key={row.id} row={row} />
                ))}
              </tbody>
            </table>
          </div>

          {report.bounces.length ? (
            <div className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)]">
              <header className="flex items-center gap-2 border-b border-[var(--logistica-line)] px-4 py-3">
                <AlertTriangle className="size-4 text-[var(--logistica-accent)]" />
                <h2 className="font-heading text-sm font-semibold">
                  Rebotes del período · {report.bounces.length}
                </h2>
              </header>
              <ul className="divide-y divide-[var(--logistica-line)]">
                {report.bounces.map((stop) => (
                  <li key={stop.id} className="px-4 py-3 text-sm">
                    <p className="font-semibold text-[var(--logistica-ink)]">
                      {stop.client_name || "Cliente"}
                      <span className="ml-2 text-xs font-medium text-[var(--logistica-muted)]">
                        {stop.order_code || stop.order_id.slice(0, 8)}
                      </span>
                    </p>
                    <p className="mt-0.5 text-xs text-[var(--logistica-muted)]">
                      {stop.route_code} · {formatDay(stop.route_date)}
                      {stop.driver_name ? ` · ${stop.driver_name}` : ""}
                    </p>
                    <p className="mt-1 text-[var(--logistica-ink)]">
                      Motivo: <strong>{stop.bounce_reason || stop.failed_reason || "Sin detalle"}</strong>
                    </p>
                  </li>
                ))}
              </ul>
            </div>
          ) : null}
        </>
      ) : null}
    </section>
  );
}

function ReportRouteLine({ row }: { row: ReportTotals & {
  code: string;
  routeDate: string;
  status: keyof typeof ROUTE_STATUS_LABELS;
  driverName: string;
} }) {
  const alerts = [
    row.pickupIssues ? `${row.pickupIssues} dif. recojo` : null,
    row.stockPending ? `${row.stockPending} sin descontar stock` : null,
  ].filter(Boolean);
  return (
    <tr>
      <td className="px-4 py-2.5">{formatDay(row.routeDate)}</td>
      <td className="px-4 py-2.5 font-semibold text-[var(--logistica-ink)]">{row.code}</td>
      <td className="px-4 py-2.5">{row.driverName}</td>
      <td className="px-4 py-2.5">{ROUTE_STATUS_LABELS[row.status] || row.status}</td>
      <Td>
        {row.entregado + row.parcial + row.fallido}/{row.stops}
      </Td>
      <Td warn={row.fallido > 0}>{row.fallido}</Td>
      <Td>{money(row.total)}</Td>
      <td className="px-4 py-2.5 text-xs font-semibold text-[var(--logistica-red)]">
        {alerts.length ? alerts.join(" · ") : <span className="font-normal text-[var(--logistica-muted)]">—</span>}
      </td>
    </tr>
  );
}

function Figure({
  label,
  value,
  hint,
  warn,
}: {
  label: string;
  value: string;
  hint: string;
  warn?: boolean;
}) {
  return (
    <div className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] px-4 py-3">
      <p className="text-xs font-semibold text-[var(--logistica-muted)]">{label}</p>
      <p
        className={`mt-1 font-heading text-2xl font-bold tabular-nums ${
          warn ? "text-[var(--logistica-red)]" : ""
        }`}
      >
        {value}
      </p>
      <p className="text-xs text-[var(--logistica-muted)]">{hint}</p>
    </div>
  );
}

function Th({ children, right }: { children: React.ReactNode; right?: boolean }) {
  return (
    <th className={`px-4 py-2 font-semibold ${right ? "text-right" : ""}`}>{children}</th>
  );
}

function Td({
  children,
  warn,
  strong,
}: {
  children: React.ReactNode;
  warn?: boolean;
  strong?: boolean;
}) {
  return (
    <td
      className={`px-4 py-2.5 text-right ${strong ? "font-semibold text-[var(--logistica-ink)]" : ""} ${
        warn ? "font-semibold text-[var(--logistica-red)]" : ""
      }`}
    >
      {children}
    </td>
  );
}
