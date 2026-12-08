"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { PackageMinus, RefreshCw } from "lucide-react";
import { createBrowserSupabase } from "@/lib/supabase-client";
import { useAdminRole } from "@/hooks/use-admin-role";
import {
  FieldEmpty,
  FieldError,
  FieldLoading,
} from "@/components/logistica/FieldState";
import FieldOutboundFeed from "@/components/logistica/FieldOutboundFeed";
import {
  fetchFieldOutboundByCustomer,
  type FieldOutboundRow,
} from "@/lib/logistics/field-outbound";
import { isLogisticsRole } from "@/lib/logistics-access";

export default function LogisticaSalidasPage() {
  const supabase = useMemo(() => createBrowserSupabase(), []);
  const { role, loading: roleLoading } = useAdminRole();
  const canOperate = isLogisticsRole(role);

  const [items, setItems] = useState<FieldOutboundRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const load = useCallback(async () => {
    if (!canOperate) {
      setItems([]);
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const rows = await fetchFieldOutboundByCustomer(supabase, {
        days: 45,
        limit: 100,
      });
      setItems(rows);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "No se pudieron cargar las salidas."
      );
      setItems([]);
    } finally {
      setLoading(false);
    }
  }, [canOperate, supabase]);

  useEffect(() => {
    void load();
  }, [load]);

  return (
    <div className="mx-auto max-w-3xl space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--logistica-accent)]">
            Inventario · despacho
          </p>
          <h1 className="mt-1.5 font-heading text-2xl font-bold tracking-tight">
            Salidas por cliente
          </h1>
          <p className="mt-1 text-sm text-[var(--logistica-muted)]">
            Qué producto salió del almacén para cada establecimiento al completar
            el picking.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex items-center gap-2 rounded-md border border-[var(--logistica-line)] px-3 py-2 text-sm font-medium"
        >
          <RefreshCw className="size-4" />
          Actualizar
        </button>
      </header>

      {error ? <FieldError message={error} /> : null}

      {roleLoading || loading ? (
        <FieldLoading label="Cargando salidas…" />
      ) : !canOperate ? (
        <FieldEmpty
          title="Sin acceso"
          description="Tu rol no puede ver salidas de inventario."
        />
      ) : (
        <FieldOutboundFeed
          items={items}
          showAllLink={false}
          title="Historial de salidas"
          description="Picking completado · stock descontado"
        />
      )}

      <p className="flex items-start gap-2 text-xs text-[var(--logistica-muted)]">
        <PackageMinus className="mt-0.5 size-3.5 shrink-0" />
        Cada línea negativa corresponde a unidades ya descontadas del almacén
        asignado al pedido.
      </p>
    </div>
  );
}
