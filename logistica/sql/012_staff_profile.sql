-- Perfil de personal sobre public.users.
-- No crea otra tabla de login. El DNI no autentica.
-- Ejecutar en el SQL Editor de Supabase (idempotente).

alter table public.users
  add column if not exists document_id text;

alter table public.users
  add column if not exists phone text;

alter table public.users
  add column if not exists employee_code text;

alter table public.users
  add column if not exists job_title text;

alter table public.users
  add column if not exists hire_date date;

alter table public.users
  add column if not exists notes text;

alter table public.users
  add column if not exists must_change_password boolean not null default false;

alter table public.users
  add column if not exists deactivated_at timestamptz;

alter table public.users
  add column if not exists deactivated_by uuid references public.users(id) on delete set null;

create unique index if not exists users_document_id_uniq
  on public.users (document_id)
  where document_id is not null and length(btrim(document_id)) > 0;

create unique index if not exists users_employee_code_uniq
  on public.users (lower(employee_code))
  where employee_code is not null and length(btrim(employee_code)) > 0;

comment on column public.users.document_id is 'DNI u otro documento laboral. No es contraseña.';
comment on column public.users.employee_code is 'Código interno de personal.';
comment on column public.users.must_change_password is 'True hasta que la persona activa su cuenta y elige contraseña.';
