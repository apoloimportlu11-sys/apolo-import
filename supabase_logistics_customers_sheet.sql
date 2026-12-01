-- Apolo Logística — Clientes tipo hoja (establecimiento + contacto + extras)
-- Ejecutar en Supabase SQL Editor (idempotente).
-- Requiere supabase_logistics_crm_field.sql previo.

alter table public.customers
  add column if not exists contact_name text;

alter table public.customers
  add column if not exists sheet_extra jsonb;

update public.customers
set sheet_extra = '{}'::jsonb
where sheet_extra is null;

alter table public.customers
  alter column sheet_extra set default '{}'::jsonb;

create index if not exists customers_contact_name_idx
  on public.customers (contact_name);

create index if not exists customers_document_id_idx
  on public.customers (document_id);

create index if not exists customers_city_idx
  on public.customers (city);

create index if not exists customers_sheet_extra_gin
  on public.customers using gin (sheet_extra);

comment on column public.customers.contact_name is
  'Persona de contacto (columna CLIENTE del listado tipo Excel).';

comment on column public.customers.name is
  'Nombre del establecimiento / negocio.';

comment on column public.customers.sheet_extra is
  'Campos personalizados de la hoja de clientes (columnas extra del contador).';
