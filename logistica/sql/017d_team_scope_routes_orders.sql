-- C.2 paso D — field_routes + orders insert.
-- Prerrequisito: 017a + 017b + 017c

-- ---------------------------------------------------------------------------
-- field_routes
-- ---------------------------------------------------------------------------
drop policy if exists field_routes_select on public.field_routes;
create policy field_routes_select
  on public.field_routes for select to authenticated
  using (
    public.is_staff_admin()
    or seller_user_id = auth.uid()
    or public.staff_supervises_user(seller_user_id)
  );

drop policy if exists field_routes_write on public.field_routes;
create policy field_routes_write
  on public.field_routes for all to authenticated
  using (
    public.is_staff_admin()
    or public.staff_supervises_user(seller_user_id)
  )
  with check (
    public.is_staff_admin()
    or public.staff_supervises_user(seller_user_id)
  );

drop policy if exists field_route_stops_select on public.field_route_stops;
create policy field_route_stops_select
  on public.field_route_stops for select to authenticated
  using (
    exists (
      select 1 from public.field_routes r
      where r.id = route_id
        and (
          public.is_staff_admin()
          or r.seller_user_id = auth.uid()
          or public.staff_supervises_user(r.seller_user_id)
        )
    )
  );

drop policy if exists field_route_stops_write on public.field_route_stops;
create policy field_route_stops_write
  on public.field_route_stops for all to authenticated
  using (
    exists (
      select 1 from public.field_routes r
      where r.id = route_id
        and (
          public.is_staff_admin()
          or public.staff_supervises_user(r.seller_user_id)
        )
    )
  )
  with check (
    exists (
      select 1 from public.field_routes r
      where r.id = route_id
        and (
          public.is_staff_admin()
          or public.staff_supervises_user(r.seller_user_id)
        )
    )
  );

-- ---------------------------------------------------------------------------
-- orders insert: admin o supervisor con cliente de equipo o vendor cartera
-- ---------------------------------------------------------------------------
drop policy if exists orders_insert_scoped on public.orders;
create policy orders_insert_scoped
  on public.orders for insert to authenticated
  with check (
    public.is_staff_admin()
    or (
      public.is_active_supervisor()
      and public.seller_can_access_customer(customer_id)
      and (
        seller_user_id is null
        or public.staff_supervises_user(seller_user_id)
        or seller_user_id = auth.uid()
      )
    )
    or (
      public.is_active_vendor()
      and seller_user_id = auth.uid()
      and public.seller_can_access_customer(customer_id)
    )
  );
