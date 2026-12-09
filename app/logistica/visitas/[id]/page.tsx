"use client";

import { Suspense, useCallback, useEffect, useMemo, useState } from "react";
import { useParams } from "next/navigation";
import { toast } from "sonner";
import { createBrowserSupabase } from "@/lib/supabase-client";
import { useAdminRole } from "@/hooks/use-admin-role";
import {
  FieldEmpty,
  FieldError,
  FieldLoading,
} from "@/components/logistica/FieldState";
import VisitAuditDetail from "@/components/logistica/VisitAuditDetail";
import {
  fetchVisitAuditDetail,
  validateSalesVisit,
  type VisitAuditDetail as VisitAuditDetailData,
  type VisitValidationStatus,
} from "@/lib/logistics/visit-ops";
import { isLogisticsSchemaMissing } from "@/lib/logistics/field-read";

function VisitAuditPageContent() {
  const params = useParams();
  const visitId = typeof params?.id === "string" ? params.id : "";
  const supabase = useMemo(() => createBrowserSupabase(), []);
  const { role, userId, loading: roleLoading } = useAdminRole();

  const [detail, setDetail] = useState<VisitAuditDetailData | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [missing, setMissing] = useState(false);

  const load = useCallback(async () => {
    if (roleLoading || !visitId) return;
    setLoading(true);
    setError(null);
    try {
      const next = await fetchVisitAuditDetail(supabase, visitId, {
        role,
        userId,
      });
      setDetail(next);
      setMissing(false);
    } catch (e: unknown) {
      const err = e as { message?: string };
      if (isLogisticsSchemaMissing(err) || /sales_visits/i.test(err.message || "")) {
        setMissing(true);
        setDetail(null);
      } else {
        setError(err.message || "No se pudo cargar la visita");
        setDetail(null);
      }
    } finally {
      setLoading(false);
    }
  }, [supabase, visitId, role, userId, roleLoading]);

  useEffect(() => {
    void load();
  }, [load]);

  const canValidate = role === "admin" || role === "supervisor";

  async function handleValidate(status: Exclude<VisitValidationStatus, "pendiente">) {
    if (!userId || !detail || !canValidate) return;
    setSaving(true);
    try {
      await validateSalesVisit(supabase, detail.visit.id, {
        status,
        validatedBy: userId,
        notes: status === "rechazada" ? "Rechazada por supervisor" : null,
      });
      toast.success(status === "aprobada" ? "Visita aprobada" : "Visita rechazada");
      await load();
    } catch (e: unknown) {
      toast.error(e instanceof Error ? e.message : "No se pudo validar");
    } finally {
      setSaving(false);
    }
  }

  if (roleLoading || loading) {
    return <FieldLoading label="Cargando auditoría…" />;
  }

  if (missing) {
    return (
      <FieldEmpty
        title="Visitas no disponibles"
        description="`sales_visits` no está accesible en este entorno."
      />
    );
  }

  if (error) {
    return (
      <div className="mx-auto max-w-3xl space-y-4">
        <FieldError message={error} />
      </div>
    );
  }

  if (!detail) {
    return (
      <FieldEmpty
        title="Visita no encontrada"
        description="Revisa el enlace o vuelve al listado de visitas."
      />
    );
  }

  return (
    <VisitAuditDetail
      detail={detail}
      supabase={supabase}
      userId={userId}
      canValidate={canValidate}
      saving={saving}
      onValidate={(status) => void handleValidate(status)}
    />
  );
}

export default function LogisticaVisitaAuditPage() {
  return (
    <Suspense fallback={<FieldLoading label="Cargando auditoría…" />}>
      <VisitAuditPageContent />
    </Suspense>
  );
}
