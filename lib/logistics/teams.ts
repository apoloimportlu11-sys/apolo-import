import type { SupabaseClient } from "@supabase/supabase-js";
import { isLogisticsSchemaMissing } from "@/lib/logistics/warehouses";

export type StaffTeam = {
  id: string;
  name: string;
  zone: string | null;
  is_active: boolean;
  created_by: string | null;
  created_at?: string;
  updated_at?: string;
};

export type StaffTeamMemberRole = "supervisor" | "vendor" | "repartidor";

export type StaffTeamMember = {
  id: string;
  team_id: string;
  user_id: string;
  member_role: StaffTeamMemberRole;
  is_primary: boolean;
  created_at?: string;
  user?: {
    id: string;
    name: string;
    email: string;
    role: string;
    is_active: boolean;
    employee_code: string | null;
  } | null;
};

export type StaffTeamWithMembers = StaffTeam & {
  members: StaffTeamMember[];
};

export { isLogisticsSchemaMissing };

export async function fetchStaffTeams(supabase: SupabaseClient) {
  const { data, error } = await supabase
    .from("staff_teams")
    .select("id,name,zone,is_active,created_by,created_at,updated_at")
    .order("name");
  return { data: (data || []) as StaffTeam[], error };
}

export async function fetchStaffTeamMembers(
  supabase: SupabaseClient,
  teamIds: string[]
) {
  if (!teamIds.length) return { data: [] as StaffTeamMember[], error: null };
  const { data, error } = await supabase
    .from("staff_team_members")
    .select(
      "id,team_id,user_id,member_role,is_primary,created_at,user:users(id,name,email,role,is_active,employee_code)"
    )
    .in("team_id", teamIds)
    .order("member_role");
  return { data: (data || []) as unknown as StaffTeamMember[], error };
}

export async function fetchStaffTeamsWithMembers(supabase: SupabaseClient) {
  const teams = await fetchStaffTeams(supabase);
  if (teams.error) return { data: [] as StaffTeamWithMembers[], error: teams.error };
  const members = await fetchStaffTeamMembers(
    supabase,
    teams.data.map((team) => team.id)
  );
  if (members.error) {
    return { data: [] as StaffTeamWithMembers[], error: members.error };
  }
  const byTeam = new Map<string, StaffTeamMember[]>();
  for (const member of members.data) {
    const list = byTeam.get(member.team_id) || [];
    list.push(member);
    byTeam.set(member.team_id, list);
  }
  return {
    data: teams.data.map((team) => ({
      ...team,
      members: byTeam.get(team.id) || [],
    })),
    error: null,
  };
}

export async function createStaffTeam(
  supabase: SupabaseClient,
  input: { name: string; zone?: string | null; createdBy?: string | null }
) {
  const name = input.name.trim();
  if (!name) throw new Error("El nombre del equipo es obligatorio.");
  const { data, error } = await supabase
    .from("staff_teams")
    .insert({
      name,
      zone: input.zone?.trim() || null,
      created_by: input.createdBy || null,
      is_active: true,
    })
    .select("id,name,zone,is_active,created_by,created_at,updated_at")
    .single();
  if (error) throw new Error(error.message || "No se pudo crear el equipo.");
  return data as StaffTeam;
}

export async function updateStaffTeam(
  supabase: SupabaseClient,
  teamId: string,
  input: { name?: string; zone?: string | null; is_active?: boolean }
) {
  const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
  if (input.name !== undefined) {
    const name = input.name.trim();
    if (!name) throw new Error("El nombre del equipo es obligatorio.");
    patch.name = name;
  }
  if (input.zone !== undefined) patch.zone = input.zone?.trim() || null;
  if (input.is_active !== undefined) patch.is_active = input.is_active;
  const { data, error } = await supabase
    .from("staff_teams")
    .update(patch)
    .eq("id", teamId)
    .select("id,name,zone,is_active,created_by,created_at,updated_at")
    .single();
  if (error) throw new Error(error.message || "No se pudo actualizar el equipo.");
  return data as StaffTeam;
}

export async function addStaffTeamMember(
  supabase: SupabaseClient,
  input: {
    teamId: string;
    userId: string;
    memberRole: StaffTeamMemberRole;
    isPrimary?: boolean;
  }
) {
  const { data, error } = await supabase
    .from("staff_team_members")
    .insert({
      team_id: input.teamId,
      user_id: input.userId,
      member_role: input.memberRole,
      is_primary: input.isPrimary ?? true,
    })
    .select("id,team_id,user_id,member_role,is_primary,created_at")
    .single();
  if (error) {
    if (/duplicate|unique/i.test(error.message)) {
      throw new Error("Esa persona ya está en el equipo.");
    }
    throw new Error(error.message || "No se pudo agregar al equipo.");
  }
  return data as StaffTeamMember;
}

export async function removeStaffTeamMember(
  supabase: SupabaseClient,
  memberId: string
) {
  const { error } = await supabase
    .from("staff_team_members")
    .delete()
    .eq("id", memberId);
  if (error) throw new Error(error.message || "No se pudo quitar del equipo.");
}

export async function fetchAssignableStaff(supabase: SupabaseClient) {
  const { data, error } = await supabase
    .from("users")
    .select("id,name,email,role,is_active,employee_code")
    .in("role", ["vendor", "supervisor", "repartidor"])
    .eq("is_active", true)
    .order("name");
  return {
    data: (data || []) as Array<{
      id: string;
      name: string;
      email: string;
      role: string;
      is_active: boolean;
      employee_code: string | null;
    }>,
    error,
  };
}
