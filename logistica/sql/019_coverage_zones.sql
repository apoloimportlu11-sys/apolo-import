-- Sprint 01 / Z1+Z2 — Zonas de cobertura (polígono ≠ cartera)
-- GeoJSON en jsonb (sin PostGIS obligatorio).
-- customers.zone (text) sigue siendo etiqueta legacy; NO da permiso de lectura.
-- Pausar npm run dev si hay deadlock. Idempotente.

-- ---------------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------------
create table if not exists public.coverage_zones (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  -- GeoJSON Feature o Polygon/MultiPolygon (coordenadas [lng, lat])
  geojson jsonb not null,
  team_id uuid references public.staff_teams(id) on delete set null,
  is_active boolean not null default true,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint coverage_zones_name_nonempty check (length(btrim(name)) > 0),
  constraint coverage_zones_geojson_object check (jsonb_typeof(geojson) = 'object')
);

create unique index if not exists coverage_zones_name_uniq
  on public.coverage_zones (lower(btrim(name)));

create index if not exists coverage_zones_active_idx
  on public.coverage_zones (is_active, name);

create index if not exists coverage_zones_team_idx
  on public.coverage_zones (team_id)
  where team_id is not null;

create table if not exists public.coverage_zone_assignments (
  id uuid primary key default gen_random_uuid(),
  zone_id uuid not null references public.coverage_zones(id) on delete cascade,
  user_id uuid not null references public.users(id) on delete cascade,
  assigned_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  unique (zone_id, user_id)
);

create index if not exists coverage_zone_assignments_user_idx
  on public.coverage_zone_assignments (user_id);

create index if not exists coverage_zone_assignments_zone_idx
  on public.coverage_zone_assignments (zone_id);

comment on table public.coverage_zones is
  'Zona geográfica de cobertura (polígono). No implica ver todos los customers dentro.';
comment on table public.coverage_zone_assignments is
  'Asignación zona→usuario. Independiente de customer_assignments.';
comment on column public.customers.zone is
  'Etiqueta legacy de hoja. NO usar como permiso de cartera ni cobertura.';

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.coverage_zone_accessible(target_zone_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    target_zone_id is not null
    and (
      public.is_staff_admin()
      or exists (
        select 1
        from public.coverage_zone_assignments a
        where a.zone_id = target_zone_id
          and a.user_id = auth.uid()
      )
      or (
        public.is_active_supervisor()
        and exists (
          select 1
          from public.coverage_zones z
          where z.id = target_zone_id
            and (
              z.created_by = auth.uid()
              or (
                z.team_id is not null
                and public.staff_in_team(z.team_id)
              )
              or exists (
                select 1
                from public.coverage_zone_assignments a
                where a.zone_id = z.id
                  and public.staff_supervises_user(a.user_id)
              )
            )
        )
      )
    );
$$;

create or replace function public.coverage_zone_manageable(target_zone_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    target_zone_id is not null
    and (
      public.is_staff_admin()
      or (
        public.is_active_supervisor()
        and exists (
          select 1
          from public.coverage_zones z
          where z.id = target_zone_id
            and (
              z.created_by = auth.uid()
              or (
                z.team_id is not null
                and public.staff_can_manage_team(z.team_id)
              )
            )
        )
      )
    );
$$;

revoke all on function public.coverage_zone_accessible(uuid) from public, anon;
revoke all on function public.coverage_zone_manageable(uuid) from public, anon;
grant execute on function public.coverage_zone_accessible(uuid) to authenticated, service_role;
grant execute on function public.coverage_zone_manageable(uuid) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.coverage_zones enable row level security;
alter table public.coverage_zone_assignments enable row level security;

revoke all on table public.coverage_zones from public, anon;
revoke all on table public.coverage_zone_assignments from public, anon;

grant select, insert, update, delete on table public.coverage_zones to authenticated;
grant select, insert, update, delete on table public.coverage_zone_assignments to authenticated;
grant all on table public.coverage_zones to service_role;
grant all on table public.coverage_zone_assignments to service_role;

drop policy if exists coverage_zones_select on public.coverage_zones;
create policy coverage_zones_select
  on public.coverage_zones for select to authenticated
  using (public.coverage_zone_accessible(id));

drop policy if exists coverage_zones_insert on public.coverage_zones;
create policy coverage_zones_insert
  on public.coverage_zones for insert to authenticated
  with check (
    public.is_staff_admin()
    or public.is_active_supervisor()
  );

drop policy if exists coverage_zones_update on public.coverage_zones;
create policy coverage_zones_update
  on public.coverage_zones for update to authenticated
  using (public.coverage_zone_manageable(id))
  with check (public.coverage_zone_manageable(id));

drop policy if exists coverage_zones_delete on public.coverage_zones;
create policy coverage_zones_delete
  on public.coverage_zones for delete to authenticated
  using (
    public.is_staff_admin()
    or public.coverage_zone_manageable(id)
  );

drop policy if exists coverage_zone_assignments_select on public.coverage_zone_assignments;
create policy coverage_zone_assignments_select
  on public.coverage_zone_assignments for select to authenticated
  using (
    public.is_staff_admin()
    or user_id = auth.uid()
    or public.coverage_zone_manageable(zone_id)
    or public.staff_supervises_user(user_id)
  );

drop policy if exists coverage_zone_assignments_insert on public.coverage_zone_assignments;
create policy coverage_zone_assignments_insert
  on public.coverage_zone_assignments for insert to authenticated
  with check (
    public.coverage_zone_manageable(zone_id)
    and (
      public.is_staff_admin()
      or public.staff_supervises_user(user_id)
    )
  );

drop policy if exists coverage_zone_assignments_update on public.coverage_zone_assignments;
create policy coverage_zone_assignments_update
  on public.coverage_zone_assignments for update to authenticated
  using (public.coverage_zone_manageable(zone_id))
  with check (public.coverage_zone_manageable(zone_id));

drop policy if exists coverage_zone_assignments_delete on public.coverage_zone_assignments;
create policy coverage_zone_assignments_delete
  on public.coverage_zone_assignments for delete to authenticated
  using (public.coverage_zone_manageable(zone_id));
