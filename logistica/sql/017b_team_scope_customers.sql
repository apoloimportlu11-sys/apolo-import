-- C.2 paso B — customers policies + triggers + RPC patch.
-- Prerrequisito: 017a_team_scope_helpers.sql
-- Si deadlock: para npm run dev y reintenta.

-- ---------------------------------------------------------------------------
-- customers
-- ---------------------------------------------------------------------------
drop policy if exists customers_select_scoped on public.customers;
create policy customers_select_scoped
  on public.customers for select to authenticated
  using (
    public.seller_can_access_customer(id)
    or (
      default_seller_id is not null
      and default_seller_id = auth.uid()
    )
  );

drop policy if exists customers_insert_scoped on public.customers;
create policy customers_insert_scoped
  on public.customers for insert to authenticated
  with check (
    public.is_staff_admin()
    or public.is_active_supervisor()
    or public.is_active_vendor()
  );

drop policy if exists customers_update_scoped on public.customers;
create policy customers_update_scoped
  on public.customers for update to authenticated
  using (
    public.is_staff_admin()
    or (
      public.is_active_supervisor()
      and public.seller_can_access_customer(id)
    )
    or (
      public.is_active_vendor()
      and public.seller_can_access_customer(id)
    )
  )
  with check (
    public.is_staff_admin()
    or (
      public.is_active_supervisor()
      and public.seller_can_access_customer(id)
    )
    or (
      public.is_active_vendor()
      and public.seller_can_access_customer(id)
    )
  );

drop policy if exists customers_delete_manager on public.customers;
create policy customers_delete_manager
  on public.customers for delete to authenticated
  using (public.is_staff_admin());

-- Triggers: supervisor actúa como manager (no fuerza seller=self)
create or replace function public.customers_vendor_before_insert()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.sheet_extra is not null
     and not public.customers_sheet_extra_rejects_admin_keys(new.sheet_extra) then
    raise exception 'customers_sheet_extra_admin_keys_forbidden' using errcode = '42501';
  end if;

  if public.is_staff_admin() or public.is_active_supervisor() then
    if new.default_seller_id is not null then
      if public.is_active_supervisor()
         and not public.crm_can_manage_seller(new.default_seller_id) then
        raise exception 'supervisor_seller_out_of_team' using errcode = '42501';
      end if;
      if not exists (
        select 1 from public.users u
        where u.id = new.default_seller_id
          and coalesce(u.is_active, true) = true
          and u.role = 'vendor'
      ) then
        raise exception 'customers_invalid_default_seller' using errcode = '22023';
      end if;
    end if;
    return new;
  end if;

  if public.is_active_vendor() then
    new.default_seller_id := auth.uid();
    new.workbook_id := null;
    new.is_active := true;
    return new;
  end if;

  if auth.uid() is not null then
    raise exception 'customers_insert_forbidden_for_role' using errcode = '42501';
  end if;

  if new.default_seller_id is not null
     and not exists (
       select 1 from public.users u
       where u.id = new.default_seller_id
         and coalesce(u.is_active, true) = true
         and u.role = 'vendor'
     ) then
    raise exception 'customers_invalid_default_seller' using errcode = '22023';
  end if;

  return new;
end;
$$;

create or replace function public.customers_vendor_before_update()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if new.sheet_extra is not null
     and not public.customers_sheet_extra_rejects_admin_keys(new.sheet_extra) then
    raise exception 'customers_sheet_extra_admin_keys_forbidden' using errcode = '42501';
  end if;

  if public.is_staff_admin() then
    if new.default_seller_id is not null
       and not exists (
         select 1 from public.users u
         where u.id = new.default_seller_id
           and coalesce(u.is_active, true) = true
           and u.role = 'vendor'
       ) then
      raise exception 'customers_invalid_default_seller' using errcode = '22023';
    end if;
    return new;
  end if;

  if public.is_active_supervisor() then
    if new.default_seller_id is distinct from old.default_seller_id then
      if new.default_seller_id is not null
         and not public.crm_can_manage_seller(new.default_seller_id) then
        raise exception 'supervisor_seller_out_of_team' using errcode = '42501';
      end if;
    end if;
    if new.workbook_id is distinct from old.workbook_id then
      raise exception 'supervisor_cannot_change_workbook_id' using errcode = '42501';
    end if;
    new.updated_at := now();
    return new;
  end if;

  if public.is_active_vendor() then
    if new.id is distinct from old.id then
      raise exception 'vendor_cannot_change_id' using errcode = '42501';
    end if;
    if new.is_active is distinct from old.is_active then
      raise exception 'vendor_cannot_change_is_active' using errcode = '42501';
    end if;
    if new.default_seller_id is distinct from old.default_seller_id then
      raise exception 'vendor_cannot_change_default_seller_id' using errcode = '42501';
    end if;
    if new.workbook_id is distinct from old.workbook_id then
      raise exception 'vendor_cannot_change_workbook_id' using errcode = '42501';
    end if;
    if new.created_at is distinct from old.created_at then
      raise exception 'vendor_cannot_change_created_at' using errcode = '42501';
    end if;
    new.updated_at := now();
    return new;
  end if;

  if auth.uid() is not null then
    raise exception 'customers_update_forbidden_for_role' using errcode = '42501';
  end if;

  return new;
end;
$$;

-- RPC patch: admin siempre; supervisor solo cartera de equipo + vendor del equipo
create or replace function public.crm_manager_patch_customer_admin(
  p_id uuid,
  p_is_active boolean default null,
  p_default_seller_id uuid default null,
  p_set_default_seller boolean default false,
  p_workbook_id uuid default null,
  p_set_workbook boolean default false
)
returns public.customers
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old public.customers;
  v_row public.customers;
  v_new_seller uuid;
begin
  if not (public.is_staff_admin() or public.is_active_supervisor()) then
    raise exception 'crm_manager_patch_forbidden' using errcode = '42501';
  end if;
  if p_id is null then
    raise exception 'crm_manager_patch_id_required' using errcode = '22023';
  end if;

  select * into v_old from public.customers where id = p_id for update;
  if not found then
    raise exception 'crm_manager_patch_not_found' using errcode = 'P0002';
  end if;

  if public.is_active_supervisor()
     and not public.is_staff_admin()
     and not public.seller_can_access_customer(p_id) then
    raise exception 'crm_manager_patch_out_of_scope' using errcode = '42501';
  end if;

  if p_set_workbook and public.is_active_supervisor() and not public.is_staff_admin() then
    raise exception 'supervisor_cannot_change_workbook_id' using errcode = '42501';
  end if;

  if p_set_default_seller then
    v_new_seller := p_default_seller_id;

    if v_new_seller is not null then
      if not exists (
        select 1 from public.users u
        where u.id = v_new_seller
          and coalesce(u.is_active, true) = true
          and u.role = 'vendor'
      ) then
        raise exception 'crm_manager_invalid_vendor_target' using errcode = '22023';
      end if;
      if public.is_active_supervisor()
         and not public.is_staff_admin()
         and not public.crm_can_manage_seller(v_new_seller) then
        raise exception 'supervisor_seller_out_of_team' using errcode = '42501';
      end if;
    end if;

    if v_new_seller is null then
      delete from public.customer_assignments a
      where a.customer_id = p_id
        and a.is_primary = true;
    else
      if v_old.default_seller_id is not null
         and v_old.default_seller_id is distinct from v_new_seller then
        delete from public.customer_assignments a
        where a.customer_id = p_id
          and a.seller_user_id = v_old.default_seller_id
          and a.is_primary = true;
      end if;
      update public.customer_assignments
      set is_primary = false
      where customer_id = p_id
        and is_primary = true
        and seller_user_id is distinct from v_new_seller;
    end if;
  end if;

  update public.customers c
  set
    is_active = case when p_is_active is null then c.is_active else p_is_active end,
    default_seller_id = case
      when p_set_default_seller then p_default_seller_id
      else c.default_seller_id
    end,
    workbook_id = case
      when p_set_workbook then p_workbook_id
      else c.workbook_id
    end,
    updated_at = now()
  where c.id = p_id
  returning * into v_row;

  if p_set_default_seller and p_default_seller_id is not null then
    insert into public.customer_assignments (
      customer_id, seller_user_id, is_primary, assigned_by
    )
    values (p_id, p_default_seller_id, true, auth.uid())
    on conflict on constraint customer_assignments_customer_id_seller_user_id_key
    do update set is_primary = true;
  end if;

  return v_row;
end;
$$;

