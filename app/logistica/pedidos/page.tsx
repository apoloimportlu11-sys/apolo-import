"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Package, RefreshCw } from "lucide-react";
import { createBrowserSupabase } from "@/lib/supabase-client";
import { useAdminRole } from "@/hooks/use-admin-role";
import {
  FieldEmpty,
  FieldError,
  FieldLoading,
} from "@/components/logistica/FieldState";
import FieldOrdersFeed from "@/components/logistica/FieldOrdersFeed";
import {
  fetchFieldOrdersFeed,
  type FieldOrderFeedItem,
} from "@/lib/logistics/field-orders";
import { isLogisticsRole } from "@/lib/logistics-access";

export default function LogisticaPedidosPage() {
  const supabase = useMemo(() => createBrowserSupabase(), []);
  const { role, loading: roleLoading } = useAdminRole();
  const canOperate = isLogisticsRole(role);

  const [items, setItems] = useState<FieldOrderFeedItem[]>([]);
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
      const rows = await fetchFieldOrdersFeed(supabase, { days: 30, limit: 80 });
      setItems(rows);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "No se pudieron cargar los pedidos."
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
            Campo · alistamiento
          </p>
          <h1 className="mt-1.5 font-heading text-2xl font-bold tracking-tight">
            Pedidos de campo
          </h1>
          <p className="mt-1 text-sm text-[var(--logistica-muted)]">
            Detalle de productos por local. Todo permanece en logística.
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
        <FieldLoading label="Cargando pedidos de campo…" />
      ) : !canOperate ? (
        <FieldEmpty
          title="Sin acceso"
          description="Tu rol no puede ver pedidos de campo."
        />
      ) : (
        <FieldOrdersFeed items={items} showAllLink={false} />
      )}

      <p className="flex items-start gap-2 text-xs text-[var(--logistica-muted)]">
        <Package className="mt-0.5 size-3.5 shrink-0" />
        El picking y el descuento de stock se operan en el flujo de almacén; aquí
        solo se consulta qué pidió cada establecimiento.
      </p>
    </div>
  );
}
