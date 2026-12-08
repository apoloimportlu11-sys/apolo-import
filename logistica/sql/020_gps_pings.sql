-- Sprint 01 / G0 — Cimiento GPS (pings + última posición)
-- Sin UI de traza (Sprint 02). Idempotente.
-- Pausar npm run dev si hay deadlock.

-- ---------------------------------------------------------------------------
-- Tablas
-- ---------------------------------------------------------------------------
create table if not exists public.gps_pings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  lat double precision not null,
  lng double precision not null,
  accuracy_m double precision,
  recorded_at timestamptz not null default now(),
  source text not null default 'foreground'
    check (source in ('foreground', 'background', 'manual')),
  battery_pct smallint
    check (battery_pct is null or (battery_pct >= 0 and battery_pct <= 100)),
  created_at timestamptz not null default now(),
  constraint gps_pings_lat_range check (lat >= -90 and lat <= 90),
  constraint gps_pings_lng_range check (lng >= -180 and lng <= 180),
  constraint gps_pings_not_null_island check (not (lat = 0 and lng = 0))
);

create index if not exists gps_pings_user_recorded_idx
  on public.gps_pings (user_id, recorded_at desc);

create index if not exists gps_pings_recorded_idx
  on public.gps_pings (recorded_at desc);

create table if not exists public.gps_last_positions (
  user_id uuid primary key references public.users(id) on delete cascade,
  lat double precision not null,
  lng double precision not null,
  accuracy_m double precision,
  recorded_at timestamptz not null,
  source text not null default 'foreground',
  battery_pct smallint,
  ping_id uuid references public.gps_pings(id) on delete set null,
  updated_at timestamptz not null default now()
);

create index if not exists gps_last_positions_recorded_idx
  on public.gps_last_positions (recorded_at desc);

comment on table public.gps_pings is
  'Serie temporal de GPS en jornada. No sustituye check-in de visita.';
comment on table public.gps_last_positions is
  'Última posición por usuario (mapa vivo sin escanear historial).';

-- ---------------------------------------------------------------------------
-- Upsert última posición al insertar ping
-- ---------------------------------------------------------------------------
create or replace function public.gps_pings_upsert_last_position()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.gps_last_positions as last (
    user_id, lat, lng, accuracy_m, recorded_at, source, battery_pct, ping_id, updated_at
  )
  values (
    new.user_id, new.lat, new.lng, new.accuracy_m, new.recorded_at,
    new.source, new.battery_pct, new.id, now()
  )
  on conflict (user_id) do update
  set
    lat = excluded.lat,
    lng = excluded.lng,
    accuracy_m = excluded.accuracy_m,
    recorded_at = excluded.recorded_at,
    source = excluded.source,
    battery_pct = excluded.battery_pct,
    ping_id = excluded.ping_id,
    updated_at = now()
  where excluded.recorded_at >= last.recorded_at;
  return new;
end;
$$;

drop trigger if exists gps_pings_after_insert_last on public.gps_pings;
create trigger gps_pings_after_insert_last
  after insert on public.gps_pings
  for each row
  execute function public.gps_pings_upsert_last_position();

-- ---------------------------------------------------------------------------
-- Retención (llamar a mano / cron externo; default 60 días)
-- ---------------------------------------------------------------------------
create or replace function public.gps_pings_purge_older_than(days integer default 60)
returns integer
language plpgsql
security definer
set search_path = public
as $$
declare
  deleted_count integer;
begin
  if days is null or days < 1 then
    raise exception 'days must be >= 1';
  end if;
  if not public.is_staff_admin() and auth.role() <> 'service_role' then
    raise exception 'only admin or service_role can purge gps_pings';
  end if;
  delete from public.gps_pings
  where recorded_at < now() - make_interval(days => days);
  get diagnostics deleted_count = row_count;
  return deleted_count;
end;
$$;

revoke all on function public.gps_pings_purge_older_than(integer) from public, anon;
grant execute on function public.gps_pings_purge_older_than(integer) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- RLS
-- ---------------------------------------------------------------------------
alter table public.gps_pings enable row level security;
alter table public.gps_last_positions enable row level security;

revoke all on table public.gps_pings from public, anon;
revoke all on table public.gps_last_positions from public, anon;

grant select, insert on table public.gps_pings to authenticated;
grant select on table public.gps_last_positions to authenticated;
grant delete on table public.gps_pings to authenticated;
grant all on table public.gps_pings to service_role;
grant all on table public.gps_last_positions to service_role;

drop policy if exists gps_pings_select on public.gps_pings;
create policy gps_pings_select
  on public.gps_pings for select to authenticated
  using (
    public.is_staff_admin()
    or user_id = auth.uid()
    or public.staff_supervises_user(user_id)
  );

drop policy if exists gps_pings_insert on public.gps_pings;
create policy gps_pings_insert
  on public.gps_pings for insert to authenticated
  with check (user_id = auth.uid());

drop policy if exists gps_pings_delete on public.gps_pings;
create policy gps_pings_delete
  on public.gps_pings for delete to authenticated
  using (public.is_staff_admin());

drop policy if exists gps_last_positions_select on public.gps_last_positions;
create policy gps_last_positions_select
  on public.gps_last_positions for select to authenticated
  using (
    public.is_staff_admin()
    or user_id = auth.uid()
    or public.staff_supervises_user(user_id)
  );

-- last_positions se escribe solo vía trigger (security definer); sin insert policy client.
