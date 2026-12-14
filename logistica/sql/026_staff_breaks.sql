-- Receso de almuerzo del personal de campo (1 hora, 1 vez al día).
-- La app móvil lo inicia/termina con RPC y la web de logística lo ve en vivo (Realtime).
-- Prerrequisitos: 020_gps_pings.sql (is_staff_admin / staff_supervises_user), 016_staff_teams.sql.
-- Idempotente. Ejecutar en el SQL Editor de Supabase.

-- ---------------------------------------------------------------------------
-- Tabla
-- ---------------------------------------------------------------------------
create table if not exists public.staff_breaks (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.users(id) on delete cascade,
  kind text not null default 'almuerzo' check (kind in ('almuerzo')),
  -- Día laboral en hora de Lima (el almuerzo cuenta una vez por día).
  break_date date not null default ((now() at time zone 'America/Lima')::date),
  started_at timestamptz not null default now(),
  planned_end_at timestamptz not null,
  ended_at timestamptz,
  end_reason text check (end_reason in ('manual', 'admin')),
  -- false si se terminó en menos de 2 min (inicio por error): no gasta el almuerzo del día.
  counts boolean not null default true,
  start_lat double precision,
  start_lng double precision,
  created_at timestamptz not null default now(),
  constraint staff_breaks_end_after_start check (ended_at is null or ended_at >= started_at),
  constraint staff_breaks_lat_range check (start_lat is null or (start_lat >= -90 and start_lat <= 90)),
  constraint staff_breaks_lng_range check (start_lng is null or (start_lng >= -180 and start_lng <= 180))
);

-- Un solo receso activo por persona.
create unique index if not exists staff_breaks_one_active_idx
  on public.staff_breaks (user_id)
  where ended_at is null;

-- Un solo almuerzo "válido" por persona y día.
create unique index if not exists staff_breaks_one_per_day_idx
  on public.staff_breaks (user_id, break_date)
  where counts and kind = 'almuerzo';

create index if not exists staff_breaks_started_idx
  on public.staff_breaks (started_at desc);

create index if not exists staff_breaks_user_started_idx
  on public.staff_breaks (user_id, started_at desc);

comment on table public.staff_breaks is
  'Receso de almuerzo del personal (60 min, 1 vez al día). Lo escriben solo las RPC staff_break_*.';

-- ---------------------------------------------------------------------------
-- RPC: iniciar receso (hora y vencimiento los pone el servidor)
-- ---------------------------------------------------------------------------
create or replace function public.staff_break_start(
  p_lat double precision default null,
  p_lng double precision default null
)
returns public.staff_breaks
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  today date := (now() at time zone 'America/Lima')::date;
  row public.staff_breaks;
begin
  if uid is null then
    raise exception 'Sesión no válida';
  end if;
  if not exists (
    select 1 from public.users u
    where u.id = uid and coalesce(u.is_active, true)
  ) then
    raise exception 'Tu cuenta no está activa';
  end if;
  if exists (
    select 1 from public.staff_breaks b
    where b.user_id = uid and b.ended_at is null
  ) then
    raise exception 'Ya estás en receso';
  end if;
  if exists (
    select 1 from public.staff_breaks b
    where b.user_id = uid and b.break_date = today and b.counts and b.kind = 'almuerzo'
  ) then
    raise exception 'Ya tomaste tu receso de almuerzo de hoy';
  end if;

  insert into public.staff_breaks (
    user_id, kind, break_date, started_at, planned_end_at, start_lat, start_lng
  )
  values (
    uid, 'almuerzo', today, now(), now() + interval '60 minutes',
    case when p_lat between -90 and 90 then p_lat end,
    case when p_lng between -180 and 180 then p_lng end
  )
  returning * into row;

  return row;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC: terminar receso
-- ---------------------------------------------------------------------------
create or replace function public.staff_break_end()
returns public.staff_breaks
language plpgsql
security definer
set search_path = public
as $$
declare
  uid uuid := auth.uid();
  row public.staff_breaks;
begin
  if uid is null then
    raise exception 'Sesión no válida';
  end if;

  update public.staff_breaks b
  set
    ended_at = now(),
    end_reason = 'manual',
    counts = (now() - b.started_at) >= interval '2 minutes'
  where b.user_id = uid and b.ended_at is null
  returning * into row;

  if row.id is null then
    raise exception 'No tienes un receso activo';
  end if;
  return row;
end;
$$;

revoke all on function public.staff_break_start(double precision, double precision) from public, anon;
revoke all on function public.staff_break_end() from public, anon;
grant execute on function public.staff_break_start(double precision, double precision) to authenticated, service_role;
grant execute on function public.staff_break_end() to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- RLS: leer propio / equipo / admin. Escribir solo por RPC (o admin).
-- ---------------------------------------------------------------------------
alter table public.staff_breaks enable row level security;

revoke all on table public.staff_breaks from public, anon;
grant select on table public.staff_breaks to authenticated;
grant update, delete on table public.staff_breaks to authenticated;
grant all on table public.staff_breaks to service_role;

drop policy if exists staff_breaks_select on public.staff_breaks;
create policy staff_breaks_select
  on public.staff_breaks for select to authenticated
  using (
    public.is_staff_admin()
    or user_id = auth.uid()
    or public.staff_supervises_user(user_id)
  );

-- Un admin puede cerrar o corregir un receso (p. ej. se olvidaron de terminarlo).
drop policy if exists staff_breaks_admin_update on public.staff_breaks;
create policy staff_breaks_admin_update
  on public.staff_breaks for update to authenticated
  using (public.is_staff_admin())
  with check (public.is_staff_admin());

drop policy if exists staff_breaks_admin_delete on public.staff_breaks;
create policy staff_breaks_admin_delete
  on public.staff_breaks for delete to authenticated
  using (public.is_staff_admin());

-- ---------------------------------------------------------------------------
-- Realtime: la web de logística recibe el receso al instante
-- ---------------------------------------------------------------------------
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime')
     and not exists (
       select 1 from pg_publication_tables
       where pubname = 'supabase_realtime'
         and schemaname = 'public'
         and tablename = 'staff_breaks'
     )
  then
    alter publication supabase_realtime add table public.staff_breaks;
  end if;
end
$$;

-- ---------------------------------------------------------------------------
-- GPS: ping por lotes con id del cliente (reintentos sin duplicar)
-- gps_pings ya acepta id explícito; solo hace falta que el insert ignore duplicados.
-- (No requiere cambios en 020; la app usa upsert ignoreDuplicates por id.)
-- ---------------------------------------------------------------------------

-- Verificación (opcional):
--   select * from public.staff_breaks order by started_at desc limit 10;
--   select policyname, cmd from pg_policies where tablename = 'staff_breaks';
