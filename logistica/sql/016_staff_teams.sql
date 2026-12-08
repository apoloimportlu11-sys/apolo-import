-- Apolo Logística — Fase C.1: equipos y membresía
-- Ejecutar en Supabase SQL Editor (idempotente).
-- No estrecha aún is_crm_manager() (sigue global para supervisor).
-- Sí permite que un supervisor liste members de sus equipos en public.users.

-- ---------------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------------
create table if not exists public.staff_teams (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  zone text,
  is_active boolean not null default true,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint staff_teams_name_nonempty check (length(btrim(name)) > 0)
);

create unique index if not exists staff_teams_name_uniq
  on public.staff_teams (lower(btrim(name)));

create index if not exists staff_teams_active_idx
  on public.staff_teams (is_active, name);

create table if not exists public.staff_team_members (
  id uuid primary key default gen_random_uuid(),
  team_id uuid not null references public.staff_teams(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  member_role text not null
    check (member_role in ('supervisor', 'vendor', 'repartidor')),
  is_primary boolean not null default true,
  created_at timestamptz not null default now(),
  unique (team_id, user_id)
);

create index if not exists staff_team_members_user_idx
  on public.staff_team_members (user_id);

create index if not exists staff_team_members_team_idx
  on public.staff_team_members (team_id, member_role);

comment on table public.staff_teams is 'Equipos de campo. Relación supervisor↔vendedores.';
comment on table public.staff_team_members is 'Membresía de equipo. member_role es el rol en el equipo.';

-- ---------------------------------------------------------------------------
-- Helpers (SECURITY DEFINER, sin ciclo RLS)
-- ---------------------------------------------------------------------------
create or replace function public.is_staff_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.users u
    where u.id = auth.uid()
      and coalesce(u.is_active, true) = true
      and u.role = 'admin'
  );
$$;

create or replace function public.is_active_supervisor()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1 from public.users u
    where u.id = auth.uid()
      and coalesce(u.is_active, true) = true
      and u.role = 'supervisor'
  );
$$;

-- ¿El actor pertenece al equipo (activo)?
create or replace function public.staff_in_team(target_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    target_team_id is not null
    and (
      public.is_staff_admin()
      or exists (
        select 1
        from public.staff_team_members m
        join public.staff_teams t on t.id = m.team_id
        where m.team_id = target_team_id
          and m.user_id = auth.uid()
          and coalesce(t.is_active, true) = true
      )
    );
$$;

-- ¿Comparten al menos un equipo activo?
create or replace function public.staff_shares_team(target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    target_user_id is not null
    and (
      target_user_id = auth.uid()
      or public.is_staff_admin()
      or exists (
        select 1
        from public.staff_team_members a
        join public.staff_team_members b
          on b.team_id = a.team_id
         and b.user_id = target_user_id
        join public.staff_teams t on t.id = a.team_id
        where a.user_id = auth.uid()
          and coalesce(t.is_active, true) = true
      )
    );
$$;

-- Supervisor del equipo (member_role = supervisor) o admin
create or replace function public.staff_can_manage_team(target_team_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    target_team_id is not null
    and (
      public.is_staff_admin()
      or (
        public.is_active_supervisor()
        and exists (
          select 1
          from public.staff_team_members m
          join public.staff_teams t on t.id = m.team_id
          where m.team_id = target_team_id
            and m.user_id = auth.uid()
            and m.member_role = 'supervisor'
            and coalesce(t.is_active, true) = true
        )
      )
    );
$$;

revoke all on function public.is_staff_admin() from public, anon;
revoke all on function public.is_active_supervisor() from public, anon;
revoke all on function public.staff_in_team(uuid) from public, anon;
revoke all on function public.staff_shares_team(uuid) from public, anon;
revoke all on function public.staff_can_manage_team(uuid) from public, anon;

grant execute on function public.is_staff_admin() to authenticated, service_role;
grant execute on function public.is_active_supervisor() to authenticated, service_role;
grant execute on function public.staff_in_team(uuid) to authenticated, service_role;
grant execute on function public.staff_shares_team(uuid) to authenticated, service_role;
grant execute on function public.staff_can_manage_team(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- RLS equipos
-- ---------------------------------------------------------------------------
alter table public.staff_teams enable row level security;
alter table public.staff_team_members enable row level security;

revoke all on table public.staff_teams from public, anon;
revoke all on table public.staff_team_members from public, anon;

grant select, insert, update, delete on table public.staff_teams to authenticated;
grant select, insert, update, delete on table public.staff_team_members to authenticated;
grant all on table public.staff_teams to service_role;
grant all on table public.staff_team_members to service_role;

drop policy if exists staff_teams_select on public.staff_teams;
create policy staff_teams_select
  on public.staff_teams for select to authenticated
  using (
    public.is_staff_admin()
    or public.staff_in_team(id)
  );

drop policy if exists staff_teams_insert on public.staff_teams;
create policy staff_teams_insert
  on public.staff_teams for insert to authenticated
  with check (public.is_staff_admin());

drop policy if exists staff_teams_update on public.staff_teams;
create policy staff_teams_update
  on public.staff_teams for update to authenticated
  using (public.is_staff_admin())
  with check (public.is_staff_admin());

drop policy if exists staff_teams_delete on public.staff_teams;
create policy staff_teams_delete
  on public.staff_teams for delete to authenticated
  using (public.is_staff_admin());

drop policy if exists staff_team_members_select on public.staff_team_members;
create policy staff_team_members_select
  on public.staff_team_members for select to authenticated
  using (public.staff_in_team(team_id));

drop policy if exists staff_team_members_insert on public.staff_team_members;
create policy staff_team_members_insert
  on public.staff_team_members for insert to authenticated
  with check (public.staff_can_manage_team(team_id));

drop policy if exists staff_team_members_update on public.staff_team_members;
create policy staff_team_members_update
  on public.staff_team_members for update to authenticated
  using (public.staff_can_manage_team(team_id))
  with check (public.staff_can_manage_team(team_id));

drop policy if exists staff_team_members_delete on public.staff_team_members;
create policy staff_team_members_delete
  on public.staff_team_members for delete to authenticated
  using (public.staff_can_manage_team(team_id));

-- ---------------------------------------------------------------------------
-- users: supervisor ve compañeros de equipo (además de admin / propio)
-- ---------------------------------------------------------------------------
drop policy if exists users_select_own on public.users;
create policy users_select_own
  on public.users for select to public
  using (
    id = auth.uid()
    or lower(email) = lower(coalesce(auth.jwt() ->> 'email', ''))
    or public.is_staff_admin()
    or (
      public.is_active_supervisor()
      and (
        -- Compañeros de equipo (cualquier rol)
        public.staff_shares_team(id)
        -- Candidatos a asignar (C.1): vendedores/repartidores activos
        or (
          coalesce(is_active, true) = true
          and role in ('vendor', 'repartidor')
        )
      )
    )
  );

comment on policy users_select_own on public.users is
  'Propio, email JWT, admin; supervisor ve equipo + vendors/repartidores activos (C.1).';
