-- Fase F.1 — visitas: checkout, validación, evidencias (schema + RLS)
-- Prerrequisito: 017 team-scope. Pausar npm run dev si hay deadlock.
-- Idempotente.

-- ---------------------------------------------------------------------------
-- Columnas en sales_visits
-- ---------------------------------------------------------------------------
alter table public.sales_visits
  add column if not exists checkout_at timestamptz;

alter table public.sales_visits
  add column if not exists checkout_lat double precision;

alter table public.sales_visits
  add column if not exists checkout_lng double precision;

alter table public.sales_visits
  add column if not exists validation_status text;

alter table public.sales_visits
  add column if not exists validated_by uuid references public.users(id) on delete set null;

alter table public.sales_visits
  add column if not exists validated_at timestamptz;

alter table public.sales_visits
  add column if not exists validation_notes text;

alter table public.sales_visits
  add column if not exists field_route_stop_id uuid;

alter table public.sales_visits
  add column if not exists evidence_count integer not null default 0;

-- Backfill + check
update public.sales_visits
set validation_status = 'pendiente'
where validation_status is null;

alter table public.sales_visits
  alter column validation_status set default 'pendiente';

alter table public.sales_visits
  alter column validation_status set not null;

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'sales_visits_validation_status_check'
  ) then
    alter table public.sales_visits
      add constraint sales_visits_validation_status_check
      check (validation_status in ('pendiente', 'aprobada', 'rechazada'));
  end if;
end
$$;

-- FK a field_route_stops si la tabla existe
do $$
begin
  if exists (
    select 1 from information_schema.tables
    where table_schema = 'public' and table_name = 'field_route_stops'
  ) and not exists (
    select 1 from pg_constraint where conname = 'sales_visits_field_route_stop_id_fkey'
  ) then
    alter table public.sales_visits
      add constraint sales_visits_field_route_stop_id_fkey
      foreign key (field_route_stop_id)
      references public.field_route_stops(id)
      on delete set null;
  end if;
end
$$;

create index if not exists sales_visits_validation_idx
  on public.sales_visits (validation_status, visited_at desc);

create index if not exists sales_visits_route_stop_idx
  on public.sales_visits (field_route_stop_id)
  where field_route_stop_id is not null;

-- ---------------------------------------------------------------------------
-- Helper acceso visita
-- ---------------------------------------------------------------------------
create or replace function public.sales_visit_accessible(target_visit_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
    from public.sales_visits v
    where v.id = target_visit_id
      and (
        public.is_staff_admin()
        or v.seller_user_id = auth.uid()
        or public.staff_supervises_user(v.seller_user_id)
      )
  );
$$;

revoke all on function public.sales_visit_accessible(uuid) from public, anon;
grant execute on function public.sales_visit_accessible(uuid) to authenticated, service_role;

-- Bloquear que vendor cambie validación
create or replace function public.sales_visits_before_update_validation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.validation_status is distinct from old.validation_status
     or new.validated_by is distinct from old.validated_by
     or new.validated_at is distinct from old.validated_at
     or new.validation_notes is distinct from old.validation_notes then
    if not (
      public.is_staff_admin()
      or public.staff_supervises_user(old.seller_user_id)
    ) then
      raise exception 'visit_validation_forbidden' using errcode = '42501';
    end if;
  end if;
  return new;
end;
$$;

drop trigger if exists trg_sales_visits_before_update_validation on public.sales_visits;
create trigger trg_sales_visits_before_update_validation
  before update on public.sales_visits
  for each row
  execute function public.sales_visits_before_update_validation();

-- ---------------------------------------------------------------------------
-- visit_evidences
-- ---------------------------------------------------------------------------
create table if not exists public.visit_evidences (
  id uuid primary key default gen_random_uuid(),
  visit_id uuid not null references public.sales_visits(id) on delete cascade,
  storage_path text not null,
  content_type text not null default 'image/jpeg',
  uploaded_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  constraint visit_evidences_path_nonempty check (length(btrim(storage_path)) > 0)
);

create index if not exists visit_evidences_visit_idx
  on public.visit_evidences (visit_id, created_at desc);

create unique index if not exists visit_evidences_path_uniq
  on public.visit_evidences (storage_path);

alter table public.visit_evidences enable row level security;

revoke all on table public.visit_evidences from public, anon;
grant select, insert, delete on table public.visit_evidences to authenticated;
grant all on table public.visit_evidences to service_role;

drop policy if exists visit_evidences_select on public.visit_evidences;
create policy visit_evidences_select
  on public.visit_evidences for select to authenticated
  using (public.sales_visit_accessible(visit_id));

drop policy if exists visit_evidences_insert on public.visit_evidences;
create policy visit_evidences_insert
  on public.visit_evidences for insert to authenticated
  with check (
    public.sales_visit_accessible(visit_id)
    and uploaded_by = auth.uid()
  );

drop policy if exists visit_evidences_delete on public.visit_evidences;
create policy visit_evidences_delete
  on public.visit_evidences for delete to authenticated
  using (
    public.is_staff_admin()
    or uploaded_by = auth.uid()
    or public.sales_visit_accessible(visit_id)
  );

-- Contador de evidencias
create or replace function public.visit_evidences_sync_count()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_id uuid;
begin
  v_id := coalesce(new.visit_id, old.visit_id);
  update public.sales_visits
  set evidence_count = (
    select count(*)::integer from public.visit_evidences e where e.visit_id = v_id
  ),
  updated_at = now()
  where id = v_id;
  return coalesce(new, old);
end;
$$;

drop trigger if exists trg_visit_evidences_count_ins on public.visit_evidences;
create trigger trg_visit_evidences_count_ins
  after insert on public.visit_evidences
  for each row execute function public.visit_evidences_sync_count();

drop trigger if exists trg_visit_evidences_count_del on public.visit_evidences;
create trigger trg_visit_evidences_count_del
  after delete on public.visit_evidences
  for each row execute function public.visit_evidences_sync_count();

comment on table public.visit_evidences is 'Fotos/archivos de visita. Path en bucket visit-evidences.';
comment on column public.sales_visits.validation_status is 'pendiente | aprobada | rechazada (solo admin/supervisor de equipo).';
