-- Fix station session lookup: row-type record variables cannot be selected
-- alongside scalar columns in one INTO list, and the session expiry must come
-- from the session row.

create or replace function public.get_pos_station_session(p_token text)
returns jsonb
language plpgsql
stable
security definer
set search_path = ''
as $$
declare
  v_session private.pos_station_sessions%rowtype;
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

  select * into v_session
  from private.pos_station_sessions s
  where s.token_hash = encode(extensions.digest(p_token, 'sha256'), 'hex')
    and s.user_id = app.actor_id()
    and s.expires_at > now();
  if not found then
    return null;
  end if;

  select * into v_station from public.pos_stations where id = v_session.station_id;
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
    'expires_at', v_session.expires_at
  );
end;
$$;

revoke all on function public.get_pos_station_session(text)
  from public, anon, authenticated;
grant execute on function public.get_pos_station_session(text)
  to authenticated;
