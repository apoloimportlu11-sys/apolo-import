-- Fase F.1 — Storage bucket privado visit-evidences
-- Prerrequisito: 018a. Path: {visit_id}/{filename}
-- Pausar npm run dev si hay deadlock.

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'visit-evidences',
  'visit-evidences',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do update
set public = excluded.public,
    file_size_limit = excluded.file_size_limit,
    allowed_mime_types = excluded.allowed_mime_types;

drop policy if exists visit_evidences_storage_select on storage.objects;
drop policy if exists visit_evidences_storage_insert on storage.objects;
drop policy if exists visit_evidences_storage_update on storage.objects;
drop policy if exists visit_evidences_storage_delete on storage.objects;

create policy visit_evidences_storage_select
  on storage.objects for select
  to authenticated
  using (
    bucket_id = 'visit-evidences'
    and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
    and public.sales_visit_accessible(((storage.foldername(name))[1])::uuid)
  );

create policy visit_evidences_storage_insert
  on storage.objects for insert
  to authenticated
  with check (
    bucket_id = 'visit-evidences'
    and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
    and public.sales_visit_accessible(((storage.foldername(name))[1])::uuid)
  );

create policy visit_evidences_storage_update
  on storage.objects for update
  to authenticated
  using (
    bucket_id = 'visit-evidences'
    and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
    and public.sales_visit_accessible(((storage.foldername(name))[1])::uuid)
  )
  with check (
    bucket_id = 'visit-evidences'
    and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
    and public.sales_visit_accessible(((storage.foldername(name))[1])::uuid)
  );

create policy visit_evidences_storage_delete
  on storage.objects for delete
  to authenticated
  using (
    bucket_id = 'visit-evidences'
    and (storage.foldername(name))[1] ~* '^[0-9a-f-]{36}$'
    and public.sales_visit_accessible(((storage.foldername(name))[1])::uuid)
  );
