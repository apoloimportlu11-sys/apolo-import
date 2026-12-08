"use client";

import dynamic from "next/dynamic";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  Eraser,
  Plus,
  RefreshCw,
  Undo2,
  UserMinus,
  UserPlus,
} from "lucide-react";
import { toast } from "sonner";
import { createBrowserSupabase } from "@/lib/supabase-client";
import { useAdminRole } from "@/hooks/use-admin-role";
import { FieldEmpty, FieldError, FieldLoading } from "@/components/logistica/FieldState";
import {
  assignCoverageZoneUser,
  createCoverageZone,
  fetchCoverageZonesWithAssignments,
  isLogisticsSchemaMissing,
  polygonFromLatLngs,
  unassignCoverageZoneUser,
  updateCoverageZone,
  type CoverageZoneWithAssignments,
} from "@/lib/logistics/coverage-zones";
import {
  fetchAssignableStaff,
  fetchStaffTeams,
  type StaffTeam,
} from "@/lib/logistics/teams";

const CoverageZoneDrawMap = dynamic(
  () => import("@/components/logistica/CoverageZoneDrawMap"),
  {
    ssr: false,
    loading: () => (
      <div className="flex h-[360px] items-center justify-center rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-subtle)] text-sm text-[var(--logistica-muted)] sm:h-[480px]">
        Cargando mapa…
      </div>
    ),
  }
);

const fieldClass =
  "h-10 w-full rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] px-3 text-sm text-[var(--logistica-ink)] focus:border-[var(--logistica-accent)] focus:outline-none";

type DraftPoint = { lat: number; lng: number };

export default function LogisticaZonasPage() {
  const supabase = useMemo(() => createBrowserSupabase(), []);
  const { role, loading: roleLoading, userId } = useAdminRole();
  const canManage = role === "admin" || role === "supervisor";

  const [zones, setZones] = useState<CoverageZoneWithAssignments[]>([]);
  const [teams, setTeams] = useState<StaffTeam[]>([]);
  const [staff, setStaff] = useState<
    Array<{
      id: string;
      name: string;
      email: string;
      role: string;
      is_active: boolean;
      employee_code: string | null;
    }>
  >([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [schemaMissing, setSchemaMissing] = useState(false);
  const [schemaHint, setSchemaHint] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const [selectedZoneId, setSelectedZoneId] = useState<string | null>(null);
  const [drawMode, setDrawMode] = useState(false);
  const [draftPoints, setDraftPoints] = useState<DraftPoint[]>([]);
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [teamId, setTeamId] = useState("");
  const [assignUserId, setAssignUserId] = useState("");

  const selectedZone =
    zones.find((zone) => zone.id === selectedZoneId) || null;

  const load = useCallback(async () => {
    if (roleLoading) return;
    setLoading(true);
    setError(null);
    const [zonesRes, teamsRes, staffRes] = await Promise.all([
      fetchCoverageZonesWithAssignments(supabase),
      fetchStaffTeams(supabase),
      fetchAssignableStaff(supabase),
    ]);
    if (zonesRes.error) {
      if (isLogisticsSchemaMissing(zonesRes.error)) {
        setSchemaMissing(true);
        setSchemaHint(zonesRes.error.message || null);
        setZones([]);
      } else {
        setSchemaMissing(false);
        setSchemaHint(null);
        setError(zonesRes.error.message);
      }
    } else {
      setSchemaMissing(false);
      setSchemaHint(null);
      setZones(zonesRes.data);
      if (!selectedZoneId && zonesRes.data[0]) {
        setSelectedZoneId(zonesRes.data[0].id);
      } else if (
        selectedZoneId &&
        !zonesRes.data.some((z) => z.id === selectedZoneId)
      ) {
        setSelectedZoneId(zonesRes.data[0]?.id || null);
      }
    }
    if (!teamsRes.error) setTeams(teamsRes.data.filter((t) => t.is_active));
    if (!staffRes.error) setStaff(staffRes.data);
    setLoading(false);
  }, [roleLoading, selectedZoneId, supabase]);

  useEffect(() => {
    void load();
  }, [load]);

  const availableStaff = useMemo(() => {
    if (!selectedZone) return staff.filter((s) => s.role === "vendor");
    const taken = new Set(selectedZone.assignments.map((a) => a.user_id));
    return staff.filter((s) => s.role === "vendor" && !taken.has(s.id));
  }, [selectedZone, staff]);

  const startNewZone = () => {
    setSelectedZoneId(null);
    setDrawMode(true);
    setDraftPoints([]);
    setName("");
    setDescription("");
    setTeamId("");
  };

  const handleMapClick = (lat: number, lng: number) => {
    if (!drawMode || !canManage) return;
    setDraftPoints((prev) => [...prev, { lat, lng }]);
  };

  const handleSaveZone = async () => {
    if (!canManage || !userId) return;
    if (draftPoints.length < 3) {
      toast.error("Marca al menos 3 puntos en el mapa");
      return;
    }
    setSaving(true);
    try {
      const geojson = polygonFromLatLngs(draftPoints);
      const created = await createCoverageZone(supabase, {
        name,
        description,
        geojson,
        teamId: teamId || null,
        createdBy: userId,
      });
      toast.success(`Zona «${created.name}» guardada`);
      setDrawMode(false);
      setDraftPoints([]);
      setSelectedZoneId(created.id);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo guardar");
    } finally {
      setSaving(false);
    }
  };

  const handleToggleActive = async (zone: CoverageZoneWithAssignments) => {
    if (!canManage) return;
    setSaving(true);
    try {
      await updateCoverageZone(supabase, zone.id, {
        is_active: !zone.is_active,
      });
      toast.success(zone.is_active ? "Zona desactivada" : "Zona activada");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo actualizar");
    } finally {
      setSaving(false);
    }
  };

  const handleAssign = async () => {
    if (!canManage || !userId || !selectedZone || !assignUserId) return;
    setSaving(true);
    try {
      await assignCoverageZoneUser(supabase, {
        zoneId: selectedZone.id,
        userId: assignUserId,
        assignedBy: userId,
      });
      toast.success("Vendedor asignado a la zona");
      setAssignUserId("");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo asignar");
    } finally {
      setSaving(false);
    }
  };

  const handleUnassign = async (assignmentId: string) => {
    if (!canManage) return;
    setSaving(true);
    try {
      await unassignCoverageZoneUser(supabase, assignmentId);
      toast.success("Asignación quitada");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo quitar");
    } finally {
      setSaving(false);
    }
  };

  if (roleLoading || loading) {
    return <FieldLoading label="Cargando zonas…" />;
  }

  if (!canManage) {
    return (
      <FieldEmpty
        title="Solo supervisión"
        description="Las zonas de cobertura las dibujan admin o supervisor. El vendedor las verá en el mapa de campo cuando estén asignadas."
      />
    );
  }

  if (schemaMissing) {
    return (
      <div className="space-y-3">
        <FieldEmpty
          title="La API aún no ve coverage_zones"
          description="En el mismo proyecto Supabase de esta web: SQL Editor → NOTIFY pgrst, 'reload schema'; → Run (Success. No rows returned). Luego Actualizar. Verifica Table Editor → coverage_zones."
        />
        {schemaHint ? (
          <p className="rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-subtle)] px-3 py-2 font-mono text-xs text-[var(--logistica-muted)]">
            {schemaHint}
          </p>
        ) : null}
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex h-10 items-center gap-2 rounded-md border border-[var(--logistica-line)] px-3 text-sm font-medium"
        >
          <RefreshCw className="size-4" />
          Actualizar
        </button>
      </div>
    );
  }

  if (error) {
    return (
      <div className="space-y-3">
        <FieldError message={error} />
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex h-10 items-center gap-2 rounded-md border border-[var(--logistica-line)] px-3 text-sm font-medium"
        >
          <RefreshCw className="size-4" />
          Reintentar
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-[var(--logistica-ink)]">
            Zonas de cobertura
          </h1>
          <p className="mt-1 max-w-2xl text-sm text-[var(--logistica-muted)]">
            Dibuja el área geográfica a cubrir.{" "}
            <strong className="font-semibold text-[var(--logistica-ink)]">
              Cobertura ≠ establecimientos asignados
            </strong>
            : el vendedor no ve todos los locales de la zona, solo su cartera.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => void load()}
            className="inline-flex h-10 items-center gap-2 rounded-md border border-[var(--logistica-line)] px-3 text-sm font-medium text-[var(--logistica-ink)]"
          >
            <RefreshCw className="size-4" />
            Actualizar
          </button>
          <button
            type="button"
            onClick={startNewZone}
            className="inline-flex h-10 items-center gap-2 rounded-md bg-[var(--logistica-red)] px-3 text-sm font-semibold text-white"
          >
            <Plus className="size-4" />
            Nueva zona
          </button>
        </div>
      </header>

      <div className="grid gap-4 lg:grid-cols-[280px_minmax(0,1fr)]">
        <aside className="space-y-2 rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-3">
          <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--logistica-muted)]">
            Zonas
          </p>
          {zones.length === 0 ? (
            <p className="text-sm text-[var(--logistica-muted)]">
              Aún no hay zonas. Crea «Tambo» u otra área.
            </p>
          ) : (
            <ul className="space-y-1">
              {zones.map((zone) => {
                const active = zone.id === selectedZoneId && !drawMode;
                return (
                  <li key={zone.id}>
                    <button
                      type="button"
                      onClick={() => {
                        setSelectedZoneId(zone.id);
                        setDrawMode(false);
                        setDraftPoints([]);
                      }}
                      className={`flex w-full flex-col rounded-md px-3 py-2 text-left text-sm transition-colors ${
                        active
                          ? "bg-[var(--logistica-red-soft)] font-semibold text-[var(--logistica-red)]"
                          : "hover:bg-[var(--logistica-subtle)]"
                      }`}
                    >
                      <span>{zone.name}</span>
                      <span className="text-[11px] font-normal text-[var(--logistica-muted)]">
                        {zone.assignments.length} asignado
                        {zone.assignments.length === 1 ? "" : "s"}
                        {!zone.is_active ? " · inactiva" : ""}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </aside>

        <div className="space-y-3">
          <CoverageZoneDrawMap
            zones={zones}
            selectedZoneId={drawMode ? null : selectedZoneId}
            draftPoints={draftPoints}
            drawMode={drawMode}
            onMapClick={handleMapClick}
          />

          {drawMode ? (
            <section className="space-y-3 rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4">
              <p className="text-sm text-[var(--logistica-muted)]">
                Haz clic en el mapa para marcar vértices ({draftPoints.length}{" "}
                punto{draftPoints.length === 1 ? "" : "s"}). Mínimo 3.
              </p>
              <div className="grid gap-3 sm:grid-cols-2">
                <label className="block text-sm">
                  <span className="mb-1 block font-medium">Nombre</span>
                  <input
                    className={fieldClass}
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Ej. Tambo"
                  />
                </label>
                <label className="block text-sm">
                  <span className="mb-1 block font-medium">Equipo (opcional)</span>
                  <select
                    className={fieldClass}
                    value={teamId}
                    onChange={(e) => setTeamId(e.target.value)}
                  >
                    <option value="">Sin equipo</option>
                    {teams.map((team) => (
                      <option key={team.id} value={team.id}>
                        {team.name}
                      </option>
                    ))}
                  </select>
                </label>
              </div>
              <label className="block text-sm">
                <span className="mb-1 block font-medium">Descripción</span>
                <input
                  className={fieldClass}
                  value={description}
                  onChange={(e) => setDescription(e.target.value)}
                  placeholder="Calles / referencia (opcional)"
                />
              </label>
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={draftPoints.length === 0 || saving}
                  onClick={() => setDraftPoints((prev) => prev.slice(0, -1))}
                  className="inline-flex h-10 items-center gap-2 rounded-md border border-[var(--logistica-line)] px-3 text-sm font-medium disabled:opacity-50"
                >
                  <Undo2 className="size-4" />
                  Deshacer punto
                </button>
                <button
                  type="button"
                  disabled={draftPoints.length === 0 || saving}
                  onClick={() => setDraftPoints([])}
                  className="inline-flex h-10 items-center gap-2 rounded-md border border-[var(--logistica-line)] px-3 text-sm font-medium disabled:opacity-50"
                >
                  <Eraser className="size-4" />
                  Limpiar
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => {
                    setDrawMode(false);
                    setDraftPoints([]);
                  }}
                  className="inline-flex h-10 items-center gap-2 rounded-md border border-[var(--logistica-line)] px-3 text-sm font-medium"
                >
                  Cancelar
                </button>
                <button
                  type="button"
                  disabled={saving || draftPoints.length < 3 || !name.trim()}
                  onClick={() => void handleSaveZone()}
                  className="inline-flex h-10 items-center gap-2 rounded-md bg-[var(--logistica-red)] px-3 text-sm font-semibold text-white disabled:opacity-50"
                >
                  Guardar zona
                </button>
              </div>
            </section>
          ) : selectedZone ? (
            <section className="space-y-4 rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h2 className="text-base font-semibold text-[var(--logistica-ink)]">
                    {selectedZone.name}
                  </h2>
                  {selectedZone.description ? (
                    <p className="mt-0.5 text-sm text-[var(--logistica-muted)]">
                      {selectedZone.description}
                    </p>
                  ) : null}
                </div>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => void handleToggleActive(selectedZone)}
                  className="h-9 rounded-md border border-[var(--logistica-line)] px-3 text-xs font-semibold"
                >
                  {selectedZone.is_active ? "Desactivar" : "Activar"}
                </button>
              </div>

              <div>
                <p className="mb-2 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--logistica-muted)]">
                  Asignar vendedor
                </p>
                <p className="mb-2 text-xs text-[var(--logistica-muted)]">
                  Asignar la zona no abre la cartera de locales. Solo indica
                  cobertura geográfica.
                </p>
                <div className="flex flex-wrap gap-2">
                  <select
                    className={`${fieldClass} max-w-xs flex-1`}
                    value={assignUserId}
                    onChange={(e) => setAssignUserId(e.target.value)}
                  >
                    <option value="">Elegir vendedor…</option>
                    {availableStaff.map((row) => (
                      <option key={row.id} value={row.id}>
                        {row.name}
                        {row.employee_code ? ` · ${row.employee_code}` : ""}
                      </option>
                    ))}
                  </select>
                  <button
                    type="button"
                    disabled={saving || !assignUserId}
                    onClick={() => void handleAssign()}
                    className="inline-flex h-10 items-center gap-2 rounded-md bg-[var(--logistica-red)] px-3 text-sm font-semibold text-white disabled:opacity-50"
                  >
                    <UserPlus className="size-4" />
                    Asignar
                  </button>
                </div>
              </div>

              {selectedZone.assignments.length === 0 ? (
                <p className="text-sm text-[var(--logistica-muted)]">
                  Nadie asignado todavía.
                </p>
              ) : (
                <ul className="divide-y divide-[var(--logistica-line)] rounded-md border border-[var(--logistica-line)]">
                  {selectedZone.assignments.map((row) => (
                    <li
                      key={row.id}
                      className="flex items-center justify-between gap-2 px-3 py-2 text-sm"
                    >
                      <span>
                        {row.user?.name || row.user_id}
                        {row.user?.employee_code
                          ? ` · ${row.user.employee_code}`
                          : ""}
                      </span>
                      <button
                        type="button"
                        disabled={saving}
                        onClick={() => void handleUnassign(row.id)}
                        className="inline-flex items-center gap-1 rounded-md px-2 py-1 text-xs font-medium text-[var(--logistica-muted)] hover:text-[var(--logistica-red)]"
                      >
                        <UserMinus className="size-3.5" />
                        Quitar
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </section>
          ) : (
            <FieldEmpty
              title="Sin zona seleccionada"
              description="Elige una zona de la lista o crea una nueva dibujando el polígono."
            />
          )}
        </div>
      </div>
    </div>
  );
}
