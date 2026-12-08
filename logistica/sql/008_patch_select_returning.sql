-- Parche Fase A: alta vendor con INSERT … RETURNING (PostgREST / verify 008).
-- Causa: customers_select_scoped solo usaba seller_can_access_customer(id), que
-- reconsulta la tabla; en el chequeo SELECT del RETURNING esa ruta puede fallar
-- aunque el BEFORE trigger ya puso default_seller_id = auth.uid().
-- PostgreSQL reporta ese fallo como: new row violates row-level security policy.
--
-- Idempotente. Pegar en Supabase SQL Editor y luego re-correr
-- 008_customers_vendor_rls_verify.sql (hace ROLLBACK).

drop policy if exists customers_select_scoped on public.customers;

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

comment on policy customers_select_scoped on public.customers is
  'Manager, cartera (fn) o default_seller_id = auth.uid() (cubre INSERT RETURNING).';
