-- 020 · Presencia / selfie de check-in
-- presence_override: vendedor marcó «registrar sin verificación»
-- visit_evidences.kind: evidencia | selfie

alter table public.sales_visits
  add column if not exists presence_override boolean not null default false;

comment on column public.sales_visits.presence_override is
  'true = el vendedor registró sin estar en radio GPS (excepción).';

alter table public.visit_evidences
  add column if not exists kind text not null default 'evidencia';

do $$
begin
  if not exists (
    select 1 from pg_constraint
    where conname = 'visit_evidences_kind_check'
  ) then
    alter table public.visit_evidences
      add constraint visit_evidences_kind_check
      check (kind in ('evidencia', 'selfie'));
  end if;
end $$;

comment on column public.visit_evidences.kind is
  'evidencia = fotos del local; selfie = foto del vendedor en check-in.';
