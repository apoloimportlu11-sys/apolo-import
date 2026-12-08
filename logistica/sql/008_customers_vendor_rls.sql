-- Apolo Logística — Cierre RLS public.customers (v5)
-- Idempotente. PENDIENTE DE APLICAR — no ejecutar automáticamente.
-- Prerrequisito: 006_seller_rls.
-- Cotizaciones: service_role en /api/quotes (default_seller_id NULL habitual).
-- No altera políticas de otras tablas. Sin dependencia de pgcrypto.

-- ---------------------------------------------------------------------------
-- Helpers
-- ---------------------------------------------------------------------------
create or replace function public.is_crm_manager()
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
      and u.role in ('admin', 'supervisor')
  );
$$;

create or replace function public.is_active_vendor()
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
      and u.role = 'vendor'
  );
$$;

create or replace function public.seller_can_access_customer(target_customer_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    target_customer_id is not null
    and (
      public.is_crm_manager()
      or exists (
        select 1 from public.customer_assignments a
        where a.customer_id = target_customer_id
          and a.seller_user_id = auth.uid()
      )
      or exists (
        select 1 from public.customers c
        where c.id = target_customer_id
          and c.default_seller_id = auth.uid()
      )
    );
$$;

-- Claves admin bloqueadas en sheet_extra (cualquier nivel; lower/trim):
-- id, is_active, default_seller_id, workbook_id, created_at, updated_at,
-- seller_user_id, assigned_by, customer_id, role, auth_uid, user_id
create or replace function public.customers_sheet_extra_key_forbidden(raw_key text)
returns boolean
language sql
immutable
as $$
  select lower(trim(coalesce(raw_key, ''))) = any (array[
    'id','is_active','default_seller_id','workbook_id','created_at','updated_at',
    'seller_user_id','assigned_by','customer_id','role','auth_uid','user_id'
  ]);
$$;

create or replace function public.customers_sheet_extra_rejects_admin_keys(extra jsonb)
returns boolean
language plpgsql
immutable
as $$
declare
  el jsonb;
  kv record;
begin
  if extra is null then
    return true;
  end if;
  if jsonb_typeof(extra) = 'object' then
    for kv in select * from jsonb_each(extra) loop
      if public.customers_sheet_extra_key_forbidden(kv.key) then
        return false;
      end if;
      if jsonb_typeof(kv.value) in ('object', 'array') then
        if not public.customers_sheet_extra_rejects_admin_keys(kv.value) then
          return false;
        end if;
      end if;
    end loop;
    return true;
  end if;
  if jsonb_typeof(extra) = 'array' then
    for el in select value from jsonb_array_elements(extra) loop
      if jsonb_typeof(el) in ('object', 'array') then
        if not public.customers_sheet_extra_rejects_admin_keys(el) then
          return false;
        end if;
      end if;
    end loop;
  end if;
  return true;
end;
$$;

revoke all on function public.is_crm_manager() from public, anon;
revoke all on function public.is_active_vendor() from public, anon;
revoke all on function public.seller_can_access_customer(uuid) from public, anon;
revoke all on function public.customers_sheet_extra_key_forbidden(text) from public, anon;
revoke all on function public.customers_sheet_extra_rejects_admin_keys(jsonb) from public, anon;
grant execute on function public.is_crm_manager() to authenticated, service_role;
grant execute on function public.is_active_vendor() to authenticated, service_role;
grant execute on function public.seller_can_access_customer(uuid) to authenticated, service_role;
grant execute on function public.customers_sheet_extra_key_forbidden(text) to authenticated, service_role;
grant execute on function public.customers_sheet_extra_rejects_admin_keys(jsonb) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- Una sola primaria por cliente (sanear + índice parcial único)
-- ---------------------------------------------------------------------------
-- Preferir primaria alineada con default_seller_id; resto a secundaria.
with ranked as (
  select
    a.id,
    row_number() over (
      partition by a.customer_id
      order by
        (a.seller_user_id is not distinct from c.default_seller_id) desc nulls last,
        a.created_at asc nulls last,
        a.id asc
    ) as rn
  from public.customer_assignments a
  left join public.customers c on c.id = a.customer_id
  where a.is_primary = true
)
update public.customer_assignments a
set is_primary = false
from ranked r
where a.id = r.id
  and r.rn > 1;

create unique index if not exists customer_assignments_one_primary_per_customer_idx
  on public.customer_assignments (customer_id)
  where is_primary = true;

-- ---------------------------------------------------------------------------
-- BEFORE INSERT
-- ---------------------------------------------------------------------------
create or replace function public.customers_vendor_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.sheet_extra is not null
     and not public.customers_sheet_extra_rejects_admin_keys(new.sheet_extra) then
    raise exception 'customers_sheet_extra_admin_keys_forbidden' using errcode = '42501';
  end if;

  if public.is_crm_manager() then
    if new.default_seller_id is not null
       and not exists (
         select 1 from public.users u
         where u.id = new.default_seller_id
           and coalesce(u.is_active, true) = true
           and u.role = 'vendor'
       ) then
      raise exception 'customers_invalid_default_seller' using errcode = '22023';
    end if;
    return new;
  end if;

  if public.is_active_vendor() then
    new.default_seller_id := auth.uid();
    new.workbook_id := null;
    new.is_active := true;
    return new;
  end if;

  if auth.uid() is not null then
    raise exception 'customers_insert_forbidden_for_role' using errcode = '42501';
  end if;

  -- service_role / quotes: NULL OK; si viene set, debe ser vendor activo
  if new.default_seller_id is not null
     and not exists (
       select 1 from public.users u
       where u.id = new.default_seller_id
         and coalesce(u.is_active, true) = true
         and u.role = 'vendor'
     ) then
    raise exception 'customers_invalid_default_seller' using errcode = '22023';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_customers_vendor_before_insert on public.customers;
create trigger trg_customers_vendor_before_insert
  before insert on public.customers
  for each row
  execute function public.customers_vendor_before_insert();

-- ---------------------------------------------------------------------------
-- AFTER INSERT: assignment primaria atómica
-- ---------------------------------------------------------------------------
create or replace function public.customers_after_insert_assignment()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.default_seller_id is null then
    return new;
  end if;

  -- Asegura como máximo una primaria: degrada otras antes de insertar
  update public.customer_assignments
  set is_primary = false
  where customer_id = new.id
    and is_primary = true
    and seller_user_id is distinct from new.default_seller_id;

  insert into public.customer_assignments (
    customer_id, seller_user_id, is_primary, assigned_by
  )
  values (new.id, new.default_seller_id, true, auth.uid())
  on conflict on constraint customer_assignments_customer_id_seller_user_id_key
  do update set is_primary = true;

  return new;
end;
$$;

drop trigger if exists trg_customers_after_insert_assignment on public.customers;
create trigger trg_customers_after_insert_assignment
  after insert on public.customers
  for each row
  execute function public.customers_after_insert_assignment();

-- ---------------------------------------------------------------------------
-- BEFORE UPDATE
-- ---------------------------------------------------------------------------
create or replace function public.customers_vendor_before_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.sheet_extra is not null
     and not public.customers_sheet_extra_rejects_admin_keys(new.sheet_extra) then
    raise exception 'customers_sheet_extra_admin_keys_forbidden' using errcode = '42501';
  end if;

  if public.is_crm_manager() then
    new.updated_at := now();
    return new;
  end if;

  if public.is_active_vendor() then
    if new.id is distinct from old.id then
      raise exception 'vendor_cannot_change_id' using errcode = '42501';
    end if;
    if new.is_active is distinct from old.is_active then
      raise exception 'vendor_cannot_change_is_active' using errcode = '42501';
    end if;
    if new.default_seller_id is distinct from old.default_seller_id then
      raise exception 'vendor_cannot_change_default_seller_id' using errcode = '42501';
    end if;
    if new.workbook_id is distinct from old.workbook_id then
      raise exception 'vendor_cannot_change_workbook_id' using errcode = '42501';
    end if;
    if new.created_at is distinct from old.created_at then
      raise exception 'vendor_cannot_change_created_at' using errcode = '42501';
    end if;
    new.updated_at := now();
    return new;
  end if;

  if auth.uid() is not null then
    raise exception 'customers_update_forbidden_for_role' using errcode = '42501';
  end if;

  return new;
end;
$$;

drop trigger if exists trg_customers_vendor_before_update on public.customers;
create trigger trg_customers_vendor_before_update
  before update on public.customers
  for each row
  execute function public.customers_vendor_before_update();

revoke all on function public.customers_vendor_before_insert() from public, anon;
revoke all on function public.customers_after_insert_assignment() from public, anon;
revoke all on function public.customers_vendor_before_update() from public, anon;

-- ---------------------------------------------------------------------------
-- RPC alta
-- ---------------------------------------------------------------------------
create or replace function public.crm_create_my_establishment(
  p_name text,
  p_contact_name text default null,
  p_phone text default null,
  p_email text default null,
  p_city text default null,
  p_zone text default null,
  p_notes text default null,
  p_document_id text default null,
  p_address text default null,
  p_sheet_extra jsonb default '{}'::jsonb,
  p_workbook_id uuid default null
)
returns public.customers
language plpgsql
security definer
set search_path = public
as $$
declare
  v_row public.customers;
  v_is_vendor boolean := public.is_active_vendor();
  v_is_manager boolean := public.is_crm_manager();
  v_workbook uuid;
  v_seller uuid;
begin
  if not v_is_vendor and not v_is_manager then
    raise exception 'crm_create_forbidden' using errcode = '42501';
  end if;
  if p_name is null or length(trim(p_name)) = 0 then
    raise exception 'crm_create_name_required' using errcode = '22023';
  end if;
  if p_sheet_extra is not null
     and not public.customers_sheet_extra_rejects_admin_keys(p_sheet_extra) then
    raise exception 'customers_sheet_extra_admin_keys_forbidden' using errcode = '42501';
  end if;

  if v_is_vendor then
    v_workbook := null;
    v_seller := auth.uid();
  else
    v_workbook := p_workbook_id;
    v_seller := null;
  end if;

  insert into public.customers (
    name, contact_name, phone, email, city, zone, notes,
    document_id, address, sheet_extra, workbook_id, is_active,
    default_seller_id, updated_at
  ) values (
    trim(p_name),
    nullif(trim(coalesce(p_contact_name, '')), ''),
    nullif(trim(coalesce(p_phone, '')), ''),
    nullif(trim(coalesce(p_email, '')), ''),
    nullif(trim(coalesce(p_city, '')), ''),
    nullif(trim(coalesce(p_zone, '')), ''),
    nullif(trim(coalesce(p_notes, '')), ''),
    nullif(trim(coalesce(p_document_id, '')), ''),
    nullif(trim(coalesce(p_address, '')), ''),
    coalesce(p_sheet_extra, '{}'::jsonb),
    v_workbook,
    true,
    v_seller,
    now()
  )
  returning * into v_row;

  return v_row;
end;
$$;

-- ---------------------------------------------------------------------------
-- RPC manager: admin + reasignación (máx. 1 primaria; secundarias intactas)
-- ---------------------------------------------------------------------------
create or replace function public.crm_manager_patch_customer_admin(
  p_id uuid,
  p_is_active boolean default null,
  p_default_seller_id uuid default null,
  p_set_default_seller boolean default false,
  p_workbook_id uuid default null,
  p_set_workbook boolean default false
)
returns public.customers
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old public.customers;
  v_row public.customers;
  v_new_seller uuid;
begin
  if not public.is_crm_manager() then
    raise exception 'crm_manager_patch_forbidden' using errcode = '42501';
  end if;
  if p_id is null then
    raise exception 'crm_manager_patch_id_required' using errcode = '22023';
  end if;

  select * into v_old from public.customers where id = p_id for update;
  if not found then
    raise exception 'crm_manager_patch_not_found' using errcode = 'P0002';
  end if;

  if p_set_default_seller then
    v_new_seller := p_default_seller_id;

    if v_new_seller is not null then
      if not exists (
        select 1 from public.users u
        where u.id = v_new_seller
          and coalesce(u.is_active, true) = true
          and u.role = 'vendor'
      ) then
        raise exception 'crm_manager_invalid_vendor_target' using errcode = '22023';
      end if;
    end if;

    if v_new_seller is null then
      -- Cero primarias: eliminar solo filas primarias; secundarias intactas
      delete from public.customer_assignments a
      where a.customer_id = p_id
        and a.is_primary = true;
    else
      -- Quitar primaria del default anterior (pierde acceso si no tiene secundaria)
      if v_old.default_seller_id is not null
         and v_old.default_seller_id is distinct from v_new_seller then
        delete from public.customer_assignments a
        where a.customer_id = p_id
          and a.seller_user_id = v_old.default_seller_id
          and a.is_primary = true;
      end if;
      -- Ninguna otra primaria puede quedar
      update public.customer_assignments
      set is_primary = false
      where customer_id = p_id
        and is_primary = true
        and seller_user_id is distinct from v_new_seller;
    end if;
  end if;

  update public.customers c
  set
    is_active = case when p_is_active is null then c.is_active else p_is_active end,
    default_seller_id = case
      when p_set_default_seller then p_default_seller_id
      else c.default_seller_id
    end,
    workbook_id = case
      when p_set_workbook then p_workbook_id
      else c.workbook_id
    end,
    updated_at = now()
  where c.id = p_id
  returning * into v_row;

  if p_set_default_seller and p_default_seller_id is not null then
    insert into public.customer_assignments (
      customer_id, seller_user_id, is_primary, assigned_by
    )
    values (p_id, p_default_seller_id, true, auth.uid())
    on conflict on constraint customer_assignments_customer_id_seller_user_id_key
    do update set is_primary = true;
  end if;

  return v_row;
end;
$$;

revoke all on function public.crm_create_my_establishment(
  text, text, text, text, text, text, text, text, text, jsonb, uuid
) from public, anon;
grant execute on function public.crm_create_my_establishment(
  text, text, text, text, text, text, text, text, text, jsonb, uuid
) to authenticated, service_role;

revoke all on function public.crm_manager_patch_customer_admin(
  uuid, boolean, uuid, boolean, uuid, boolean
) from public, anon;
grant execute on function public.crm_manager_patch_customer_admin(
  uuid, boolean, uuid, boolean, uuid, boolean
) to authenticated, service_role;

-- ---------------------------------------------------------------------------
-- RLS customers
-- ---------------------------------------------------------------------------
alter table public.customers enable row level security;

do $$
declare pol record;
begin
  for pol in
    select policyname from pg_policies
    where schemaname = 'public' and tablename = 'customers'
  loop
    execute format('drop policy if exists %I on public.customers', pol.policyname);
  end loop;
end
$$;

-- default_seller_id = auth.uid() cubre INSERT … RETURNING: la fn
-- seller_can_access_customer reconsulta y puede fallar en ese chequeo.
create policy customers_select_scoped
  on public.customers for select to authenticated
  using (
    public.is_crm_manager()
    or public.seller_can_access_customer(id)
    or (
      default_seller_id is not null
      and default_seller_id = auth.uid()
    )
  );

-- WITH CHECK no exige default_seller_id/is_active/workbook_id:
-- authenticated no tiene GRANT INSERT en esas columnas; el BEFORE trigger
-- (SECURITY DEFINER) las fuerza. Exigirlas aquí provoca 42501 en alta vendor.
create policy customers_insert_scoped
  on public.customers for insert to authenticated
  with check (
    public.is_crm_manager()
    or public.is_active_vendor()
  );

create policy customers_update_scoped
  on public.customers for update to authenticated
  using (
    public.is_crm_manager()
    or (public.is_active_vendor() and public.seller_can_access_customer(id))
  )
  with check (
    public.is_crm_manager()
    or (public.is_active_vendor() and public.seller_can_access_customer(id))
  );

create policy customers_delete_manager
  on public.customers for delete to authenticated
  using (public.is_crm_manager());

-- ---------------------------------------------------------------------------
-- Privilegios: revocar residuales de columna + conceder solo comerciales
-- ---------------------------------------------------------------------------
revoke all on table public.customers from public;
revoke all on table public.customers from anon;
revoke all on table public.customers from authenticated;

do $$
declare
  r record;
begin
  for r in
    select column_name
    from information_schema.columns
    where table_schema = 'public' and table_name = 'customers'
  loop
    -- Incluye PUBLIC: privilegios heredados vía rol public en Postgres
    execute format(
      'revoke insert (%I) on table public.customers from public, anon, authenticated',
      r.column_name
    );
    execute format(
      'revoke update (%I) on table public.customers from public, anon, authenticated',
      r.column_name
    );
    execute format(
      'revoke select (%I) on table public.customers from public, anon',
      r.column_name
    );
  end loop;
end
$$;

grant select, delete on table public.customers to authenticated;

grant insert (
  name, contact_name, phone, address, zone, document_id, email, city, notes, sheet_extra
) on table public.customers to authenticated;

grant update (
  name, contact_name, phone, address, zone, document_id, email, city, notes, sheet_extra
) on table public.customers to authenticated;

grant all on table public.customers to service_role;

comment on function public.crm_manager_patch_customer_admin is
  'Apolo v5: manager admin fields; reasignación deja ≤1 primaria; NULL deja 0 primarias; secundarias se conservan.';
comment on index public.customer_assignments_one_primary_per_customer_idx is
  'Apolo v5: como máximo una asignación is_primary=true por customer_id.';
