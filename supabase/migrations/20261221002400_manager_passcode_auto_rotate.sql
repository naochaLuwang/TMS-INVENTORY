-- Auto-rotate the Branch Manager unlock passcode on every successful use.
-- Stores the current 6-digit passcode in private.manager_elevation_secrets
-- (readable only by admin.roles via admin_get_manager_passcodes).

alter table private.manager_elevation_secrets
  add column if not exists current_passcode text;

create or replace function app.random_6digit_code()
returns text
language sql
volatile
security definer
set search_path = ''
as $$
  select lpad(
    (
      ((get_byte(b, 0)::bigint * 65536 + get_byte(b, 1)::bigint * 256 + get_byte(b, 2)::bigint) % 900000) + 100000
    )::text,
    6,
    '0'
  )
  from (select extensions.gen_random_bytes(3) as b) t;
$$;

revoke execute on function app.random_6digit_code()
  from public, anon, authenticated;

create or replace function public.admin_set_manager_passcode(
  p_location_id uuid,
  p_passcode text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_scope text;
  v_code text := trim(coalesce(p_passcode, ''));
begin
  if not app.has_permission('admin.roles') then
    raise exception 'FORBIDDEN: admin.roles required' using errcode = 'P0001';
  end if;

  if length(v_code) < 4 or length(v_code) > 32 then
    raise exception 'VALIDATION_FAILED: Passcode must be 4 to 32 characters.' using errcode = 'P0001';
  end if;

  v_scope := case
    when p_location_id is null then 'global'
    else 'loc:' || p_location_id::text
  end;

  insert into private.manager_elevation_secrets (
    scope, location_id, passcode_hash, current_passcode,
    failed_attempts, locked_until, updated_at, updated_by
  )
  values (
    v_scope,
    p_location_id,
    extensions.crypt(v_code, extensions.gen_salt('bf')),
    v_code,
    0,
    null,
    now(),
    app.actor_id()
  )
  on conflict (scope) do update set
    passcode_hash = excluded.passcode_hash,
    current_passcode = excluded.current_passcode,
    failed_attempts = 0,
    locked_until = null,
    updated_at = now(),
    updated_by = app.actor_id();

  if p_location_id is null then
    delete from private.manager_elevation_sessions;
  else
    delete from private.manager_elevation_sessions where location_id = p_location_id;
  end if;

  insert into public.audit_logs (
    actor_id, action, entity_type, entity_id, after, reason
  )
  values (
    app.actor_id(),
    'manager.passcode.updated',
    'location',
    p_location_id,
    jsonb_build_object('scope', v_scope),
    'Manager unlock passcode updated'
  );

  return jsonb_build_object('ok', true, 'scope', v_scope, 'current_passcode', v_code);
end;
$$;

create or replace function public.admin_rotate_manager_passcode(
  p_location_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text := app.random_6digit_code();
begin
  return public.admin_set_manager_passcode(p_location_id, v_code);
end;
$$;

create or replace function public.admin_get_manager_passcodes()
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
begin
  if not app.has_permission('admin.roles') then
    raise exception 'FORBIDDEN: admin.roles required' using errcode = 'P0001';
  end if;

  return coalesce(
    (
      select jsonb_agg(
        jsonb_build_object(
          'scope', s.scope,
          'location_id', s.location_id,
          'current_passcode', s.current_passcode,
          'updated_at', s.updated_at
        )
        order by (s.location_id is not null), s.scope
      )
      from private.manager_elevation_secrets s
    ),
    '[]'::jsonb
  );
end;
$$;

create or replace function public.unlock_manager_elevation(
  p_passcode text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := app.actor_id();
  v_location_id uuid;
  v_secret private.manager_elevation_secrets%rowtype;
  v_expires_at timestamptz;
  v_perms text[];
  v_next_code text;
begin
  if v_user_id is null or not app.is_active_user() then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;

  if p_passcode is null or length(trim(p_passcode)) = 0 then
    raise exception 'VALIDATION_FAILED: Enter the manager passcode.' using errcode = 'P0001';
  end if;

  select ul.location_id into v_location_id
  from public.user_locations ul
  where ul.user_id = v_user_id
  limit 1;

  if v_location_id is not null then
    select * into v_secret
    from private.manager_elevation_secrets
    where scope = 'loc:' || v_location_id::text
    for update;
  end if;

  if not found then
    select * into v_secret
    from private.manager_elevation_secrets
    where scope = 'global'
    for update;
  end if;

  if not found then
    raise exception 'VALIDATION_FAILED: Manager unlock passcode is not configured yet. Ask an admin to set it in /admin.' using errcode = 'P0001';
  end if;

  if v_secret.locked_until is not null and v_secret.locked_until > now() then
    raise exception 'FORBIDDEN: Too many failed attempts. Try again later.' using errcode = 'P0001';
  end if;

  if extensions.crypt(trim(p_passcode), v_secret.passcode_hash) <> v_secret.passcode_hash then
    if v_secret.failed_attempts + 1 >= 5 then
      update private.manager_elevation_secrets
      set failed_attempts = 0,
          locked_until = now() + interval '15 minutes',
          updated_at = now()
      where scope = v_secret.scope;
    else
      update private.manager_elevation_secrets
      set failed_attempts = v_secret.failed_attempts + 1,
          updated_at = now()
      where scope = v_secret.scope;
    end if;
    raise exception 'FORBIDDEN: Incorrect manager passcode.' using errcode = 'P0001';
  end if;

  -- Auto-rotate to a fresh 6-digit one-time passcode immediately on use.
  v_next_code := app.random_6digit_code();

  update private.manager_elevation_secrets
  set passcode_hash = extensions.crypt(v_next_code, extensions.gen_salt('bf')),
      current_passcode = v_next_code,
      failed_attempts = 0,
      locked_until = null,
      updated_at = now()
  where scope = v_secret.scope;

  v_expires_at := now() + interval '1 hour';

  delete from private.manager_elevation_sessions where expires_at <= now();

  insert into private.manager_elevation_sessions (user_id, location_id, expires_at, created_at)
  values (v_user_id, v_location_id, v_expires_at, now())
  on conflict (user_id) do update set
    location_id = excluded.location_id,
    expires_at = excluded.expires_at,
    created_at = excluded.created_at;

  select coalesce(array_agg(p.code order by p.code), array[]::text[])
  into v_perms
  from public.roles r
  join public.role_permissions rp on rp.role_id = r.id
  join public.permissions p on p.id = rp.permission_id
  where r.code = 'branch_manager';

  insert into public.audit_logs (
    actor_id, action, entity_type, entity_id, after, reason
  )
  values (
    v_user_id,
    'manager.elevation.unlocked',
    'profile',
    v_user_id,
    jsonb_build_object(
      'location_id', v_location_id,
      'expires_at', v_expires_at,
      'rotated', true
    ),
    '1-hour branch manager passcode unlock (passcode rotated)'
  );

  return jsonb_build_object(
    'active', true,
    'expires_at', v_expires_at,
    'permissions', v_perms
  );
end;
$$;

revoke all on function public.admin_rotate_manager_passcode(uuid) from public, anon, authenticated;
revoke all on function public.admin_get_manager_passcodes() from public, anon, authenticated;

grant execute on function public.admin_rotate_manager_passcode(uuid) to authenticated;
grant execute on function public.admin_get_manager_passcodes() to authenticated;
