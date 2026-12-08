-- C.2 paso A — solo funciones (bajo lock). Idempotente.
-- Si hay deadlock: para `npm run dev` un momento y reintenta.

create or replace function public.is_staff_admin()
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
      and u.role = 'admin'
  );
$$;

create or replace function public.is_active_supervisor()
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
      and u.role = 'supervisor'
  );
$$;

create or replace function public.staff_supervises_user(target_user_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    target_user_id is not null
    and (
      public.is_staff_admin()
      or (
        public.is_active_supervisor()
        and exists (
          select 1
          from public.staff_team_members me
          join public.staff_team_members them
            on them.team_id = me.team_id
           and them.user_id = target_user_id
          join public.staff_teams t on t.id = me.team_id
          where me.user_id = auth.uid()
            and me.member_role = 'supervisor'
            and coalesce(t.is_active, true) = true
        )
      )
    );
$$;

create or replace function public.is_crm_manager()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_staff_admin();
$$;

create or replace function public.is_orders_manager()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.is_staff_admin();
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
      public.is_staff_admin()
      or exists (
        select 1
        from public.customer_assignments a
        where a.customer_id = target_customer_id
          and a.seller_user_id = auth.uid()
      )
      or exists (
        select 1
        from public.customers c
        where c.id = target_customer_id
          and c.default_seller_id = auth.uid()
      )
      or (
        public.is_active_supervisor()
        and (
          exists (
            select 1
            from public.customers c
            where c.id = target_customer_id
              and public.staff_supervises_user(c.default_seller_id)
          )
          or exists (
            select 1
            from public.customer_assignments a
            where a.customer_id = target_customer_id
              and public.staff_supervises_user(a.seller_user_id)
          )
        )
      )
    );
$$;

create or replace function public.crm_can_manage_seller(target_seller_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select
    public.is_staff_admin()
    or (
      public.is_active_supervisor()
      and public.staff_supervises_user(target_seller_id)
      and exists (
        select 1 from public.users u
        where u.id = target_seller_id
          and coalesce(u.is_active, true) = true
          and u.role = 'vendor'
      )
    );
$$;

revoke all on function public.is_staff_admin() from public, anon;
revoke all on function public.is_active_supervisor() from public, anon;
revoke all on function public.staff_supervises_user(uuid) from public, anon;
revoke all on function public.is_crm_manager() from public, anon;
revoke all on function public.is_orders_manager() from public, anon;
revoke all on function public.seller_can_access_customer(uuid) from public, anon;
revoke all on function public.crm_can_manage_seller(uuid) from public, anon;

grant execute on function public.is_staff_admin() to authenticated, service_role;
grant execute on function public.is_active_supervisor() to authenticated, service_role;
grant execute on function public.staff_supervises_user(uuid) to authenticated, service_role;
grant execute on function public.is_crm_manager() to authenticated, service_role;
grant execute on function public.is_orders_manager() to authenticated, service_role;
grant execute on function public.seller_can_access_customer(uuid) to authenticated, service_role;
grant execute on function public.crm_can_manage_seller(uuid) to authenticated, service_role;

comment on function public.is_crm_manager() is 'Fase C.2: solo admin. Supervisor usa staff_supervises_user / seller_can_access_customer.';
comment on function public.staff_supervises_user(uuid) is 'Admin o supervisor con member_role=supervisor en equipo compartido activo.';
