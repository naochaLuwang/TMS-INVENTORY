-- Allow admins to move a POS station to another active branch or warehouse.
-- Moving a station signs out every existing station session.

drop function public.admin_update_pos_station(uuid, text, boolean, text);

create or replace function public.admin_update_pos_station(
  p_station_id uuid,
  p_location_id uuid,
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
  v_location public.locations%rowtype;
  v_name text := btrim(coalesce(p_name, ''));
  v_passcode text := nullif(btrim(coalesce(p_passcode, '')), '');
  v_moved boolean;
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
  if p_location_id is null then
    raise exception 'VALIDATION_FAILED: location required' using errcode = 'P0001';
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
  if p_is_active is null then
    raise exception 'VALIDATION_FAILED: active state required' using errcode = 'P0001';
  end if;
  if v_passcode is not null and v_passcode !~ '^[0-9]{4}$' then
    raise exception 'VALIDATION_FAILED: passcode must be 4 digits'
      using errcode = 'P0001';
  end if;

  v_moved := v_station.location_id <> p_location_id;

  begin
    update public.pos_stations
    set location_id = p_location_id, name = v_name, is_active = p_is_active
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
  elsif not p_is_active or v_moved then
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
      'passcode_changed', v_passcode is not null,
      'moved', v_moved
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

revoke all on function public.admin_update_pos_station(
  uuid, uuid, text, boolean, text
) from public, anon, authenticated;
grant execute on function public.admin_update_pos_station(
  uuid, uuid, text, boolean, text
) to authenticated;
