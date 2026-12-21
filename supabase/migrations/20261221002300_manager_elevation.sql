-- 1-hour Branch Manager Passcode Elevation
-- Allows a signed-in associate at a counter/branch to temporarily unlock
-- branch_manager permissions for 1 hour using a manager passcode set in /admin.

create table if not exists private.manager_elevation_secrets (
  scope text primary key,
  location_id uuid references public.locations (id) on delete cascade,
  passcode_hash text not null,
  failed_attempts integer not null default 0 check (failed_attempts >= 0),
  locked_until timestamptz,
  updated_at timestamptz not null default now(),
  updated_by uuid references public.profiles (id) on delete set null
);

create table if not exists private.manager_elevation_sessions (
  user_id uuid primary key references public.profiles (id) on delete cascade,
  location_id uuid references public.locations (id) on delete set null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);

create index if not exists manager_elevation_sessions_expiry_idx
  on private.manager_elevation_sessions (expires_at);

alter table private.manager_elevation_secrets enable row level security;
alter table private.manager_elevation_sessions enable row level security;

revoke all on private.manager_elevation_secrets, private.manager_elevation_sessions
  from public, anon, authenticated;

-- Update app.has_permission so an active 1-hour elevation session grants
-- branch_manager permissions (and only branch_manager permissions) in RLS & RPCs.
create or replace function app.has_permission(p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles ur
    join public.role_permissions rp on rp.role_id = ur.role_id
    join public.permissions p on p.id = rp.permission_id
    where ur.user_id = auth.uid()
      and p.code = p_permission
  )
  or exists (
    select 1
    from private.manager_elevation_sessions mes
    join public.roles r on r.code = 'branch_manager'
    join public.role_permissions rp on rp.role_id = r.id
    join public.permissions p on p.id = rp.permission_id
    where mes.user_id = auth.uid()
      and mes.expires_at > now()
      and p.code = p_permission
  );
$$;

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
begin
  if not app.has_permission('admin.roles') then
    raise exception 'FORBIDDEN: admin.roles required' using errcode = 'P0001';
  end if;

  if p_passcode is null or length(trim(p_passcode)) < 4 or length(trim(p_passcode)) > 32 then
    raise exception 'VALIDATION_FAILED: Passcode must be 4 to 32 characters.' using errcode = 'P0001';
  end if;

  v_scope := case
    when p_location_id is null then 'global'
    else 'loc:' || p_location_id::text
  end;

  insert into private.manager_elevation_secrets (
    scope, location_id, passcode_hash, failed_attempts, locked_until, updated_at, updated_by
  )
  values (
    v_scope,
    p_location_id,
    extensions.crypt(trim(p_passcode), extensions.gen_salt('bf')),
    0,
    null,
    now(),
    app.actor_id()
  )
  on conflict (scope) do update set
    passcode_hash = excluded.passcode_hash,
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

  return jsonb_build_object('ok', true, 'scope', v_scope);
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

  update private.manager_elevation_secrets
  set failed_attempts = 0,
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
    jsonb_build_object('location_id', v_location_id, 'expires_at', v_expires_at),
    '1-hour branch manager passcode unlock'
  );

  return jsonb_build_object(
    'active', true,
    'expires_at', v_expires_at,
    'permissions', v_perms
  );
end;
$$;

create or replace function public.get_manager_elevation_session()
returns jsonb
language sql
stable
security definer
set search_path = ''
as $$
  with active_session as (
    select expires_at
    from private.manager_elevation_sessions
    where user_id = auth.uid()
      and expires_at > now()
    limit 1
  ),
  mgr_perms as (
    select coalesce(array_agg(p.code order by p.code), array[]::text[]) as perms
    from public.roles r
    join public.role_permissions rp on rp.role_id = r.id
    join public.permissions p on p.id = rp.permission_id
    where r.code = 'branch_manager'
  )
  select case
    when exists (select 1 from active_session) then jsonb_build_object(
      'active', true,
      'expires_at', (select expires_at from active_session),
      'permissions', (select perms from mgr_perms)
    )
    else jsonb_build_object(
      'active', false,
      'expires_at', null,
      'permissions', '[]'::jsonb
    )
  end;
$$;

create or replace function public.lock_manager_elevation()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user_id uuid := app.actor_id();
begin
  if v_user_id is null then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;

  delete from private.manager_elevation_sessions where user_id = v_user_id;

  insert into public.audit_logs (
    actor_id, action, entity_type, entity_id, reason
  )
  values (
    v_user_id,
    'manager.elevation.locked',
    'profile',
    v_user_id,
    'Manager access locked'
  );

  return jsonb_build_object('active', false);
end;
$$;

revoke all on function public.admin_set_manager_passcode(uuid, text) from public, anon, authenticated;
revoke all on function public.unlock_manager_elevation(text) from public, anon, authenticated;
revoke all on function public.get_manager_elevation_session() from public, anon, authenticated;
revoke all on function public.lock_manager_elevation() from public, anon, authenticated;

grant execute on function public.admin_set_manager_passcode(uuid, text) to authenticated;
grant execute on function public.unlock_manager_elevation(text) to authenticated;
grant execute on function public.get_manager_elevation_session() to authenticated;
grant execute on function public.lock_manager_elevation() to authenticated;
