-- C.2 paso C — assignments + sales_visits.
-- Prerrequisito: 017a + 017b

-- ---------------------------------------------------------------------------
-- customer_assignments
-- ---------------------------------------------------------------------------
drop policy if exists customer_assignments_select_scoped on public.customer_assignments;
create policy customer_assignments_select_scoped
  on public.customer_assignments for select to authenticated
  using (
    public.is_staff_admin()
    or seller_user_id = auth.uid()
    or public.staff_supervises_user(seller_user_id)
  );

drop policy if exists customer_assignments_insert_manager on public.customer_assignments;
create policy customer_assignments_insert_manager
  on public.customer_assignments for insert to authenticated
  with check (public.crm_can_manage_seller(seller_user_id));

drop policy if exists customer_assignments_update_manager on public.customer_assignments;
create policy customer_assignments_update_manager
  on public.customer_assignments for update to authenticated
  using (public.crm_can_manage_seller(seller_user_id))
  with check (public.crm_can_manage_seller(seller_user_id));

drop policy if exists customer_assignments_delete_manager on public.customer_assignments;
create policy customer_assignments_delete_manager
  on public.customer_assignments for delete to authenticated
  using (
    public.is_staff_admin()
    or public.crm_can_manage_seller(seller_user_id)
  );

-- ---------------------------------------------------------------------------
-- sales_visits
-- ---------------------------------------------------------------------------
drop policy if exists sales_visits_select_scoped on public.sales_visits;
create policy sales_visits_select_scoped
  on public.sales_visits for select to authenticated
  using (
    public.is_staff_admin()
    or seller_user_id = auth.uid()
    or public.staff_supervises_user(seller_user_id)
  );

drop policy if exists sales_visits_insert_scoped on public.sales_visits;
create policy sales_visits_insert_scoped
  on public.sales_visits for insert to authenticated
  with check (
    public.is_staff_admin()
    or (
      public.is_active_supervisor()
      and public.staff_supervises_user(seller_user_id)
      and public.seller_can_access_customer(customer_id)
    )
    or (
      public.is_active_vendor()
      and seller_user_id = auth.uid()
      and public.seller_can_access_customer(customer_id)
    )
  );

drop policy if exists sales_visits_update_scoped on public.sales_visits;
create policy sales_visits_update_scoped
  on public.sales_visits for update to authenticated
  using (
    public.is_staff_admin()
    or seller_user_id = auth.uid()
    or public.staff_supervises_user(seller_user_id)
  )
  with check (
    public.is_staff_admin()
    or (
      public.is_active_supervisor()
      and public.staff_supervises_user(seller_user_id)
      and public.seller_can_access_customer(customer_id)
    )
    or (
      public.is_active_vendor()
      and seller_user_id = auth.uid()
      and public.seller_can_access_customer(customer_id)
    )
  );

drop policy if exists sales_visits_delete_manager on public.sales_visits;
create policy sales_visits_delete_manager
  on public.sales_visits for delete to authenticated
  using (public.is_staff_admin());

