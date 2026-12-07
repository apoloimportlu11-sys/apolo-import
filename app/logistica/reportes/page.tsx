"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { createBrowserSupabase } from "@/lib/supabase-client";
import { FieldEmpty, FieldError, FieldLoading } from "@/components/logistica/FieldState";

const CONFIRMED = new Set([
  "confirmado",
  "en_preparacion",
  "listo_despacho",
  "en_ruta",
  "entregado",
  "parcial",
]);

type SellerReport = {
  id: string;
  name: string;
  orders: number;
  units: number;
  visits: number;
};

function sinceIso(days: number) {
  const date = new Date();
  date.setDate(date.getDate() - days);
  return date.toISOString();
}

function LogisticaReportesContent() {
  const supabase = useMemo(() => createBrowserSupabase(), []);
  const searchParams = useSearchParams();
  const focus = searchParams.get("vendedor") || "";
  const [days, setDays] = useState(30);
  const [rows, setRows] = useState<SellerReport[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const since = sinceIso(days);
      const [staff, orders, visits] = await Promise.all([
        supabase.from("users").select("id,name,role").in("role", ["vendor", "supervisor", "repartidor"]).order("name"),
        supabase
          .from("orders")
          .select("seller_user_id,total_units,status,created_at")
          .gte("created_at", since)
          .limit(2000),
        supabase.from("sales_visits").select("seller_user_id,visited_at").gte("visited_at", since).limit(2000),
      ]);
      const failure = staff.error || orders.error || visits.error;
      if (failure) throw failure;

      const reports = new Map<string, SellerReport>();
      for (const person of staff.data || []) {
        reports.set(person.id as string, {
          id: person.id as string,
          name: (person.name as string) || "Sin nombre",
          orders: 0,
          units: 0,
          visits: 0,
        });
      }
      for (const order of orders.data || []) {
        if (!CONFIRMED.has(String(order.status))) continue;
        const sellerId = order.seller_user_id as string | null;
        if (!sellerId) continue;
        const current = reports.get(sellerId) || { id: sellerId, name: "Vendedor", orders: 0, units: 0, visits: 0 };
        current.orders += 1;
        current.units += Number(order.total_units) || 0;
        reports.set(sellerId, current);
      }
      for (const visit of visits.data || []) {
        const sellerId = visit.seller_user_id as string | null;
        if (!sellerId) continue;
        const current = reports.get(sellerId) || { id: sellerId, name: "Vendedor", orders: 0, units: 0, visits: 0 };
        current.visits += 1;
        reports.set(sellerId, current);
      }
      const list = [...reports.values()].sort((a, b) => b.orders - a.orders || b.visits - a.visits || a.name.localeCompare(b.name, "es"));
      if (focus) {
        list.sort((a, b) => Number(b.id === focus) - Number(a.id === focus));
      }
      setRows(list);
    } catch (caught) {
      const err = caught as { message?: string };
      setError(err.message || "No se pudieron leer los reportes.");
      setRows([]);
    } finally {
      setLoading(false);
    }
  }, [supabase, days, focus]);

  useEffect(() => {
    void load();
  }, [load]);

  const visible = focus ? rows.filter((row) => row.id === focus) : rows;

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--logistica-accent)]">Campo</p>
          <h1 className="font-heading text-2xl font-bold tracking-tight sm:text-3xl">Ventas por vendedor</h1>
          <p className="mt-1 text-sm text-[var(--logistica-muted)]">
            Pedidos confirmados, unidades y visitas del periodo.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <label className="text-sm text-[var(--logistica-muted)]">
            Periodo
            <select
              value={days}
              onChange={(event) => setDays(Number(event.target.value))}
              className="ml-2 h-10 rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] px-3 text-sm text-[var(--logistica-ink)]"
            >
              <option value={7}>7 días</option>
              <option value={30}>30 días</option>
              <option value={90}>90 días</option>
            </select>
          </label>
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex h-10 items-center gap-2 rounded-md border border-[var(--logistica-line)] px-3 text-sm font-medium"
          >
            <RefreshCw className="size-4" />
            Actualizar
          </button>
        </div>
      </header>

      {error ? <FieldError message={error} /> : null}
      {loading ? (
        <FieldLoading label="Leyendo pedidos y visitas…" />
      ) : visible.length === 0 ? (
        <FieldEmpty title="Sin vendedores en el periodo" description="Cuando haya pedidos confirmados o visitas, aparecerán aquí." />
      ) : (
        <ul className="space-y-3">
          {visible.map((row) => (
            <li
              key={row.id}
              className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4"
            >
              <p className="font-semibold text-[var(--logistica-ink)]">{row.name}</p>
              <dl className="mt-3 grid grid-cols-3 gap-3 text-sm">
                <div>
                  <dt className="text-[var(--logistica-muted)]">Pedidos</dt>
                  <dd className="font-heading text-xl font-semibold">{row.orders}</dd>
                </div>
                <div>
                  <dt className="text-[var(--logistica-muted)]">Unidades</dt>
                  <dd className="font-heading text-xl font-semibold">{row.units}</dd>
                </div>
                <div>
                  <dt className="text-[var(--logistica-muted)]">Visitas</dt>
                  <dd className="font-heading text-xl font-semibold">{row.visits}</dd>
                </div>
              </dl>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export default function LogisticaReportesPage() {
  return (
    <Suspense fallback={<FieldLoading label="Leyendo pedidos y visitas…" />}>
      <LogisticaReportesContent />
    </Suspense>
  );
}
