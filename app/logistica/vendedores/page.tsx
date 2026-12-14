"use client";

import { useStaffBreaks } from "@/components/logistica/StaffBreaksProvider";
import {
  breakDurationMinutes,
  breakOverdueMinutes,
  breakRemainingMinutes,
  formatBreakClock,
  isBreakActive,
} from "@/lib/logistics/staff-breaks";
import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Copy, Plus, RefreshCw } from "lucide-react";
import { toast } from "sonner";
import { createBrowserSupabase } from "@/lib/supabase-client";
import { useAdminRole } from "@/hooks/use-admin-role";
import { FieldEmpty, FieldError, FieldLoading } from "@/components/logistica/FieldState";
import { isLogisticsSchemaMissing } from "@/lib/logistics/warehouses";
import { buildStaffLoginCode } from "@/lib/logistics/staff-login-code";
import { StaffBadgeDialog } from "@/components/logistica/StaffBadgeDialog";

type FieldRole = "vendor" | "supervisor" | "repartidor";

type StaffRow = {
  id: string;
  name: string;
  email: string;
  role: FieldRole;
  is_active: boolean;
  phone: string | null;
  document_id: string | null;
  employee_code: string | null;
  job_title: string | null;
  hire_date: string | null;
  photo_url: string | null;
  must_change_password: boolean;
};

type IssuedAccess = {
  title: string;
  loginCode: string;
  accessKey: string;
};

type RouteProgress = { total: number; visited: number; kind: "campo" | "reparto" };

type RoleFilter = "todos" | FieldRole;

const ROLE_LABEL: Record<FieldRole, string> = {
  vendor: "Vendedor",
  supervisor: "Supervisor",
  repartidor: "Repartidor",
};

const FILTER_LABEL: Record<RoleFilter, string> = {
  todos: "Todos",
  vendor: "Vendedores",
  repartidor: "Repartidores",
  supervisor: "Supervisores",
};

const fieldClass =
  "h-10 w-full rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] px-3 text-sm text-[var(--logistica-ink)] focus:border-[var(--logistica-accent)] focus:outline-none";

export default function LogisticaVendedoresPage() {
  const supabase = useMemo(() => createBrowserSupabase(), []);
  const { role, loading: roleLoading } = useAdminRole();
  const canManage = role === "admin" || role === "supervisor";
  const roleOptions: FieldRole[] =
    role === "admin" ? ["vendor", "supervisor", "repartidor"] : ["vendor", "repartidor"];

  const [rows, setRows] = useState<StaffRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [photoPending, setPhotoPending] = useState(false);
  const [formOpen, setFormOpen] = useState(false);
  const [saving, setSaving] = useState(false);
  const [issued, setIssued] = useState<IssuedAccess | null>(null);
  const [badge, setBadge] = useState<StaffRow | null>(null);
  const [routesToday, setRoutesToday] = useState<Record<string, RouteProgress>>({});
  const [roleFilter, setRoleFilter] = useState<RoleFilter>("todos");
  const { byUser: breakByUser, now: breakNow } = useStaffBreaks();

  const load = useCallback(async () => {
    if (roleLoading) return;
    setLoading(true);
    setError(null);
    const query = (columns: string) =>
      supabase.from("users").select(columns).in("role", ["vendor", "supervisor", "repartidor"]).order("name");
    let photosPending = false;
    let { data, error: readError } = await query(
      "id,name,email,role,is_active,phone,document_id,employee_code,job_title,hire_date,photo_url,must_change_password,deactivated_at"
    );
    if (readError && /photo_url|hire_date/i.test(readError.message)) {
      photosPending = true;
      const retry = await query(
        "id,name,email,role,is_active,phone,document_id,employee_code,job_title,must_change_password,deactivated_at"
      );
      data = retry.data;
      readError = retry.error;
    }
    if (readError) {
      if (isLogisticsSchemaMissing(readError) || /column|must_change_password|employee_code/i.test(readError.message)) {
        setSchemaMissing(true);
        setPhotoPending(false);
        setRows([]);
      } else {
        setError(readError.message);
      }
    } else {
      setSchemaMissing(false);
      setPhotoPending(photosPending);
      setRows(
        ((data || []) as unknown as Array<Omit<StaffRow, "hire_date" | "photo_url"> & Partial<Pick<StaffRow, "hire_date" | "photo_url">>>).map(
          (row) => ({ ...row, hire_date: row.hire_date ?? null, photo_url: row.photo_url ?? null })
        )
      );
      const today = new Date();
      const routeDate = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, "0")}-${String(today.getDate()).padStart(2, "0")}`;
      const progress: Record<string, RouteProgress> = {};

      const [fieldRoutes, deliveryRoutes] = await Promise.all([
        supabase
          .from("field_routes")
          .select("id,seller_user_id,status")
          .eq("route_date", routeDate)
          .neq("status", "cancelada"),
        supabase
          .from("delivery_routes")
          .select("id,driver_user_id,status")
          .eq("route_date", routeDate)
          .neq("status", "cancelada"),
      ]);

      if (!fieldRoutes.error && fieldRoutes.data?.length) {
        const routeIds = fieldRoutes.data.map((route) => route.id as string);
        const stops = await supabase
          .from("field_route_stops")
          .select("route_id,status")
          .in("route_id", routeIds);
        for (const route of fieldRoutes.data) {
          const sellerId = route.seller_user_id as string;
          const own = (stops.data || []).filter((stop) => stop.route_id === route.id);
          const current = progress[sellerId] || { total: 0, visited: 0, kind: "campo" as const };
          current.total += own.length;
          current.visited += own.filter((stop) => stop.status === "visitado").length;
          current.kind = "campo";
          progress[sellerId] = current;
        }
      }

      if (!deliveryRoutes.error && deliveryRoutes.data?.length) {
        const routeIds = deliveryRoutes.data.map((route) => route.id as string);
        const stops = await supabase
          .from("route_stops")
          .select("route_id,status")
          .in("route_id", routeIds);
        for (const route of deliveryRoutes.data) {
          const driverId = route.driver_user_id as string | null;
          if (!driverId) continue;
          const own = (stops.data || []).filter((stop) => stop.route_id === route.id);
          const current = progress[driverId] || {
            total: 0,
            visited: 0,
            kind: "reparto" as const,
          };
          current.total += own.length;
          current.visited += own.filter((stop) =>
            ["entregado", "parcial", "fallido"].includes(String(stop.status))
          ).length;
          current.kind = "reparto";
          progress[driverId] = current;
        }
      }

      setRoutesToday(progress);
    }
    setLoading(false);
  }, [supabase, roleLoading]);

  useEffect(() => {
    void load();
  }, [load]);

  const filteredRows = useMemo(() => {
    if (roleFilter === "todos") return rows;
    return rows.filter((row) => row.role === roleFilter);
  }, [rows, roleFilter]);

  const counts = useMemo(() => {
    const base: Record<RoleFilter, number> = {
      todos: rows.length,
      vendor: 0,
      repartidor: 0,
      supervisor: 0,
    };
    for (const row of rows) base[row.role] += 1;
    return base;
  }, [rows]);

  async function createStaff(values: {
    name: string;
    role: FieldRole;
    documentId: string;
    phone: string;
  }) {
    setSaving(true);
    try {
      const response = await fetch("/api/logistica/personal", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(values),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || "No se pudo crear la ficha.");
      setIssued({
        title: payload.user?.name || values.name,
        loginCode: payload.loginCode || "",
        accessKey: payload.accessKey || "",
      });
      setFormOpen(false);
      toast.success("Ficha creada. Copia el usuario y la clave ahora.");
      await load();
    } catch (caught) {
      toast.error(caught instanceof Error ? caught.message : "No se pudo crear la ficha.");
    } finally {
      setSaving(false);
    }
  }

  async function reissue(row: StaffRow) {
    const response = await fetch("/api/logistica/personal/codigo", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: row.id }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      toast.error(payload.message || "No se pudo emitir la clave.");
      return;
    }
    setIssued({
      title: `${row.name} · clave nueva`,
      loginCode: payload.loginCode || row.employee_code || "",
      accessKey: payload.accessKey || "",
    });
    toast.success("Clave nueva. La anterior ya no sirve.");
    await load();
  }

  async function setActive(row: StaffRow, active: boolean) {
    const response = await fetch("/api/logistica/personal", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ userId: row.id, active }),
    });
    const payload = await response.json().catch(() => ({}));
    if (!response.ok) {
      toast.error(payload.message || "No se pudo cambiar el estado.");
      return;
    }
    toast.success(active ? `${row.name} quedó activo.` : `${row.name} quedó inactivo.`);
    await load();
  }

  return (
    <div className="mx-auto max-w-5xl space-y-5">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--logistica-accent)]">
            Campo y despacho
          </p>
          <h1 className="mt-1 font-heading text-2xl font-bold tracking-tight sm:text-3xl">
            Personal
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-[var(--logistica-muted)]">
            Vendedores y repartidores. El usuario sale del nombre y del DNI y no
            cambia. La clave se muestra una sola vez. Con eso entran a su app
            (vendedor o repartidor), confirman teléfono y suben la foto del carnet.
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
          {canManage && !schemaMissing ? (
            <button
              type="button"
              onClick={() => setFormOpen((open) => !open)}
              className="inline-flex items-center gap-2 rounded-md bg-[var(--logistica-cta)] px-3 py-2 text-sm font-semibold text-[var(--logistica-on-cta)]"
            >
              <Plus className="size-4" />
              Nuevo
            </button>
          ) : null}
        </div>
      </header>

      <div className="flex flex-wrap gap-2">
        {(Object.keys(FILTER_LABEL) as RoleFilter[]).map((key) => (
          <button
            key={key}
            type="button"
            onClick={() => setRoleFilter(key)}
            className={`inline-flex h-8 items-center rounded-full px-3 text-xs font-semibold transition-colors ${
              roleFilter === key
                ? "bg-[var(--logistica-red)] text-white"
                : "border border-[var(--logistica-line)] text-[var(--logistica-ink)]"
            }`}
          >
            {FILTER_LABEL[key]}
            <span className="ml-1 tabular-nums opacity-80">{counts[key]}</span>
          </button>
        ))}
      </div>

      {issued ? (
        <div className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4">
          <p className="text-sm font-semibold text-[var(--logistica-ink)]">{issued.title}</p>
          <p className="mt-1 text-xs text-[var(--logistica-muted)]">
            Anota la clave ahora. No queda guardada en la ficha y no se vuelve a mostrar.
          </p>
          <p className="mb-1 mt-3 text-xs text-[var(--logistica-muted)]">Usuario</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input readOnly value={issued.loginCode} aria-label="Usuario permanente" className={`${fieldClass} font-mono text-xs`} />
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(issued.loginCode);
                toast.success("Usuario copiado");
              }}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-[var(--logistica-line)] px-3 text-sm"
            >
              <Copy className="size-4" />
              Copiar usuario
            </button>
          </div>
          <p className="mb-1 mt-3 text-xs text-[var(--logistica-muted)]">Clave</p>
          <div className="flex flex-col gap-2 sm:flex-row">
            <input readOnly value={issued.accessKey} aria-label="Clave de acceso" className={`${fieldClass} font-mono text-xs`} />
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(issued.accessKey);
                toast.success("Clave copiada");
              }}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-md border border-[var(--logistica-line)] px-3 text-sm"
            >
              <Copy className="size-4" />
              Copiar clave
            </button>
          </div>
        </div>
      ) : null}

      {formOpen && canManage ? (
        <StaffForm
          roleOptions={roleOptions}
          defaultRole={
            roleFilter === "repartidor" || roleFilter === "vendor" || roleFilter === "supervisor"
              ? roleFilter
              : roleOptions[0]
          }
          saving={saving}
          onCancel={() => setFormOpen(false)}
          onSubmit={createStaff}
        />
      ) : null}

      {photoPending ? (
        <p className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-subtle)] px-4 py-3 text-sm text-[var(--logistica-ink)]">
          Ejecuta logistica/sql/014_staff_photo.sql en Supabase para guardar la foto y abrir el carnet. Las fichas y las claves siguen funcionando.
        </p>
      ) : null}

      {error ? <FieldError message={error} /> : null}

      {loading || roleLoading ? (
        <FieldLoading label="Consultando personal…" />
      ) : schemaMissing ? (
        <FieldEmpty
          title="Falta el perfil de personal"
          description="Ejecuta logistica/sql/012_staff_profile.sql y 014_staff_photo.sql en Supabase."
        />
      ) : filteredRows.length === 0 ? (
        <FieldEmpty
          title={
            roleFilter === "repartidor"
              ? "Sin repartidores"
              : roleFilter === "vendor"
                ? "Sin vendedores"
                : "Sin personal de campo"
          }
          description={
            roleFilter === "repartidor"
              ? "Crea una ficha con rol Repartidor. Luego asígnale pedidos en Reparto."
              : "Crea la primera ficha. La persona entra a la app con el usuario y la clave, y ahí completa la foto."
          }
        />
      ) : (
        <ul className="space-y-3">
          {filteredRows.map((row) => {
            const pending = row.must_change_password;
            const status = pending ? "Pendiente" : !row.is_active ? "Inactivo" : row.photo_url ? "Activo" : "Sin foto";
            const allowed =
              role === "admin" ||
              (role === "supervisor" && (row.role === "vendor" || row.role === "repartidor"));
            const isDriver = row.role === "repartidor";
            const routeInfo = routesToday[row.id];
            const rowBreak = breakByUser.get(row.id);
            return (
              <li key={row.id} className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="font-semibold text-[var(--logistica-ink)]">{row.name}</p>
                    <p className="mt-1 text-sm text-[var(--logistica-muted)]">
                      {ROLE_LABEL[row.role] || row.role}
                      {row.employee_code ? ` · ${row.employee_code}` : ""}
                      {row.job_title ? ` · ${row.job_title}` : ""}
                    </p>
                    {row.email.includes("@personal.apolo.invalid") ? null : (
                      <p className="mt-1 text-sm text-[var(--logistica-ink)]">{row.email}</p>
                    )}
                    <p className="mt-1 text-xs text-[var(--logistica-faint)]">
                      {[row.phone, row.document_id].filter(Boolean).join(" · ") || "Sin teléfono ni documento"}
                    </p>
                    <p className="mt-1 text-xs text-[var(--logistica-ink)]">
                      {routeInfo
                        ? isDriver || routeInfo.kind === "reparto"
                          ? `Reparto hoy: ${routeInfo.visited} de ${routeInfo.total} paradas`
                          : `Ruta de hoy: ${routeInfo.visited} de ${routeInfo.total} visitadas`
                        : isDriver
                          ? "Sin ruta de reparto hoy"
                          : "Sin ruta hoy"}
                      {row.photo_url ? " · Carnet con foto" : " · Carnet sin foto"}
                    </p>
                    {rowBreak && (isBreakActive(rowBreak) || rowBreak.counts) ? (
                      <p className="mt-1.5 text-xs">
                        {isBreakActive(rowBreak) ? (
                          breakOverdueMinutes(rowBreak, breakNow) > 0 ? (
                            <span className="inline-flex rounded-full bg-[var(--logistica-red-soft)] px-2 py-0.5 font-semibold text-[var(--logistica-red)]">
                              Receso excedido +{breakOverdueMinutes(rowBreak, breakNow)} min
                            </span>
                          ) : (
                            <span className="inline-flex rounded-full bg-amber-100 px-2 py-0.5 font-semibold text-amber-800">
                              En receso · quedan {breakRemainingMinutes(rowBreak, breakNow)} min (vuelve {formatBreakClock(rowBreak.plannedEndAt)})
                            </span>
                          )
                        ) : (
                          <span className="text-[var(--logistica-muted)]">
                            Almorzó {formatBreakClock(rowBreak.startedAt)}–{rowBreak.endedAt ? formatBreakClock(rowBreak.endedAt) : ""} · {breakDurationMinutes(rowBreak)} min
                          </span>
                        )}
                      </p>
                    ) : null}
                  </div>
                  <span className="rounded-full bg-[var(--logistica-subtle)] px-2.5 py-1 text-xs font-medium text-[var(--logistica-ink)]">
                    {status}
                  </span>
                </div>
                {canManage && allowed ? (
                  <div className="mt-3 flex flex-wrap gap-2">
                    {isDriver ? (
                      <>
                        <Link
                          href="/logistica/reparto"
                          className="inline-flex h-8 items-center rounded-full border border-[var(--logistica-line)] px-3 text-xs text-[var(--logistica-ink)]"
                        >
                          Asignar reparto
                        </Link>
                        <Link
                          href={`/logistica/mapa?repartidor=${row.id}`}
                          className="inline-flex h-8 items-center rounded-full border border-[var(--logistica-line)] px-3 text-xs text-[var(--logistica-ink)]"
                        >
                          Ver seguimiento
                        </Link>
                      </>
                    ) : (
                      <>
                        <Link
                          href={`/logistica/cartera?vendedor=${row.id}`}
                          className="inline-flex h-8 items-center rounded-full border border-[var(--logistica-line)] px-3 text-xs text-[var(--logistica-ink)]"
                        >
                          Cartera
                        </Link>
                        <Link
                          href={`/logistica/rutas?vendedor=${row.id}`}
                          className="inline-flex h-8 items-center rounded-full border border-[var(--logistica-line)] px-3 text-xs text-[var(--logistica-ink)]"
                        >
                          Asignar ruta
                        </Link>
                        <Link
                          href={`/logistica/mapa?vendedor=${row.id}`}
                          className="inline-flex h-8 items-center rounded-full border border-[var(--logistica-line)] px-3 text-xs text-[var(--logistica-ink)]"
                        >
                          Ver seguimiento
                        </Link>
                        <Link
                          href={`/logistica/reportes?vendedor=${row.id}`}
                          className="inline-flex h-8 items-center rounded-full border border-[var(--logistica-line)] px-3 text-xs text-[var(--logistica-ink)]"
                        >
                          Ventas
                        </Link>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => void reissue(row)}
                      className="h-8 rounded-full border border-[var(--logistica-line)] px-3 text-xs text-[var(--logistica-ink)]"
                    >
                      Nueva clave
                    </button>
                    {row.photo_url ? (
                      <button
                        type="button"
                        onClick={() => setBadge(row)}
                        className="h-8 rounded-full border border-[var(--logistica-line)] px-3 text-xs text-[var(--logistica-ink)]"
                      >
                        Ver carnet
                      </button>
                    ) : null}
                    {row.is_active ? (
                      <button
                        type="button"
                        onClick={() => void setActive(row, false)}
                        className="h-8 rounded-full border border-[var(--logistica-line)] px-3 text-xs text-[var(--logistica-ink)]"
                      >
                        Desactivar
                      </button>
                    ) : !pending ? (
                      <button
                        type="button"
                        onClick={() => void setActive(row, true)}
                        className="h-8 rounded-full border border-[var(--logistica-line)] px-3 text-xs text-[var(--logistica-ink)]"
                      >
                        Reactivar
                      </button>
                    ) : null}
                  </div>
                ) : null}
              </li>
            );
          })}
        </ul>
      )}
      {badge?.photo_url ? (
        <StaffBadgeDialog
          person={{
            name: badge.name,
            jobTitle: badge.job_title || ROLE_LABEL[badge.role],
            employeeCode: badge.employee_code || "",
            hireDate: badge.hire_date,
            photoUrl: badge.photo_url,
          }}
          onClose={() => setBadge(null)}
        />
      ) : null}
    </div>
  );
}

function StaffForm({
  roleOptions,
  defaultRole,
  saving,
  onCancel,
  onSubmit,
}: {
  roleOptions: FieldRole[];
  defaultRole?: FieldRole;
  saving: boolean;
  onCancel: () => void;
  onSubmit: (values: {
    name: string;
    role: FieldRole;
    documentId: string;
    phone: string;
  }) => void;
}) {
  const [name, setName] = useState("");
  const [nombres, setNombres] = useState("");
  const [apellidoPaterno, setApellidoPaterno] = useState("");
  const [apellidoMaterno, setApellidoMaterno] = useState("");
  const [staffRole, setStaffRole] = useState<FieldRole>(
    defaultRole && roleOptions.includes(defaultRole) ? defaultRole : roleOptions[0] || "vendor"
  );
  const [documentId, setDocumentId] = useState("");
  const [verifiedDni, setVerifiedDni] = useState<string | null>(null);
  const [consulting, setConsulting] = useState(false);
  const [phone, setPhone] = useState("");
  const needsIdentity = staffRole === "vendor" || staffRole === "repartidor";
  const dni = documentId.replace(/\D/g, "");
  const identityReady = !needsIdentity || verifiedDni === dni;
  const loginCode =
    name.trim() && identityReady
      ? buildStaffLoginCode({
          nombres,
          apellidoPaterno,
          apellidoMaterno,
          name,
          documentId: dni,
        })
      : "";

  async function consultDni() {
    if (!/^\d{8}$/.test(dni)) {
      toast.error("El DNI debe tener 8 dígitos.");
      return;
    }
    setConsulting(true);
    try {
      const response = await fetch("/api/logistica/personal/reniec", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ documentId: dni }),
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok) throw new Error(payload.message || "No se pudo consultar el DNI.");
      setName(payload.name || "");
      setNombres(payload.nombres || "");
      setApellidoPaterno(payload.apellidoPaterno || "");
      setApellidoMaterno(payload.apellidoMaterno || "");
      setDocumentId(payload.documentId || dni);
      setVerifiedDni(payload.documentId || dni);
      toast.success("Nombre confirmado con RENIEC");
    } catch (caught) {
      setVerifiedDni(null);
      setNombres("");
      setApellidoPaterno("");
      setApellidoMaterno("");
      toast.error(caught instanceof Error ? caught.message : "No se pudo consultar el DNI.");
    } finally {
      setConsulting(false);
    }
  }

  return (
    <form
      className="grid gap-3 rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4 sm:grid-cols-2"
      onSubmit={(event) => {
        event.preventDefault();
        if (!identityReady) {
          toast.error("Consulta el DNI en RENIEC antes de crear la ficha.");
          return;
        }
        onSubmit({ name, role: staffRole, documentId: dni || documentId, phone });
      }}
    >
      <label className="text-xs text-[var(--logistica-muted)]">
        Rol
        <select
          value={staffRole}
          onChange={(event) => {
            setStaffRole(event.target.value as FieldRole);
            setVerifiedDni(null);
            setName("");
            setNombres("");
            setApellidoPaterno("");
            setApellidoMaterno("");
          }}
          className={`${fieldClass} mt-1`}
        >
          {roleOptions.map((option) => (
            <option key={option} value={option}>
              {ROLE_LABEL[option]}
            </option>
          ))}
        </select>
      </label>
      <div className="text-xs text-[var(--logistica-muted)]">
        <span>{needsIdentity ? "DNI" : "Documento"}</span>
        <div className="mt-1 flex gap-2">
          <input
            required={needsIdentity}
            aria-label={needsIdentity ? "DNI" : "Documento"}
            inputMode="numeric"
            maxLength={8}
            value={documentId}
            onChange={(event) => {
              const digits = event.target.value.replace(/\D/g, "").slice(0, 8);
              setDocumentId(digits);
              if (digits !== verifiedDni) {
                setVerifiedDni(null);
                setNombres("");
                setApellidoPaterno("");
                setApellidoMaterno("");
              }
            }}
            className={fieldClass}
          />
          {needsIdentity ? (
            <button
              type="button"
              onClick={() => void consultDni()}
              disabled={consulting || dni.length !== 8}
              className="h-10 shrink-0 rounded-md border border-[var(--logistica-line)] px-3 text-sm font-medium text-[var(--logistica-ink)] disabled:opacity-40"
            >
              {consulting ? "Consultando…" : "Consultar"}
            </button>
          ) : null}
        </div>
      </div>
      <label className="text-xs text-[var(--logistica-muted)] sm:col-span-2">
        Nombre
        <input
          required
          readOnly={needsIdentity}
          value={name}
          onChange={(event) => setName(event.target.value)}
          placeholder={needsIdentity ? "Sale de RENIEC al consultar el DNI" : ""}
          className={`${fieldClass} mt-1 ${needsIdentity ? "bg-[var(--logistica-subtle)]" : ""}`}
        />
        {needsIdentity ? (
          <span className="mt-1 block text-[11px] text-[var(--logistica-faint)]">
            {verifiedDni === dni ? "Nombre oficial de RENIEC. No se edita." : "Consulta el DNI para completar el nombre."}
          </span>
        ) : null}
      </label>
      <label className="text-xs text-[var(--logistica-muted)]">
        Usuario
        <input
          readOnly
          value={loginCode}
          placeholder="LUISCARCUNMEN753"
          className={`${fieldClass} mt-1 bg-[var(--logistica-subtle)] font-mono text-xs`}
        />
        <span className="mt-1 block text-[11px] text-[var(--logistica-faint)]">Mayúsculas. Primer nombre completo y 3 letras del resto.</span>
      </label>
      <label className="text-xs text-[var(--logistica-muted)]">
        Teléfono
        <input value={phone} onChange={(event) => setPhone(event.target.value)} className={`${fieldClass} mt-1`} />
      </label>
      <div className="flex gap-2 sm:col-span-2">
        <button
          type="submit"
          disabled={saving || !identityReady}
          className="inline-flex h-10 items-center rounded-md bg-[var(--logistica-cta)] px-4 text-sm font-semibold text-[var(--logistica-on-cta)] disabled:opacity-40"
        >
          {saving ? "Creando…" : "Crear ficha"}
        </button>
        <button type="button" onClick={onCancel} className="h-10 rounded-md border border-[var(--logistica-line)] px-4 text-sm">
          Cancelar
        </button>
      </div>
    </form>
  );
}
