"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { Plus, RefreshCw, UserMinus, UserPlus } from "lucide-react";
import { toast } from "sonner";
import { createBrowserSupabase } from "@/lib/supabase-client";
import { useAdminRole } from "@/hooks/use-admin-role";
import { FieldEmpty, FieldError, FieldLoading } from "@/components/logistica/FieldState";
import {
  addStaffTeamMember,
  createStaffTeam,
  fetchAssignableStaff,
  fetchStaffTeamsWithMembers,
  isLogisticsSchemaMissing,
  removeStaffTeamMember,
  updateStaffTeam,
  type StaffTeamMemberRole,
  type StaffTeamWithMembers,
} from "@/lib/logistics/teams";

const fieldClass =
  "h-10 w-full rounded-md border border-[var(--logistica-line)] bg-[var(--logistica-surface)] px-3 text-sm text-[var(--logistica-ink)] focus:border-[var(--logistica-accent)] focus:outline-none";

const ROLE_LABEL: Record<StaffTeamMemberRole, string> = {
  supervisor: "Supervisor",
  vendor: "Vendedor",
  repartidor: "Repartidor",
};

export default function LogisticaEquiposPage() {
  const supabase = useMemo(() => createBrowserSupabase(), []);
  const { role, loading: roleLoading, userId } = useAdminRole();
  const isAdmin = role === "admin";
  const canManageMembers = role === "admin" || role === "supervisor";

  const [teams, setTeams] = useState<StaffTeamWithMembers[]>([]);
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
  const [saving, setSaving] = useState(false);

  const [name, setName] = useState("");
  const [zone, setZone] = useState("");
  const [selectedTeamId, setSelectedTeamId] = useState<string | null>(null);
  const [memberUserId, setMemberUserId] = useState("");
  const [memberRole, setMemberRole] = useState<StaffTeamMemberRole>("vendor");

  const selectedTeam = teams.find((team) => team.id === selectedTeamId) || null;

  const load = useCallback(async () => {
    if (roleLoading) return;
    setLoading(true);
    setError(null);
    const [teamsRes, staffRes] = await Promise.all([
      fetchStaffTeamsWithMembers(supabase),
      fetchAssignableStaff(supabase),
    ]);
    if (teamsRes.error) {
      if (isLogisticsSchemaMissing(teamsRes.error)) {
        setSchemaMissing(true);
        setTeams([]);
      } else {
        setSchemaMissing(false);
        setError(teamsRes.error.message);
      }
    } else {
      setSchemaMissing(false);
      setTeams(teamsRes.data);
      if (!selectedTeamId && teamsRes.data[0]) {
        setSelectedTeamId(teamsRes.data[0].id);
      } else if (
        selectedTeamId &&
        !teamsRes.data.some((team) => team.id === selectedTeamId)
      ) {
        setSelectedTeamId(teamsRes.data[0]?.id || null);
      }
    }
    if (!staffRes.error) setStaff(staffRes.data);
    setLoading(false);
  }, [roleLoading, selectedTeamId, supabase]);

  useEffect(() => {
    void load();
  }, [load]);

  const availableStaff = useMemo(() => {
    if (!selectedTeam) return staff;
    const taken = new Set(selectedTeam.members.map((m) => m.user_id));
    return staff.filter((row) => !taken.has(row.id));
  }, [selectedTeam, staff]);

  async function handleCreateTeam() {
    if (!isAdmin) return;
    setSaving(true);
    try {
      const team = await createStaffTeam(supabase, {
        name,
        zone,
        createdBy: userId || null,
      });
      toast.success(`Equipo «${team.name}» creado`);
      setName("");
      setZone("");
      setSelectedTeamId(team.id);
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo crear");
    } finally {
      setSaving(false);
    }
  }

  async function handleToggleActive(team: StaffTeamWithMembers) {
    if (!isAdmin) return;
    setSaving(true);
    try {
      await updateStaffTeam(supabase, team.id, { is_active: !team.is_active });
      toast.success(team.is_active ? "Equipo desactivado" : "Equipo activado");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo actualizar");
    } finally {
      setSaving(false);
    }
  }

  async function handleAddMember() {
    if (!canManageMembers || !selectedTeamId || !memberUserId) return;
    setSaving(true);
    try {
      await addStaffTeamMember(supabase, {
        teamId: selectedTeamId,
        userId: memberUserId,
        memberRole,
      });
      toast.success("Miembro agregado");
      setMemberUserId("");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo agregar");
    } finally {
      setSaving(false);
    }
  }

  async function handleRemoveMember(memberId: string) {
    if (!canManageMembers) return;
    setSaving(true);
    try {
      await removeStaffTeamMember(supabase, memberId);
      toast.success("Miembro quitado");
      await load();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "No se pudo quitar");
    } finally {
      setSaving(false);
    }
  }

  if (roleLoading || loading) return <FieldLoading label="Cargando equipos…" />;
  if (schemaMissing) {
    return (
      <FieldEmpty
        title="Falta la migración de equipos"
        description="Ejecuta en Supabase SQL Editor: logistica/sql/016_staff_teams.sql"
      />
    );
  }
  if (error) return <FieldError message={error} onRetry={() => void load()} />;

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <p className="text-xs font-semibold uppercase tracking-[0.14em] text-[var(--logistica-muted)]">
            Fase C
          </p>
          <h1 className="text-2xl font-semibold text-[var(--logistica-ink)]">Equipos</h1>
          <p className="mt-1 max-w-2xl text-sm text-[var(--logistica-muted)]">
            Relaciona supervisores con vendedores. Tras aplicar{" "}
            <code className="text-xs">017_team_scope_rls.sql</code>, el supervisor solo
            ve la cartera y visitas de su equipo. El administrador sigue viendo todo.
          </p>
        </div>
        <button
          type="button"
          onClick={() => void load()}
          className="inline-flex h-10 items-center gap-2 rounded-md border border-[var(--logistica-line)] px-3 text-sm text-[var(--logistica-ink)]"
        >
          <RefreshCw className="h-4 w-4" />
          Actualizar
        </button>
      </header>

      {isAdmin ? (
        <section className="rounded-xl border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4">
          <h2 className="text-sm font-semibold text-[var(--logistica-ink)]">Nuevo equipo</h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-[1fr_1fr_auto]">
            <input
              className={fieldClass}
              placeholder="Nombre (ej. Zona Centro)"
              value={name}
              onChange={(e) => setName(e.target.value)}
            />
            <input
              className={fieldClass}
              placeholder="Zona (opcional)"
              value={zone}
              onChange={(e) => setZone(e.target.value)}
            />
            <button
              type="button"
              disabled={saving || !name.trim()}
              onClick={() => void handleCreateTeam()}
              className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[var(--logistica-red)] px-4 text-sm font-medium text-white disabled:opacity-50"
            >
              <Plus className="h-4 w-4" />
              Crear
            </button>
          </div>
        </section>
      ) : null}

      {!teams.length ? (
        <FieldEmpty
          title="Sin equipos"
          description={
            isAdmin
              ? "Crea el primer equipo y agrega un supervisor y sus vendedores."
              : "Aún no perteneces a ningún equipo. Pide a un administrador que te asigne."
          }
        />
      ) : (
        <div className="grid gap-4 lg:grid-cols-[280px_1fr]">
          <aside className="space-y-2">
            {teams.map((team) => {
              const active = team.id === selectedTeamId;
              return (
                <button
                  key={team.id}
                  type="button"
                  onClick={() => setSelectedTeamId(team.id)}
                  className={`w-full rounded-xl border px-3 py-3 text-left transition-colors ${
                    active
                      ? "border-[var(--logistica-red)] bg-[var(--logistica-red)]/5"
                      : "border-[var(--logistica-line)] bg-[var(--logistica-surface)]"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-[var(--logistica-ink)]">{team.name}</span>
                    <span
                      className={`text-[10px] font-semibold uppercase tracking-wide ${
                        team.is_active ? "text-emerald-700" : "text-[var(--logistica-muted)]"
                      }`}
                    >
                      {team.is_active ? "Activo" : "Inactivo"}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-[var(--logistica-muted)]">
                    {team.zone || "Sin zona"} · {team.members.length} miembro
                    {team.members.length === 1 ? "" : "s"}
                  </p>
                </button>
              );
            })}
          </aside>

          {selectedTeam ? (
            <section className="rounded-xl border border-[var(--logistica-line)] bg-[var(--logistica-surface)] p-4">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <h2 className="text-lg font-semibold text-[var(--logistica-ink)]">
                    {selectedTeam.name}
                  </h2>
                  <p className="text-sm text-[var(--logistica-muted)]">
                    {selectedTeam.zone || "Sin zona asignada"}
                  </p>
                </div>
                {isAdmin ? (
                  <button
                    type="button"
                    disabled={saving}
                    onClick={() => void handleToggleActive(selectedTeam)}
                    className="h-9 rounded-md border border-[var(--logistica-line)] px-3 text-xs font-medium text-[var(--logistica-ink)]"
                  >
                    {selectedTeam.is_active ? "Desactivar" : "Activar"}
                  </button>
                ) : null}
              </div>

              {canManageMembers ? (
                <div className="mt-4 grid gap-2 sm:grid-cols-[1fr_160px_auto]">
                  <select
                    className={fieldClass}
                    value={memberUserId}
                    onChange={(e) => {
                      const id = e.target.value;
                      setMemberUserId(id);
                      const person = availableStaff.find((row) => row.id === id);
                      if (person?.role === "supervisor") setMemberRole("supervisor");
                      else if (person?.role === "repartidor") setMemberRole("repartidor");
                      else setMemberRole("vendor");
                    }}
                  >
                    <option value="">Elegir persona…</option>
                    {availableStaff.map((row) => (
                      <option key={row.id} value={row.id}>
                        {row.name} · {row.role}
                        {row.employee_code ? ` · ${row.employee_code}` : ""}
                      </option>
                    ))}
                  </select>
                  <select
                    className={fieldClass}
                    value={memberRole}
                    onChange={(e) => setMemberRole(e.target.value as StaffTeamMemberRole)}
                  >
                    <option value="vendor">Vendedor</option>
                    <option value="supervisor">Supervisor</option>
                    <option value="repartidor">Repartidor</option>
                  </select>
                  <button
                    type="button"
                    disabled={saving || !memberUserId}
                    onClick={() => void handleAddMember()}
                    className="inline-flex h-10 items-center justify-center gap-2 rounded-md bg-[var(--logistica-ink)] px-3 text-sm font-medium text-white disabled:opacity-50"
                  >
                    <UserPlus className="h-4 w-4" />
                    Agregar
                  </button>
                </div>
              ) : null}

              <ul className="mt-4 divide-y divide-[var(--logistica-line)]">
                {!selectedTeam.members.length ? (
                  <li className="py-6 text-sm text-[var(--logistica-muted)]">
                    Sin miembros todavía.
                  </li>
                ) : (
                  selectedTeam.members.map((member) => (
                    <li
                      key={member.id}
                      className="flex flex-wrap items-center justify-between gap-2 py-3"
                    >
                      <div>
                        <p className="font-medium text-[var(--logistica-ink)]">
                          {member.user?.name || member.user_id}
                        </p>
                        <p className="text-xs text-[var(--logistica-muted)]">
                          {ROLE_LABEL[member.member_role]}
                          {member.user?.employee_code
                            ? ` · ${member.user.employee_code}`
                            : ""}
                          {member.user && !member.user.is_active ? " · inactivo" : ""}
                        </p>
                      </div>
                      {canManageMembers ? (
                        <button
                          type="button"
                          disabled={saving}
                          onClick={() => void handleRemoveMember(member.id)}
                          className="inline-flex h-8 items-center gap-1.5 rounded-md border border-[var(--logistica-line)] px-2 text-xs text-[var(--logistica-muted)]"
                        >
                          <UserMinus className="h-3.5 w-3.5" />
                          Quitar
                        </button>
                      ) : null}
                    </li>
                  ))
                )}
              </ul>
            </section>
          ) : null}
        </div>
      )}
    </div>
  );
}
