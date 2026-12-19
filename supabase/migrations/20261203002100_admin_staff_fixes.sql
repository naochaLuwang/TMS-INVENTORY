-- Phase 3.6 fix-ups: validate array elements against the correct alias and
-- remove Supabase's default anon EXECUTE grant.

create or replace function public.admin_upsert_staff(
  p_user_id uuid,
  p_full_name text,
  p_role_codes text[],
  p_location_ids uuid[],
  p_is_active boolean
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_profile public.profiles%rowtype;
  v_before jsonb;
  v_had_access boolean;
  v_owner_count integer;
begin
  if not app.is_active_user() then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if not app.has_permission('admin.roles') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if p_user_id = app.actor_id() and not coalesce(p_is_active, true) then
    raise exception 'CONFLICT: you cannot deactivate your own account'
      using errcode = 'P0001';
  end if;
  if p_full_name is null or length(trim(p_full_name)) = 0 then
    raise exception 'VALIDATION_FAILED: name is required' using errcode = 'P0001';
  end if;

  select * into v_profile
  from public.profiles
  where id = p_user_id
  for update;
  if not found then
    raise exception 'NOT_FOUND: staff' using errcode = 'P0001';
  end if;

  p_role_codes := (
    select coalesce(array_agg(distinct c.code), array[]::text[])
    from unnest(coalesce(p_role_codes, array[]::text[])) as c(code)
  );
  p_location_ids := (
    select coalesce(array_agg(distinct l.location_id), array[]::uuid[])
    from unnest(coalesce(p_location_ids, array[]::uuid[])) as l(location_id)
  );

  if cardinality(p_role_codes) = 0 then
    raise exception 'VALIDATION_FAILED: at least one role is required'
      using errcode = 'P0001';
  end if;
  if exists (
    select 1 from unnest(p_role_codes) as c(code)
    where not exists (select 1 from public.roles r where r.code = c.code)
  ) then
    raise exception 'VALIDATION_FAILED: unknown role' using errcode = 'P0001';
  end if;

  if cardinality(p_location_ids) = 0
     and not ('owner' = any (p_role_codes) or 'super_admin' = any (p_role_codes)) then
    raise exception 'VALIDATION_FAILED: at least one location is required'
      using errcode = 'P0001';
  end if;
  if exists (
    select 1 from unnest(p_location_ids) as l(location_id)
    where not exists (
      select 1 from public.locations loc
      where loc.id = l.location_id
        and loc.is_active
        and not loc.is_system
        and loc.type in ('warehouse', 'branch')
    )
  ) then
    raise exception 'VALIDATION_FAILED: invalid location' using errcode = 'P0001';
  end if;

  if exists (
    select 1
    from public.user_roles ur
    join public.roles r on r.id = ur.role_id
    where ur.user_id = p_user_id and r.code = 'owner'
  ) and (not ('owner' = any (p_role_codes)) or not coalesce(p_is_active, true)) then
    select count(*)
    into v_owner_count
    from public.user_roles ur
    join public.roles r on r.id = ur.role_id
    join public.profiles pr on pr.id = ur.user_id
    where r.code = 'owner'
      and pr.is_active
      and ur.user_id <> p_user_id;
    if v_owner_count = 0 then
      raise exception 'CONFLICT: cannot remove the last owner'
        using errcode = 'P0001';
    end if;
  end if;

  v_had_access := exists (
    select 1 from public.user_roles where user_id = p_user_id
    union all
    select 1 from public.user_locations where user_id = p_user_id
  );

  v_before := jsonb_build_object(
    'full_name', v_profile.full_name,
    'is_active', v_profile.is_active,
    'roles', (
      select coalesce(jsonb_agg(r.code order by r.code), '[]'::jsonb)
      from public.user_roles ur
      join public.roles r on r.id = ur.role_id
      where ur.user_id = p_user_id
    ),
    'locations', (
      select coalesce(jsonb_agg(ul.location_id::text order by l.code), '[]'::jsonb)
      from public.user_locations ul
      join public.locations l on l.id = ul.location_id
      where ul.user_id = p_user_id
    )
  );

  update public.profiles
  set full_name = p_full_name,
      is_active = coalesce(p_is_active, true)
  where id = p_user_id;

  delete from public.user_roles where user_id = p_user_id;
  insert into public.user_roles (user_id, role_id)
  select p_user_id, r.id
  from public.roles r
  where r.code = any (p_role_codes);

  delete from public.user_locations where user_id = p_user_id;
  insert into public.user_locations (user_id, location_id)
  select p_user_id, l.id
  from public.locations l
  where l.id = any (p_location_ids);

  insert into public.audit_logs (
    actor_id, action, entity_type, entity_id, before, after
  ) values (
    app.actor_id(),
    case when v_had_access then 'staff.update' else 'staff.create' end,
    'profile',
    p_user_id,
    v_before,
    jsonb_build_object(
      'full_name', p_full_name,
      'is_active', coalesce(p_is_active, true),
      'roles', to_jsonb(p_role_codes),
      'locations', to_jsonb(p_location_ids)
    )
  );

  return jsonb_build_object('user_id', p_user_id);
end;
$$;

revoke all on function public.admin_upsert_staff(uuid, text, text[], uuid[], boolean)
  from public, anon;
grant execute on function public.admin_upsert_staff(uuid, text, text[], uuid[], boolean)
  to authenticated;
