-- Counter-friendly POS:
-- 1. Optional 4-digit Quick PIN + auto-assigned Barcode Badge (EMP-XXXXXX) on pos_sales_associates
-- 2. POS Kiosk lock (pos_kiosk) on profiles for shared counter accounts

alter table public.pos_sales_associates
  add column if not exists pin_hash text null,
  add column if not exists badge_code text null;

update public.pos_sales_associates
set badge_code = 'EMP-' || upper(substr(replace(id::text, '-', ''), 1, 6))
where badge_code is null;

create unique index if not exists pos_sales_associates_badge_uidx
  on public.pos_sales_associates (upper(btrim(badge_code)))
  where badge_code is not null;

alter table public.profiles
  add column if not exists pos_kiosk boolean not null default false;

create or replace function public.admin_create_sales_associate(
  p_location_id uuid,
  p_name text,
  p_pin text default null,
  p_badge_code text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := nullif(btrim(coalesce(p_name, '')), '');
  v_pin text := nullif(btrim(coalesce(p_pin, '')), '');
  v_badge text := upper(nullif(btrim(coalesce(p_badge_code, '')), ''));
  v_pin_hash text := null;
  v_conflict uuid;
  v_row public.pos_sales_associates%rowtype;
begin
  if not app.is_active_user() or not app.has_permission('admin.roles') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if p_location_id is null then
    raise exception 'VALIDATION_FAILED: location required' using errcode = 'P0001';
  end if;
  if v_name is null or length(v_name) > 80 then
    raise exception 'VALIDATION_FAILED: name must be 1 to 80 characters' using errcode = 'P0001';
  end if;

  if v_pin is not null then
    if v_pin !~ '^\d{4}$' then
      raise exception 'VALIDATION_FAILED: PIN must be exactly 4 digits' using errcode = 'P0001';
    end if;
    select id into v_conflict
    from public.pos_sales_associates
    where location_id = p_location_id
      and is_active = true
      and pin_hash is not null
      and extensions.crypt(v_pin, pin_hash) = pin_hash
    limit 1;
    if found then
      raise exception 'CONFLICT: another active associate at this branch already uses this PIN' using errcode = 'P0001';
    end if;
    v_pin_hash := extensions.crypt(v_pin, extensions.gen_salt('bf', 8));
  end if;

  if v_badge is null then
    v_badge := 'EMP-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 6));
  elsif length(v_badge) > 32 then
    raise exception 'VALIDATION_FAILED: badge code must be 32 characters or fewer' using errcode = 'P0001';
  end if;

  insert into public.pos_sales_associates (
    location_id, name, pin_hash, badge_code
  )
  values (p_location_id, v_name, v_pin_hash, v_badge)
  returning * into v_row;

  return jsonb_build_object(
    'id', v_row.id,
    'name', v_row.name,
    'badge_code', v_row.badge_code
  );
exception
  when unique_violation then
    raise exception 'CONFLICT: associate name or badge code already exists' using errcode = 'P0001';
end;
$$;

create or replace function public.admin_update_sales_associate(
  p_associate_id uuid,
  p_location_id uuid,
  p_name text,
  p_is_active boolean,
  p_pin text default null,
  p_clear_pin boolean default false,
  p_badge_code text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := nullif(btrim(coalesce(p_name, '')), '');
  v_pin text := nullif(btrim(coalesce(p_pin, '')), '');
  v_badge text := upper(nullif(btrim(coalesce(p_badge_code, '')), ''));
  v_existing public.pos_sales_associates%rowtype;
  v_pin_hash text;
  v_conflict uuid;
  v_row public.pos_sales_associates%rowtype;
begin
  if not app.is_active_user() or not app.has_permission('admin.roles') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if p_associate_id is null or p_location_id is null then
    raise exception 'VALIDATION_FAILED: associate and location required' using errcode = 'P0001';
  end if;
  if v_name is null or length(v_name) > 80 then
    raise exception 'VALIDATION_FAILED: name must be 1 to 80 characters' using errcode = 'P0001';
  end if;

  select * into v_existing
  from public.pos_sales_associates
  where id = p_associate_id;
  if not found then
    raise exception 'NOT_FOUND: associate' using errcode = 'P0001';
  end if;

  if coalesce(p_clear_pin, false) then
    v_pin_hash := null;
  elsif v_pin is not null then
    if v_pin !~ '^\d{4}$' then
      raise exception 'VALIDATION_FAILED: PIN must be exactly 4 digits' using errcode = 'P0001';
    end if;
    select id into v_conflict
    from public.pos_sales_associates
    where location_id = p_location_id
      and id <> p_associate_id
      and is_active = true
      and pin_hash is not null
      and extensions.crypt(v_pin, pin_hash) = pin_hash
    limit 1;
    if found then
      raise exception 'CONFLICT: another active associate at this branch already uses this PIN' using errcode = 'P0001';
    end if;
    v_pin_hash := extensions.crypt(v_pin, extensions.gen_salt('bf', 8));
  else
    v_pin_hash := v_existing.pin_hash;
  end if;

  if v_badge is null then
    v_badge := coalesce(
      v_existing.badge_code,
      'EMP-' || upper(substr(replace(p_associate_id::text, '-', ''), 1, 6))
    );
  elsif length(v_badge) > 32 then
    raise exception 'VALIDATION_FAILED: badge code must be 32 characters or fewer' using errcode = 'P0001';
  end if;

  update public.pos_sales_associates
  set location_id = p_location_id,
      name = v_name,
      is_active = coalesce(p_is_active, true),
      pin_hash = v_pin_hash,
      badge_code = v_badge
  where id = p_associate_id
  returning * into v_row;

  return jsonb_build_object(
    'id', v_row.id,
    'name', v_row.name,
    'badge_code', v_row.badge_code
  );
exception
  when unique_violation then
    raise exception 'CONFLICT: associate name or badge code already exists' using errcode = 'P0001';
end;
$$;

create or replace function public.verify_sales_associate_pin(
  p_location_id uuid,
  p_pin text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
stable
as $$
declare
  v_pin text := btrim(coalesce(p_pin, ''));
  v_row public.pos_sales_associates%rowtype;
begin
  if not app.is_active_user() then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if not (app.has_permission('pos.read') or app.has_permission('pos.sell')) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if p_location_id is null or not app.has_location_access(p_location_id) then
    raise exception 'LOCATION_FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_pin !~ '^\d{4}$' then
    raise exception 'VALIDATION_FAILED: enter a 4-digit PIN' using errcode = 'P0001';
  end if;

  select * into v_row
  from public.pos_sales_associates
  where location_id = p_location_id
    and is_active = true
    and pin_hash is not null
    and extensions.crypt(v_pin, pin_hash) = pin_hash
  limit 1;

  if not found then
    raise exception 'VALIDATION_FAILED: invalid staff PIN' using errcode = 'P0001';
  end if;

  return jsonb_build_object(
    'id', v_row.id,
    'name', v_row.name,
    'badge_code', v_row.badge_code
  );
end;
$$;

create or replace function public.admin_set_staff_pos_kiosk(
  p_user_id uuid,
  p_pos_kiosk boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not app.is_active_user() or not app.has_permission('admin.roles') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  update public.profiles
  set pos_kiosk = coalesce(p_pos_kiosk, false)
  where id = p_user_id;
end;
$$;

revoke all on function public.admin_create_sales_associate(uuid, text, text, text)
  from public, anon, authenticated;
grant execute on function public.admin_create_sales_associate(uuid, text, text, text)
  to authenticated;

revoke all on function public.admin_update_sales_associate(uuid, uuid, text, boolean, text, boolean, text)
  from public, anon, authenticated;
grant execute on function public.admin_update_sales_associate(uuid, uuid, text, boolean, text, boolean, text)
  to authenticated;

revoke all on function public.verify_sales_associate_pin(uuid, text)
  from public, anon, authenticated;
grant execute on function public.verify_sales_associate_pin(uuid, text)
  to authenticated;

revoke all on function public.admin_set_staff_pos_kiosk(uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.admin_set_staff_pos_kiosk(uuid, boolean)
  to authenticated;
