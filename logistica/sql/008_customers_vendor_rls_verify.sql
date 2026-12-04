-- Verificación 008 v5 — primaria única + reasignación + column grants
-- Ejecutar DESPUÉS de 008. Termina en ROLLBACK. Sin datos persistentes.
-- Usa GET DIAGNOSTICS ROW_COUNT cuando RLS filtra sin lanzar error.
-- Denegaciones esperadas: sqlstate 42501 o mensaje ~ permission denied /
--   vendor_cannot_ / customers_ / crm_ / sheet_extra / insufficient.
-- Si solo hay 1 vendor activo: se omiten las pruebas de reasignación A→B (NOTICE).

begin;

do $$
declare
  v_vendor uuid;
  v_vendor2 uuid;
  v_admin uuid;
  v_other uuid;
  v_by_default uuid;
  v_by_assign uuid;
  v_created uuid;
  v_reassign uuid;
  v_rpc public.customers;
  v_seen integer;
  v_rc integer;
  v_prim integer;
  v_wb uuid := '00000000-0000-4000-8000-000000000099'::uuid;
  v_fake uuid := '00000000-0000-4000-8000-000000000066'::uuid;
  v_bad_id uuid := '00000000-0000-4000-8000-000000000077'::uuid;
  v_has_second boolean := false;
begin
  select id into v_vendor from public.users
  where role = 'vendor' and coalesce(is_active, true) order by created_at limit 1;
  select id into v_admin from public.users
  where role = 'admin' and coalesce(is_active, true) order by created_at limit 1;
  select id into v_vendor2 from public.users
  where role = 'vendor' and coalesce(is_active, true) and id is distinct from v_vendor
  order by created_at limit 1;

  v_has_second := v_vendor2 is not null;

  if v_vendor is null or v_admin is null then
    raise exception 'Se necesita un vendor y un admin activos';
  end if;

  select c.id into v_other
  from public.customers c
  where coalesce(c.is_active, true) = true
    and c.default_seller_id is distinct from v_vendor
    and (not v_has_second or c.default_seller_id is distinct from v_vendor2)
    and not exists (
      select 1 from public.customer_assignments a
      where a.customer_id = c.id and a.seller_user_id = v_vendor
    )
  order by c.created_at limit 1;

  if v_other is null then
    raise exception 'Se necesita un cliente no asignado al vendor';
  end if;

  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_admin, 'role', 'authenticated')::text,
    true
  );

  -- Admin ve global
  select count(*) into v_seen from public.customers where id = v_other;
  if v_seen <> 1 then
    raise exception 'FALLO: admin no ve global';
  end if;

  -- Target inválido / no-vendor
  insert into public.customers (name, phone) values ('__v5_reassign__', '800')
  returning id into v_reassign;

  begin
    perform public.crm_manager_patch_customer_admin(
      p_id := v_reassign,
      p_set_default_seller := true,
      p_default_seller_id := v_fake
    );
    raise exception 'FALLO: RPC aceptó vendor inexistente';
  exception when others then
    if sqlerrm like 'FALLO:%' then raise; end if;
    if sqlerrm not like '%crm_manager_invalid_vendor_target%' then
      raise exception 'FALLO: error inesperado target inválido: %', sqlerrm;
    end if;
  end;

  begin
    perform public.crm_manager_patch_customer_admin(
      p_id := v_reassign,
      p_set_default_seller := true,
      p_default_seller_id := v_admin
    );
    raise exception 'FALLO: RPC aceptó admin como vendor';
  exception when others then
    if sqlerrm like 'FALLO:%' then raise; end if;
    if sqlerrm not like '%crm_manager_invalid_vendor_target%' then
      raise exception 'FALLO: error inesperado admin-as-vendor: %', sqlerrm;
    end if;
  end;

  perform public.crm_manager_patch_customer_admin(
    p_id := v_reassign,
    p_set_default_seller := true,
    p_default_seller_id := v_vendor,
    p_is_active := true
  );

  select count(*) into v_prim
  from public.customer_assignments
  where customer_id = v_reassign and is_primary;
  if v_prim <> 1 then
    raise exception 'FALLO: tras crear default se esperaba exactamente 1 primaria (=% )', v_prim;
  end if;

  insert into public.customers (name, phone) values ('__v5_by_default__', '801')
  returning id into v_by_default;
  perform public.crm_manager_patch_customer_admin(
    p_id := v_by_default,
    p_set_default_seller := true,
    p_default_seller_id := v_vendor
  );

  insert into public.customers (name, phone) values ('__v5_by_assign__', '802')
  returning id into v_by_assign;
  if v_has_second then
    perform public.crm_manager_patch_customer_admin(
      p_id := v_by_assign,
      p_set_default_seller := true,
      p_default_seller_id := v_vendor2
    );
  end if;
  -- Secundaria: nunca degradar primaria existente
  insert into public.customer_assignments (customer_id, seller_user_id, is_primary, assigned_by)
  values (v_by_assign, v_vendor, false, v_admin)
  on conflict on constraint customer_assignments_customer_id_seller_user_id_key
  do update set is_primary = customer_assignments.is_primary;

  -- Secundaria a conservar en v_reassign (vendor2) mientras A es primaria
  if v_has_second then
    insert into public.customer_assignments (customer_id, seller_user_id, is_primary, assigned_by)
    values (v_reassign, v_vendor2, false, v_admin)
    on conflict on constraint customer_assignments_customer_id_seller_user_id_key
    do update set is_primary = customer_assignments.is_primary;
  end if;

  -- Column grants: authenticated no UPDATE campos admin
  begin
    update public.customers set is_active = false where id = v_by_default;
    raise exception 'FALLO: authenticated UPDATE is_active (column grant)';
  exception when others then
    if sqlerrm like 'FALLO:%' then raise; end if;
    if sqlstate is distinct from '42501'
       and sqlerrm !~* 'permission denied|insufficient' then
      raise exception 'FALLO: denegacion inesperada is_active: % (%)', sqlerrm, sqlstate;
    end if;
  end;

  begin
    update public.customers set default_seller_id = v_admin where id = v_by_default;
    raise exception 'FALLO: authenticated UPDATE default_seller_id (column grant)';
  exception when others then
    if sqlerrm like 'FALLO:%' then raise; end if;
    if sqlstate is distinct from '42501'
       and sqlerrm !~* 'permission denied|insufficient' then
      raise exception 'FALLO: denegacion inesperada default_seller_id: % (%)', sqlerrm, sqlstate;
    end if;
  end;

  begin
    update public.customers set workbook_id = v_wb where id = v_by_default;
    raise exception 'FALLO: authenticated UPDATE workbook_id (column grant)';
  exception when others then
    if sqlerrm like 'FALLO:%' then raise; end if;
    if sqlstate is distinct from '42501'
       and sqlerrm !~* 'permission denied|insufficient' then
      raise exception 'FALLO: denegacion inesperada workbook_id: % (%)', sqlerrm, sqlstate;
    end if;
  end;

  -- ----- VENDOR -----
  perform set_config('request.jwt.claim.sub', v_vendor::text, true);
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_vendor, 'role', 'authenticated')::text,
    true
  );

  select count(*) into v_seen from public.customers where id = v_other;
  if v_seen <> 0 then
    raise exception 'FALLO: vendor ve ajeno';
  end if;

  update public.customers set phone = 'hack' where id = v_other;
  get diagnostics v_rc = row_count;
  if v_rc <> 0 then
    raise exception 'FALLO: vendor editó ajeno (rc=%)', v_rc;
  end if;

  select count(*) into v_seen from public.customers where id = v_by_assign;
  if v_seen <> 1 then
    raise exception 'FALLO: vendor no ve por assignment';
  end if;

  update public.customers
  set phone = '911', notes = 'ok', sheet_extra = '{"zona_extra":"1"}'::jsonb
  where id = v_by_assign;
  get diagnostics v_rc = row_count;
  if v_rc <> 1 then
    raise exception 'FALLO: vendor no editó assignment (rc=%)', v_rc;
  end if;

  update public.customers set phone = '912' where id = v_by_default;
  get diagnostics v_rc = row_count;
  if v_rc <> 1 then
    raise exception 'FALLO: vendor no editó default';
  end if;

  begin
    insert into public.customers (id, name) values (v_bad_id, '__bad_id__');
    raise exception 'FALLO: vendor insertó id personalizado';
  exception when others then
    if sqlerrm like 'FALLO:%' then raise; end if;
    if sqlstate is distinct from '42501'
       and sqlerrm !~* 'permission denied|insufficient|vendor_cannot_|customers_|crm_|sheet_extra' then
      raise exception 'FALLO: denegacion inesperada: % (%)', sqlerrm, sqlstate;
    end if;
  end;

  begin
    insert into public.customers (name, created_at)
    values ('__bad_ca__', now() - interval '1 year');
    raise exception 'FALLO: vendor insertó created_at';
  exception when others then
    if sqlerrm like 'FALLO:%' then raise; end if;
    if sqlstate is distinct from '42501'
       and sqlerrm !~* 'permission denied|insufficient|vendor_cannot_|customers_|crm_|sheet_extra' then
      raise exception 'FALLO: denegacion inesperada: % (%)', sqlerrm, sqlstate;
    end if;
  end;

  begin
    insert into public.customers (name, workbook_id) values ('__bad_wb__', v_wb);
    raise exception 'FALLO: vendor insertó workbook_id';
  exception when others then
    if sqlerrm like 'FALLO:%' then raise; end if;
    if sqlstate is distinct from '42501'
       and sqlerrm !~* 'permission denied|insufficient|vendor_cannot_|customers_|crm_|sheet_extra' then
      raise exception 'FALLO: denegacion inesperada: % (%)', sqlerrm, sqlstate;
    end if;
  end;

  begin
    insert into public.customers (name, default_seller_id) values ('__bad_ds__', v_admin);
    raise exception 'FALLO: vendor insertó default_seller_id';
  exception when others then
    if sqlerrm like 'FALLO:%' then raise; end if;
    if sqlstate is distinct from '42501'
       and sqlerrm !~* 'permission denied|insufficient|vendor_cannot_|customers_|crm_|sheet_extra' then
      raise exception 'FALLO: denegacion inesperada: % (%)', sqlerrm, sqlstate;
    end if;
  end;

  insert into public.customers (name, phone) values ('__v5_ins__', '920')
  returning id into v_created;

  if exists (
    select 1 from public.customers
    where id = v_created
      and (
        default_seller_id is distinct from v_vendor
        or workbook_id is not null
        or coalesce(is_active, false) is not true
      )
  ) then
    raise exception 'FALLO: trigger no forzó seller/active/workbook';
  end if;

  select count(*) into v_prim
  from public.customer_assignments
  where customer_id = v_created and is_primary;
  if v_prim <> 1 then
    raise exception 'FALLO: alta vendor no dejó exactamente 1 primaria (=% )', v_prim;
  end if;

  begin
    update public.customers set is_active = false where id = v_created;
    raise exception 'FALLO: vendor UPDATE is_active';
  exception when others then
    if sqlerrm like 'FALLO:%' then raise; end if;
    if sqlstate is distinct from '42501'
       and sqlerrm !~* 'permission denied|insufficient|vendor_cannot_|customers_|crm_|sheet_extra' then
      raise exception 'FALLO: denegacion inesperada: % (%)', sqlerrm, sqlstate;
    end if;
  end;

  begin
    update public.customers set default_seller_id = v_admin where id = v_created;
    raise exception 'FALLO: vendor UPDATE default_seller_id';
  exception when others then
    if sqlerrm like 'FALLO:%' then raise; end if;
    if sqlstate is distinct from '42501'
       and sqlerrm !~* 'permission denied|insufficient|vendor_cannot_|customers_|crm_|sheet_extra' then
      raise exception 'FALLO: denegacion inesperada: % (%)', sqlerrm, sqlstate;
    end if;
  end;

  begin
    update public.customers set workbook_id = v_wb where id = v_created;
    raise exception 'FALLO: vendor UPDATE workbook_id';
  exception when others then
    if sqlerrm like 'FALLO:%' then raise; end if;
    if sqlstate is distinct from '42501'
       and sqlerrm !~* 'permission denied|insufficient|vendor_cannot_|customers_|crm_|sheet_extra' then
      raise exception 'FALLO: denegacion inesperada: % (%)', sqlerrm, sqlstate;
    end if;
  end;

  begin
    update public.customers set updated_at = now() - interval '1 year' where id = v_created;
    raise exception 'FALLO: vendor UPDATE updated_at';
  exception when others then
    if sqlerrm like 'FALLO:%' then raise; end if;
    if sqlstate is distinct from '42501'
       and sqlerrm !~* 'permission denied|insufficient|vendor_cannot_|customers_|crm_|sheet_extra' then
      raise exception 'FALLO: denegacion inesperada: % (%)', sqlerrm, sqlstate;
    end if;
  end;

  begin
    update public.customers set created_at = now() - interval '1 year' where id = v_created;
    raise exception 'FALLO: vendor UPDATE created_at';
  exception when others then
    if sqlerrm like 'FALLO:%' then raise; end if;
    if sqlstate is distinct from '42501'
       and sqlerrm !~* 'permission denied|insufficient|vendor_cannot_|customers_|crm_|sheet_extra' then
      raise exception 'FALLO: denegacion inesperada: % (%)', sqlerrm, sqlstate;
    end if;
  end;

  begin
    update public.customers
    set sheet_extra = '{"meta":{"Is_Active":true}}'::jsonb
    where id = v_created;
    raise exception 'FALLO: sheet_extra anidado admin aceptado';
  exception when others then
    if sqlerrm like 'FALLO:%' then raise; end if;
    if sqlstate is distinct from '42501'
       and sqlerrm !~* 'permission denied|insufficient|vendor_cannot_|customers_|crm_|sheet_extra' then
      raise exception 'FALLO: denegacion inesperada: % (%)', sqlerrm, sqlstate;
    end if;
  end;

  delete from public.customers where id = v_created;
  get diagnostics v_rc = row_count;
  if v_rc <> 0 then
    raise exception 'FALLO: vendor eliminó (rc=%)', v_rc;
  end if;

  select * into v_rpc from public.crm_create_my_establishment(
    p_name := '__v5_rpc__',
    p_workbook_id := v_wb,
    p_sheet_extra := '{"ok":"1"}'::jsonb
  );
  if v_rpc.workbook_id is not null or v_rpc.default_seller_id is distinct from v_vendor then
    raise exception 'FALLO: RPC workbook/seller incorrecto';
  end if;
  select count(*) into v_prim
  from public.customer_assignments
  where customer_id = v_rpc.id and is_primary;
  if v_prim <> 1 then
    raise exception 'FALLO: RPC sin exactamente 1 primaria';
  end if;
  v_created := v_rpc.id;

  begin
    perform public.crm_manager_patch_customer_admin(
      p_id := v_created, p_is_active := false
    );
    raise exception 'FALLO: vendor usó RPC manager';
  exception when others then
    if sqlerrm like 'FALLO:%' then raise; end if;
    if sqlstate is distinct from '42501'
       and sqlerrm !~* 'permission denied|insufficient|vendor_cannot_|customers_|crm_|sheet_extra' then
      raise exception 'FALLO: denegacion inesperada: % (%)', sqlerrm, sqlstate;
    end if;
  end;

  -- Reasignación A→B (requiere 2 vendors)
  if not v_has_second then
    raise notice 'OMITIDO: pruebas de reasignación A→B (solo 1 vendor activo en users). Incluye: exactamente 1 primaria tras A→B, pérdida de acceso de A, retención de secundaria, 0 primarias con default NULL.';
  else
    perform set_config('request.jwt.claim.sub', v_admin::text, true);
    perform set_config(
      'request.jwt.claims',
      json_build_object('sub', v_admin, 'role', 'authenticated')::text,
      true
    );

    perform public.crm_manager_patch_customer_admin(
      p_id := v_reassign,
      p_set_default_seller := true,
      p_default_seller_id := v_vendor2
    );

    select count(*) into v_prim
    from public.customer_assignments
    where customer_id = v_reassign and is_primary;
    if v_prim <> 1 then
      raise exception 'FALLO: tras reasignar A→B se esperaba exactamente 1 primaria (=% )', v_prim;
    end if;

    if exists (
      select 1 from public.customer_assignments
      where customer_id = v_reassign and seller_user_id = v_vendor and is_primary
    ) then
      raise exception 'FALLO: primaria antigua de A sigue tras reasignar';
    end if;

    if exists (
      select 1 from public.customer_assignments
      where customer_id = v_reassign and seller_user_id = v_vendor
    ) then
      raise exception 'FALLO: A conserva assignment sin secundaria legítima';
    end if;

    if not exists (
      select 1 from public.customer_assignments
      where customer_id = v_reassign and seller_user_id = v_vendor2 and is_primary
    ) then
      raise exception 'FALLO: B no quedó como primaria';
    end if;

    -- Conservación: la fila secundaria previa de B no se borró (se promovió)
    select count(*) into v_seen
    from public.customer_assignments
    where customer_id = v_reassign and seller_user_id = v_vendor2;
    if v_seen <> 1 then
      raise exception 'FALLO: A→B no conservó la assignment de B (count=%)', v_seen;
    end if;

    perform set_config('request.jwt.claim.sub', v_vendor::text, true);
    perform set_config(
      'request.jwt.claims',
      json_build_object('sub', v_vendor, 'role', 'authenticated')::text,
      true
    );
    select count(*) into v_seen from public.customers where id = v_reassign;
    if v_seen <> 0 then
      raise exception 'FALLO: A sigue viendo sin otra asignación';
    end if;

    perform set_config('request.jwt.claim.sub', v_vendor2::text, true);
    perform set_config(
      'request.jwt.claims',
      json_build_object('sub', v_vendor2, 'role', 'authenticated')::text,
      true
    );
    select count(*) into v_seen from public.customers where id = v_reassign;
    if v_seen <> 1 then
      raise exception 'FALLO: B no ve tras reasignar';
    end if;

    -- Secundaria legítima de A + NULL en default
    perform set_config('request.jwt.claim.sub', v_admin::text, true);
    perform set_config(
      'request.jwt.claims',
      json_build_object('sub', v_admin, 'role', 'authenticated')::text,
      true
    );
    insert into public.customer_assignments (customer_id, seller_user_id, is_primary, assigned_by)
    values (v_reassign, v_vendor, false, v_admin)
    on conflict on constraint customer_assignments_customer_id_seller_user_id_key
    do update set is_primary = customer_assignments.is_primary;

    perform set_config('request.jwt.claim.sub', v_vendor::text, true);
    perform set_config(
      'request.jwt.claims',
      json_build_object('sub', v_vendor, 'role', 'authenticated')::text,
      true
    );
    select count(*) into v_seen from public.customers where id = v_reassign;
    if v_seen <> 1 then
      raise exception 'FALLO: secundaria legítima de A no da acceso';
    end if;

    perform set_config('request.jwt.claim.sub', v_admin::text, true);
    perform set_config(
      'request.jwt.claims',
      json_build_object('sub', v_admin, 'role', 'authenticated')::text,
      true
    );
    perform public.crm_manager_patch_customer_admin(
      p_id := v_reassign,
      p_set_default_seller := true,
      p_default_seller_id := null
    );

    select count(*) into v_prim
    from public.customer_assignments
    where customer_id = v_reassign and is_primary;
    if v_prim <> 0 then
      raise exception 'FALLO: NULL debía dejar exactamente 0 primarias (=% )', v_prim;
    end if;

    if not exists (
      select 1 from public.customer_assignments
      where customer_id = v_reassign and seller_user_id = v_vendor and is_primary = false
    ) then
      raise exception 'FALLO: NULL borró secundaria legítima de A';
    end if;
  end if;

  -- PUBLIC: sin privilegios de tabla/columna admin heredados
  if has_table_privilege('public', 'public.customers', 'SELECT')
     or has_table_privilege('public', 'public.customers', 'INSERT')
     or has_table_privilege('public', 'public.customers', 'UPDATE')
     or has_table_privilege('public', 'public.customers', 'DELETE') then
    raise exception 'FALLO: rol PUBLIC conserva privilegios de tabla sobre customers';
  end if;
  if has_column_privilege('public', 'public.customers', 'is_active', 'UPDATE')
     or has_column_privilege('public', 'public.customers', 'default_seller_id', 'UPDATE')
     or has_column_privilege('public', 'public.customers', 'workbook_id', 'UPDATE') then
    raise exception 'FALLO: rol PUBLIC conserva UPDATE de columnas admin';
  end if;

  -- service_role: cotizaciones (default_seller_id NULL) deben poder insertar
  execute 'set local role service_role';
  insert into public.customers (name, phone, default_seller_id)
  values ('__v5_service_quote__', '830', null)
  returning id into v_by_default; -- reutiliza var uuid (ROLLBACK al final)
  if v_by_default is null then
    raise exception 'FALLO: service_role no insertó cliente con default_seller_id NULL';
  end if;
  if exists (
    select 1 from public.customers
    where id = v_by_default and default_seller_id is not null
  ) then
    raise exception 'FALLO: service_role forzó default_seller_id no-NULL (rompe quotes)';
  end if;

  -- ANON (privilegios insuficientes o 0 filas; no abortar el script)
  execute 'set local role anon';
  perform set_config('request.jwt.claim.sub', '', true);
  perform set_config('request.jwt.claims', '{}', true);

  begin
    select count(*) into v_seen from public.customers;
    if v_seen > 0 then
      raise exception 'FALLO: anon leyó filas';
    end if;
  exception when others then
    if sqlerrm like 'FALLO:%' then raise; end if;
    if sqlstate is distinct from '42501'
       and sqlerrm !~* 'permission denied|insufficient' then
      raise exception 'FALLO: anon SELECT error inesperado: % (%)', sqlerrm, sqlstate;
    end if;
  end;

  begin
    insert into public.customers (name) values ('__anon__');
    raise exception 'FALLO: anon insertó';
  exception when others then
    if sqlerrm like 'FALLO:%' then raise; end if;
    if sqlstate is distinct from '42501'
       and sqlerrm !~* 'permission denied|insufficient' then
      raise exception 'FALLO: anon INSERT error inesperado: % (%)', sqlerrm, sqlstate;
    end if;
  end;

  begin
    update public.customers set name = 'x' where id = v_by_default;
    get diagnostics v_rc = row_count;
    if v_rc <> 0 then
      raise exception 'FALLO: anon actualizó (rc=%)', v_rc;
    end if;
  exception when others then
    if sqlerrm like 'FALLO:%' then raise; end if;
    if sqlstate is distinct from '42501'
       and sqlerrm !~* 'permission denied|insufficient' then
      raise exception 'FALLO: anon UPDATE error inesperado: % (%)', sqlerrm, sqlstate;
    end if;
  end;

  begin
    update public.customers set is_active = false where id = v_by_default;
    raise exception 'FALLO: anon UPDATE is_active (column grant)';
  exception when others then
    if sqlerrm like 'FALLO:%' then raise; end if;
    if sqlstate is distinct from '42501'
       and sqlerrm !~* 'permission denied|insufficient' then
      raise exception 'FALLO: anon admin-col error inesperado: % (%)', sqlerrm, sqlstate;
    end if;
  end;

  begin
    delete from public.customers where id = v_by_default;
    get diagnostics v_rc = row_count;
    if v_rc <> 0 then
      raise exception 'FALLO: anon borró (rc=%)', v_rc;
    end if;
  exception when others then
    if sqlerrm like 'FALLO:%' then raise; end if;
    if sqlstate is distinct from '42501'
       and sqlerrm !~* 'permission denied|insufficient' then
      raise exception 'FALLO: anon DELETE error inesperado: % (%)', sqlerrm, sqlstate;
    end if;
  end;

  -- Admin archiva
  execute 'set local role authenticated';
  perform set_config('request.jwt.claim.sub', v_admin::text, true);
  perform set_config(
    'request.jwt.claims',
    json_build_object('sub', v_admin, 'role', 'authenticated')::text,
    true
  );
  perform public.crm_manager_patch_customer_admin(
    p_id := v_created, p_is_active := false
  );
  select count(*) into v_seen
  from public.customers where id = v_created and is_active = false;
  if v_seen <> 1 then
    raise exception 'FALLO: admin no archivó';
  end if;

  raise notice 'OK: 008 customers vendor RLS verify v5 passed';
end;
$$;

rollback;
