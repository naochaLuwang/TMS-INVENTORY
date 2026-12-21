-- POS stations: multiple passcode-gated terminals per location.
--
-- A station belongs to one location. Staff still sign in with their own
-- account and permissions; unlocking a station creates a short-lived session
-- bound to that user and station. Stations at one location share the location's
-- open shift/drawer, while each sale records the station that rang it.
--
-- Existing POS RPCs stay as internal stock/document cores: their EXECUTE is
-- revoked from authenticated users, and every public POS mutation goes through
-- a station-session wrapper below. Passcodes are stored only as bcrypt hashes
-- in the private schema; failed attempts lock a station for five minutes.

create table public.pos_stations (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.locations (id) on delete restrict,
  name text not null
    check (name = btrim(name) and length(name) between 1 and 80),
  is_active boolean not null default true,
  created_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index pos_stations_location_name_key
  on public.pos_stations (location_id, lower(name));
create index pos_stations_location_active_idx
  on public.pos_stations (location_id)
  where is_active;

create trigger pos_stations_set_updated_at
before update on public.pos_stations
for each row execute function app.set_updated_at();

alter table public.sales
  add column station_id uuid references public.pos_stations (id) on delete restrict;

create index sales_station_created_idx
  on public.sales (station_id, created_at desc)
  where station_id is not null;

create table private.pos_station_secrets (
  station_id uuid primary key references public.pos_stations (id) on delete cascade,
  passcode_hash text not null,
  failed_attempts integer not null default 0 check (failed_attempts >= 0),
  locked_until timestamptz,
  updated_by uuid not null references public.profiles (id) on delete restrict,
  updated_at timestamptz not null default now()
);

create table private.pos_station_sessions (
  token_hash text primary key check (token_hash ~ '^[0-9a-f]{64}$'),
  station_id uuid not null references public.pos_stations (id) on delete cascade,
  user_id uuid not null references public.profiles (id) on delete cascade,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null,
  check (expires_at > created_at)
);

create index pos_station_sessions_station_user_idx
  on private.pos_station_sessions (station_id, user_id);
create index pos_station_sessions_expiry_idx
  on private.pos_station_sessions (expires_at);

alter table public.pos_stations enable row level security;
alter table private.pos_station_secrets enable row level security;
alter table private.pos_station_sessions enable row level security;

revoke all on public.pos_stations
  from public, anon, authenticated;
revoke all on private.pos_station_secrets, private.pos_station_sessions
  from public, anon, authenticated;
grant select on public.pos_stations to authenticated;

create policy pos_stations_select on public.pos_stations
for select to authenticated
using (
  app.is_active_user()
  and (
    app.has_permission('admin.roles')
    or app.has_permission('pos.read')
    or app.has_permission('pos.sell')
    or app.has_permission('pos.shift')
  )
  and app.has_location_access(location_id)
);

-- ---------------------------------------------------------------------------
-- Internal station-session helper.
-- ---------------------------------------------------------------------------

create or replace function app.pos_station_session(p_token text)
returns public.pos_stations
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_station public.pos_stations%rowtype;
  v_hash text;
begin
  if not app.is_active_user() then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_token is null or length(p_token) < 32 then
    raise exception 'STATION_LOCKED: Unlock this station with its passcode.'
      using errcode = 'P0001';
  end if;

  v_hash := encode(extensions.digest(p_token, 'sha256'), 'hex');
  select st.* into v_station
  from private.pos_station_sessions s
  join public.pos_stations st on st.id = s.station_id
  where s.token_hash = v_hash
    and s.user_id = app.actor_id()
    and s.expires_at > now();
  if not found then
    raise exception 'STATION_LOCKED: Unlock this station with its passcode.'
      using errcode = 'P0001';
  end if;
  if not v_station.is_active then
    raise exception 'STATION_LOCKED: This station is inactive. Ask an admin to activate it.'
      using errcode = 'P0001';
  end if;
  if not app.has_location_access(v_station.location_id) then
    raise exception 'LOCATION_FORBIDDEN' using errcode = 'P0001';
  end if;
  if not exists (
    select 1 from public.locations
    where id = v_station.location_id and is_active
  ) then
    raise exception 'STATION_LOCKED: This station''s location is inactive.'
      using errcode = 'P0001';
  end if;

  return v_station;
end;
$$;

revoke execute on function app.pos_station_session(text)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Station session lifecycle RPCs.
-- ---------------------------------------------------------------------------

create or replace function public.unlock_pos_station(
  p_station_id uuid,
  p_passcode text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_station public.pos_stations%rowtype;
  v_location public.locations%rowtype;
  v_secret private.pos_station_secrets%rowtype;
  v_matches boolean := false;
  v_token text;
  v_expires_at timestamptz;
begin
  if p_station_id is null then
    raise exception 'VALIDATION_FAILED: station required' using errcode = 'P0001';
  end if;
  if not app.is_active_user() then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if not (
    app.has_permission('pos.read')
    or app.has_permission('pos.sell')
    or app.has_permission('pos.shift')
  ) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select * into v_station from public.pos_stations where id = p_station_id;
  if not found then
    raise exception 'NOT_FOUND: station' using errcode = 'P0001';
  end if;
  if not app.has_location_access(v_station.location_id) then
    raise exception 'LOCATION_FORBIDDEN' using errcode = 'P0001';
  end if;
  if not v_station.is_active then
    raise exception 'STATION_LOCKED: This station is inactive. Ask an admin to activate it.'
      using errcode = 'P0001';
  end if;
  select * into v_location from public.locations where id = v_station.location_id;
  if not found or not v_location.is_active then
    raise exception 'STATION_LOCKED: This station''s location is inactive.'
      using errcode = 'P0001';
  end if;

  select * into v_secret
  from private.pos_station_secrets
  where station_id = p_station_id
  for update;
  if not found then
    raise exception 'STATION_LOCKED: Set a passcode for this station first.'
      using errcode = 'P0001';
  end if;

  if v_secret.locked_until is not null and v_secret.locked_until > now() then
    raise exception 'STATION_LOCKED: Too many wrong passcodes. Try again in a few minutes.'
      using errcode = 'P0001';
  end if;

  if p_passcode is not null and p_passcode ~ '^[0-9]{4,8}$' then
    v_matches :=
      extensions.crypt(p_passcode, v_secret.passcode_hash) = v_secret.passcode_hash;
  end if;

  if not v_matches then
    if v_secret.failed_attempts + 1 >= 5 then
      update private.pos_station_secrets
      set failed_attempts = 0,
          locked_until = now() + interval '5 minutes',
          updated_by = app.actor_id(),
          updated_at = now()
      where station_id = p_station_id;
      insert into public.audit_logs (actor_id, action, entity_type, entity_id, after)
      values (
        app.actor_id(), 'pos.station.locked_out', 'pos_station', p_station_id,
        jsonb_build_object('station_id', p_station_id, 'location_id', v_station.location_id)
      );
    else
      update private.pos_station_secrets
      set failed_attempts = failed_attempts + 1,
          locked_until = null,
          updated_by = app.actor_id(),
          updated_at = now()
      where station_id = p_station_id;
    end if;
    return jsonb_build_object('ok', false, 'error', 'INVALID_PASSCODE');
  end if;

  update private.pos_station_secrets
  set failed_attempts = 0,
      locked_until = null,
      updated_by = app.actor_id(),
      updated_at = now()
  where station_id = p_station_id;

  delete from private.pos_station_sessions where expires_at <= now();
  delete from private.pos_station_sessions
  where station_id = p_station_id and user_id = app.actor_id();

  v_token := encode(extensions.gen_random_bytes(32), 'hex');
  v_expires_at := now() + interval '12 hours';
  insert into private.pos_station_sessions (
    token_hash, station_id, user_id, expires_at
  )
  values (
    encode(extensions.digest(v_token, 'sha256'), 'hex'),
    p_station_id, app.actor_id(), v_expires_at
  );

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after)
  values (
    app.actor_id(), 'pos.station.unlocked', 'pos_station', p_station_id,
    jsonb_build_object(
      'station_id', p_station_id,
      'station_name', v_station.name,
      'location_id', v_station.location_id,
      'expires_at', v_expires_at
    )
  );

  return jsonb_build_object(
    'ok', true,
    'token', v_token,
    'station_id', v_station.id,
    'station_name', v_station.name,
    'location_id', v_location.id,
    'location_code', v_location.code,
    'location_name', v_location.name,
    'expires_at', v_expires_at
  );
end;
$$;

create or replace function public.get_pos_station_session(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_station public.pos_stations%rowtype;
  v_location public.locations%rowtype;
begin
  if not app.is_active_user() then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_token is null or length(p_token) < 32 then
    return null;
  end if;
  if not (
    app.has_permission('pos.read')
    or app.has_permission('pos.sell')
    or app.has_permission('pos.shift')
  ) then
    return null;
  end if;

  select st.* into v_station
  from private.pos_station_sessions s
  join public.pos_stations st on st.id = s.station_id
  where s.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
    and s.user_id = app.actor_id()
    and s.expires_at > now();
  if not found or not v_station.is_active then
    return null;
  end if;
  if not app.has_location_access(v_station.location_id) then
    return null;
  end if;
  select * into v_location from public.locations where id = v_station.location_id;
  if not found or not v_location.is_active then
    return null;
  end if;

  return jsonb_build_object(
    'station_id', v_station.id,
    'station_name', v_station.name,
    'location_id', v_location.id,
    'location_code', v_location.code,
    'location_name', v_location.name,
    'expires_at', v_expires_at
  );
end;
$$;

create or replace function public.lock_pos_station(p_token text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not app.is_active_user() then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if p_token is not null and length(p_token) >= 32 then
    delete from private.pos_station_sessions
    where token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
      and user_id = app.actor_id();
  end if;
  return jsonb_build_object('ok', true);
end;
$$;

-- ---------------------------------------------------------------------------
-- Admin station management RPCs.
-- ---------------------------------------------------------------------------

create or replace function public.admin_create_pos_station(
  p_location_id uuid,
  p_name text,
  p_passcode text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_location public.locations%rowtype;
  v_name text := btrim(coalesce(p_name, ''));
  v_passcode text := btrim(coalesce(p_passcode, ''));
  v_station public.pos_stations%rowtype;
begin
  if not app.is_active_user() then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if not app.has_permission('admin.roles') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if not app.has_location_access(p_location_id) then
    raise exception 'LOCATION_FORBIDDEN' using errcode = 'P0001';
  end if;
  select * into v_location from public.locations where id = p_location_id;
  if not found or v_location.is_system
     or v_location.type not in ('branch', 'warehouse') then
    raise exception 'NOT_FOUND: location' using errcode = 'P0001';
  end if;
  if not v_location.is_active then
    raise exception 'VALIDATION_FAILED: location is inactive' using errcode = 'P0001';
  end if;
  if length(v_name) < 1 or length(v_name) > 80 then
    raise exception 'VALIDATION_FAILED: station name must be 1 to 80 characters'
      using errcode = 'P0001';
  end if;
  if v_passcode !~ '^[0-9]{4,8}$' then
    raise exception 'VALIDATION_FAILED: passcode must be 4 to 8 digits'
      using errcode = 'P0001';
  end if;

  begin
    insert into public.pos_stations (location_id, name, created_by)
    values (p_location_id, v_name, app.actor_id())
    returning * into v_station;
  exception when unique_violation then
    raise exception 'CONFLICT: a station with this name already exists at this location'
      using errcode = 'P0001';
  end;

  insert into private.pos_station_secrets (
    station_id, passcode_hash, updated_by
  )
  values (
    v_station.id,
    extensions.crypt(v_passcode, extensions.gen_salt('bf', 8)),
    app.actor_id()
  );

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after)
  values (
    app.actor_id(), 'pos.station.created', 'pos_station', v_station.id,
    jsonb_build_object(
      'station_id', v_station.id,
      'location_id', v_station.location_id,
      'name', v_station.name
    )
  );

  return jsonb_build_object(
    'station_id', v_station.id,
    'location_id', v_station.location_id,
    'name', v_station.name,
    'is_active', v_station.is_active
  );
end;
$$;

create or replace function public.admin_update_pos_station(
  p_station_id uuid,
  p_name text,
  p_is_active boolean,
  p_passcode text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_station public.pos_stations%rowtype;
  v_name text := btrim(coalesce(p_name, ''));
  v_passcode text := nullif(btrim(coalesce(p_passcode, '')), '');
begin
  if not app.is_active_user() then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if not app.has_permission('admin.roles') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select * into v_station from public.pos_stations where id = p_station_id;
  if not found then
    raise exception 'NOT_FOUND: station' using errcode = 'P0001';
  end if;
  if not app.has_location_access(v_station.location_id) then
    raise exception 'LOCATION_FORBIDDEN' using errcode = 'P0001';
  end if;
  if length(v_name) < 1 or length(v_name) > 80 then
    raise exception 'VALIDATION_FAILED: station name must be 1 to 80 characters'
      using errcode = 'P0001';
  end if;
  if p_is_active is null then
    raise exception 'VALIDATION_FAILED: active state required' using errcode = 'P0001';
  end if;
  if v_passcode is not null and v_passcode !~ '^[0-9]{4,8}$' then
    raise exception 'VALIDATION_FAILED: passcode must be 4 to 8 digits'
      using errcode = 'P0001';
  end if;

  begin
    update public.pos_stations
    set name = v_name, is_active = p_is_active
    where id = p_station_id
    returning * into v_station;
  exception when unique_violation then
    raise exception 'CONFLICT: a station with this name already exists at this location'
      using errcode = 'P0001';
  end;

  if v_passcode is not null then
    insert into private.pos_station_secrets (
      station_id, passcode_hash, failed_attempts, locked_until, updated_by
    )
    values (
      p_station_id,
      extensions.crypt(v_passcode, extensions.gen_salt('bf', 8)),
      0, null, app.actor_id()
    )
    on conflict (station_id) do update
    set passcode_hash = excluded.passcode_hash,
        failed_attempts = 0,
        locked_until = null,
        updated_by = excluded.updated_by,
        updated_at = now();
    delete from private.pos_station_sessions where station_id = p_station_id;
  elsif not p_is_active then
    delete from private.pos_station_sessions where station_id = p_station_id;
  end if;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after)
  values (
    app.actor_id(),
    case when v_passcode is not null
      then 'pos.station.passcode_reset'
      else 'pos.station.updated'
    end,
    'pos_station', p_station_id,
    jsonb_build_object(
      'station_id', v_station.id,
      'location_id', v_station.location_id,
      'name', v_station.name,
      'is_active', v_station.is_active,
      'passcode_changed', v_passcode is not null
    )
  );

  return jsonb_build_object(
    'station_id', v_station.id,
    'location_id', v_station.location_id,
    'name', v_station.name,
    'is_active', v_station.is_active
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Station-gated POS mutation wrappers. The old POS RPCs are internal cores;
-- only these wrappers are executable by authenticated users.
-- ---------------------------------------------------------------------------

create or replace function public.pos_open_shift(
  p_station_session_token text,
  p_opening_float numeric,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_station public.pos_stations%rowtype;
  v_state text;
  v_existing jsonb;
  v_float numeric(14, 2) := round(coalesce(p_opening_float, 0), 2);
  v_inner_key text;
  v_result jsonb;
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;
  if p_opening_float is not null
     and (p_opening_float < 0 or p_opening_float > 100000000
          or round(p_opening_float, 2) <> p_opening_float) then
    raise exception 'VALIDATION_FAILED: invalid opening float' using errcode = 'P0001';
  end if;

  v_station := app.pos_station_session(p_station_session_token);
  perform app.assert_pos_permission('pos.shift', v_station.location_id);

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'pos_open_shift', p_idempotency_key,
    jsonb_build_object(
      'station_id', v_station.id,
      'location_id', v_station.location_id,
      'opening_float', v_float
    )
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  v_inner_key := p_idempotency_key || ':' || v_station.id::text;
  v_result := public.open_pos_shift(
    v_station.location_id, p_opening_float, v_inner_key
  ) || jsonb_build_object(
    'station_id', v_station.id,
    'location_id', v_station.location_id
  );
  perform app.complete_idempotent('pos_open_shift', p_idempotency_key, v_result);
  return v_result;
end;
$$;

create or replace function public.pos_record_cash_movement(
  p_station_session_token text,
  p_shift_id uuid,
  p_kind text,
  p_amount numeric,
  p_reason text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_station public.pos_stations%rowtype;
  v_shift public.pos_shifts%rowtype;
begin
  v_station := app.pos_station_session(p_station_session_token);
  select * into v_shift from public.pos_shifts where id = p_shift_id;
  if not found then
    raise exception 'NOT_FOUND: shift' using errcode = 'P0001';
  end if;
  if v_shift.location_id <> v_station.location_id then
    raise exception 'LOCATION_FORBIDDEN' using errcode = 'P0001';
  end if;
  perform app.assert_pos_permission('pos.shift', v_station.location_id);
  return public.record_pos_cash_movement(
    p_shift_id, p_kind, p_amount, p_reason, p_idempotency_key
  );
end;
$$;

create or replace function public.pos_close_shift(
  p_station_session_token text,
  p_shift_id uuid,
  p_counted_cash numeric,
  p_notes text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_station public.pos_stations%rowtype;
  v_shift public.pos_shifts%rowtype;
begin
  v_station := app.pos_station_session(p_station_session_token);
  select * into v_shift from public.pos_shifts where id = p_shift_id;
  if not found then
    raise exception 'NOT_FOUND: shift' using errcode = 'P0001';
  end if;
  if v_shift.location_id <> v_station.location_id then
    raise exception 'LOCATION_FORBIDDEN' using errcode = 'P0001';
  end if;
  perform app.assert_pos_permission('pos.shift', v_station.location_id);
  return public.close_pos_shift(
    p_shift_id, p_counted_cash, p_notes, p_idempotency_key
  );
end;
$$;

create or replace function public.pos_complete_sale_with_customer(
  p_station_session_token text,
  p_lines jsonb,
  p_tenders jsonb,
  p_customer_id uuid,
  p_customer_name text,
  p_customer_phone text,
  p_customer_gstin text,
  p_notes text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_station public.pos_stations%rowtype;
  v_state text;
  v_existing jsonb;
  v_input_name text := nullif(btrim(coalesce(p_customer_name, '')), '');
  v_input_phone text := nullif(btrim(coalesce(p_customer_phone, '')), '');
  v_input_gstin text := nullif(btrim(coalesce(p_customer_gstin, '')), '');
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_inner_key text;
  v_sale jsonb;
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;

  v_station := app.pos_station_session(p_station_session_token);
  perform app.assert_stock_permission('pos.sell', v_station.location_id);

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'pos_complete_sale_with_customer', p_idempotency_key,
    jsonb_build_object(
      'station_id', v_station.id,
      'location_id', v_station.location_id,
      'lines', p_lines,
      'tenders', coalesce(p_tenders, '[]'::jsonb),
      'customer_id', p_customer_id,
      'customer_name', v_input_name,
      'customer_phone', v_input_phone,
      'customer_gstin', v_input_gstin,
      'notes', v_notes
    )
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  v_inner_key := p_idempotency_key || ':' || v_station.id::text;
  v_sale := public.complete_sale_with_customer(
    v_station.location_id, p_lines, p_tenders, p_customer_id,
    v_input_name, v_input_phone, v_input_gstin, v_notes, v_inner_key
  );

  if v_sale ? 'sale_id' then
    update public.sales
    set station_id = v_station.id
    where id = (v_sale ->> 'sale_id')::uuid;
  end if;

  v_sale := v_sale || jsonb_build_object('station_id', v_station.id);
  perform app.complete_idempotent(
    'pos_complete_sale_with_customer', p_idempotency_key, v_sale
  );
  return v_sale;
end;
$$;

create or replace function public.pos_void_sale(
  p_station_session_token text,
  p_sale_id uuid,
  p_reason text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_station public.pos_stations%rowtype;
  v_location_id uuid;
begin
  v_station := app.pos_station_session(p_station_session_token);
  select location_id into v_location_id from public.sales where id = p_sale_id;
  if not found then
    raise exception 'NOT_FOUND: sale' using errcode = 'P0001';
  end if;
  if v_location_id <> v_station.location_id then
    raise exception 'LOCATION_FORBIDDEN' using errcode = 'P0001';
  end if;
  perform app.assert_stock_permission('pos.void', v_station.location_id);
  return public.void_sale(p_sale_id, p_reason, p_idempotency_key);
end;
$$;

create or replace function public.pos_create_sale_return(
  p_station_session_token text,
  p_sale_id uuid,
  p_lines jsonb,
  p_tenders jsonb,
  p_reason text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_station public.pos_stations%rowtype;
  v_location_id uuid;
begin
  v_station := app.pos_station_session(p_station_session_token);
  select location_id into v_location_id from public.sales where id = p_sale_id;
  if not found then
    raise exception 'NOT_FOUND: sale' using errcode = 'P0001';
  end if;
  if v_location_id <> v_station.location_id then
    raise exception 'LOCATION_FORBIDDEN' using errcode = 'P0001';
  end if;
  perform app.assert_stock_permission('pos.refund', v_station.location_id);
  return public.create_sale_return(
    p_sale_id, p_lines, p_tenders, p_reason, p_idempotency_key
  );
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants: old POS RPCs become internal cores; only wrappers are exposed.
-- ---------------------------------------------------------------------------

revoke all on function public.open_pos_shift(uuid, numeric, text)
  from public, anon, authenticated;
revoke all on function public.record_pos_cash_movement(uuid, text, numeric, text, text)
  from public, anon, authenticated;
revoke all on function public.close_pos_shift(uuid, numeric, text, text)
  from public, anon, authenticated;
revoke all on function public.complete_sale(
  uuid, jsonb, jsonb, text, text, text, text, text
) from public, anon, authenticated;
revoke all on function public.complete_sale_with_customer(
  uuid, jsonb, jsonb, uuid, text, text, text, text, text
) from public, anon, authenticated;
revoke all on function public.void_sale(uuid, text, text)
  from public, anon, authenticated;
revoke all on function public.create_sale_return(uuid, jsonb, jsonb, text, text)
  from public, anon, authenticated;

revoke all on function public.admin_create_pos_station(uuid, text, text)
  from public, anon, authenticated;
revoke all on function public.admin_update_pos_station(uuid, text, boolean, text)
  from public, anon, authenticated;
revoke all on function public.unlock_pos_station(uuid, text)
  from public, anon, authenticated;
revoke all on function public.get_pos_station_session(text)
  from public, anon, authenticated;
revoke all on function public.lock_pos_station(text)
  from public, anon, authenticated;
revoke all on function public.pos_open_shift(text, numeric, text)
  from public, anon, authenticated;
revoke all on function public.pos_record_cash_movement(
  text, uuid, text, numeric, text, text
) from public, anon, authenticated;
revoke all on function public.pos_close_shift(text, uuid, numeric, text, text)
  from public, anon, authenticated;
revoke all on function public.pos_complete_sale_with_customer(
  text, jsonb, jsonb, uuid, text, text, text, text, text
) from public, anon, authenticated;
revoke all on function public.pos_void_sale(text, uuid, text, text)
  from public, anon, authenticated;
revoke all on function public.pos_create_sale_return(
  text, uuid, jsonb, jsonb, text, text
) from public, anon, authenticated;

grant execute on function public.admin_create_pos_station(uuid, text, text)
  to authenticated;
grant execute on function public.admin_update_pos_station(uuid, text, boolean, text)
  to authenticated;
grant execute on function public.unlock_pos_station(uuid, text)
  to authenticated;
grant execute on function public.get_pos_station_session(text)
  to authenticated;
grant execute on function public.lock_pos_station(text)
  to authenticated;
grant execute on function public.pos_open_shift(text, numeric, text)
  to authenticated;
grant execute on function public.pos_record_cash_movement(
  text, uuid, text, numeric, text, text
) to authenticated;
grant execute on function public.pos_close_shift(text, uuid, numeric, text, text)
  to authenticated;
grant execute on function public.pos_complete_sale_with_customer(
  text, jsonb, jsonb, uuid, text, text, text, text, text
) to authenticated;
grant execute on function public.pos_void_sale(text, uuid, text, text)
  to authenticated;
grant execute on function public.pos_create_sale_return(
  text, uuid, jsonb, jsonb, text, text
) to authenticated;
