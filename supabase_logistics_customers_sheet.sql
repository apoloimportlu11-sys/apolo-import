-- Apolo Logística — Clientes tipo hoja (libros + columnas + deduplicación)
-- Ejecutar en Supabase SQL Editor (idempotente).
-- Requiere supabase_logistics_crm_field.sql previo.

alter table public.customers
  add column if not exists contact_name text;

alter table public.customers
  add column if not exists zone text;

alter table public.customers
  add column if not exists sheet_extra jsonb;

-- Migra ZONA desde sheet_extra si ya existía como columna personalizada
update public.customers
set zone = nullif(trim(coalesce(sheet_extra->>'zone', sheet_extra->>'zona', '')), '')
where zone is null
  and (
    coalesce(sheet_extra->>'zone', '') <> ''
    or coalesce(sheet_extra->>'zona', '') <> ''
  );

update public.customers
set sheet_extra = '{}'::jsonb
where sheet_extra is null;

alter table public.customers
  alter column sheet_extra set default '{}'::jsonb;

-- ---------------------------------------------------------------------------
-- Libros (workbooks): varias hojas CLIENTES, cada una con sus columnas
-- ---------------------------------------------------------------------------
create table if not exists public.customer_workbooks (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  description text,
  custom_columns jsonb not null default '[]'::jsonb,
  visible_ids jsonb not null default '["name","contact_name","phone","address","zone","document_id"]'::jsonb,
  is_active boolean not null default true,
  created_by uuid references public.users(id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists customer_workbooks_active_idx
  on public.customer_workbooks (is_active, updated_at desc);

create index if not exists customer_workbooks_name_idx
  on public.customer_workbooks (name);

-- Libro por defecto para clientes existentes
insert into public.customer_workbooks (id, name, description)
select
  '00000000-0000-4000-8000-000000000001'::uuid,
  'Clientes principal',
  'Libro por defecto de la hoja CLIENTES'
where not exists (
  select 1 from public.customer_workbooks
  where id = '00000000-0000-4000-8000-000000000001'::uuid
);

alter table public.customers
  add column if not exists workbook_id uuid references public.customer_workbooks(id) on delete set null;

update public.customers
set workbook_id = '00000000-0000-4000-8000-000000000001'::uuid
where workbook_id is null;

create index if not exists customers_workbook_idx
  on public.customers (workbook_id);

create index if not exists customers_contact_name_idx
  on public.customers (contact_name);

create index if not exists customers_document_id_idx
  on public.customers (document_id);

create index if not exists customers_city_idx
  on public.customers (city);

create index if not exists customers_zone_idx
  on public.customers (zone);

create index if not exists customers_sheet_extra_gin
  on public.customers using gin (sheet_extra);

-- Índices de apoyo a deduplicación (no únicos: datos históricos pueden repetirse)
create index if not exists customers_doc_active_idx
  on public.customers (document_id)
  where is_active is distinct from false and document_id is not null and document_id <> '';

create index if not exists customers_phone_active_idx
  on public.customers (phone)
  where is_active is distinct from false and phone is not null and phone <> '';

create index if not exists customers_name_lower_idx
  on public.customers (lower(name));

alter table public.customer_workbooks enable row level security;

drop policy if exists customer_workbooks_crm on public.customer_workbooks;
create policy customer_workbooks_crm
  on public.customer_workbooks for all to authenticated
  using (public.is_crm_seller())
  with check (public.is_crm_seller());

comment on table public.customer_workbooks is
  'Libros / hojas CLIENTES. Cada libro guarda columnas personalizadas y visible_ids.';

comment on column public.customers.workbook_id is
  'Libro (hoja) al que pertenece el cliente.';

comment on column public.customers.contact_name is
  'Persona de contacto (columna CLIENTE del listado tipo Excel).';

comment on column public.customers.name is
  'Nombre del establecimiento / negocio.';

comment on column public.customers.zone is
  'Zona / sector comercial (columna ZONA del Excel de clientes).';

comment on column public.customers.sheet_extra is
  'Campos personalizados de la hoja de clientes (columnas extra del contador).';
