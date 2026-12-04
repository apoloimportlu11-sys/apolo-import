-- Parche puntual tras 008: arregla alta vendor (RLS 42501 en INSERT).
-- Causa: WITH CHECK exigía default_seller_id = auth.uid() pero authenticated
-- no tiene GRANT INSERT en esa columna; el trigger la rellena después.
-- Ejecutar en SQL Editor. Idempotente.

drop policy if exists customers_insert_scoped on public.customers;

create policy customers_insert_scoped
  on public.customers for insert to authenticated
  with check (
    public.is_crm_manager()
    or public.is_active_vendor()
  );

comment on policy customers_insert_scoped on public.customers is
  'Manager o vendor activo; seller/workbook/active los fuerza customers_vendor_before_insert.';
