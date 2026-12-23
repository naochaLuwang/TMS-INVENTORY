-- Beauty Advisor monthly targets & tiered commission rates on net sales

alter table public.pos_sales_associates
  add column if not exists monthly_target numeric(12, 2) not null default 0
    check (monthly_target >= 0),
  add column if not exists commission_rate_pct numeric(5, 2) not null default 0
    check (commission_rate_pct >= 0 and commission_rate_pct <= 100),
  add column if not exists bonus_rate_pct numeric(5, 2) not null default 0
    check (bonus_rate_pct >= 0 and bonus_rate_pct <= 100);

drop function if exists public.admin_create_sales_associate(uuid, text, text, text);

create or replace function public.admin_create_sales_associate(
  p_location_id uuid,
  p_name text,
  p_pin text default null,
  p_badge_code text default null,
  p_monthly_target numeric default 0,
  p_commission_rate_pct numeric default 0,
  p_bonus_rate_pct numeric default 0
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
  v_target numeric(12, 2) := round(coalesce(p_monthly_target, 0), 2);
  v_rate numeric(5, 2) := round(coalesce(p_commission_rate_pct, 0), 2);
  v_bonus numeric(5, 2) := round(coalesce(p_bonus_rate_pct, 0), 2);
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
  if v_target < 0 then
    raise exception 'VALIDATION_FAILED: monthly target cannot be negative' using errcode = 'P0001';
  end if;
  if v_rate < 0 or v_rate > 100 or v_bonus < 0 or v_bonus > 100 then
    raise exception 'VALIDATION_FAILED: commission percentages must be between 0 and 100' using errcode = 'P0001';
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
    location_id, name, pin_hash, badge_code,
    monthly_target, commission_rate_pct, bonus_rate_pct
  )
  values (
    p_location_id, v_name, v_pin_hash, v_badge,
    v_target, v_rate, v_bonus
  )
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

revoke all on function public.admin_create_sales_associate(uuid, text, text, text, numeric, numeric, numeric) from public;
grant execute on function public.admin_create_sales_associate(uuid, text, text, text, numeric, numeric, numeric) to authenticated;

drop function if exists public.admin_update_sales_associate(uuid, uuid, text, boolean, text, boolean, text);

create or replace function public.admin_update_sales_associate(
  p_associate_id uuid,
  p_location_id uuid,
  p_name text,
  p_is_active boolean,
  p_pin text default null,
  p_clear_pin boolean default false,
  p_badge_code text default null,
  p_monthly_target numeric default 0,
  p_commission_rate_pct numeric default 0,
  p_bonus_rate_pct numeric default 0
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
  v_target numeric(12, 2) := round(coalesce(p_monthly_target, 0), 2);
  v_rate numeric(5, 2) := round(coalesce(p_commission_rate_pct, 0), 2);
  v_bonus numeric(5, 2) := round(coalesce(p_bonus_rate_pct, 0), 2);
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
  if v_target < 0 then
    raise exception 'VALIDATION_FAILED: monthly target cannot be negative' using errcode = 'P0001';
  end if;
  if v_rate < 0 or v_rate > 100 or v_bonus < 0 or v_bonus > 100 then
    raise exception 'VALIDATION_FAILED: commission percentages must be between 0 and 100' using errcode = 'P0001';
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
      badge_code = v_badge,
      monthly_target = v_target,
      commission_rate_pct = v_rate,
      bonus_rate_pct = v_bonus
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

revoke all on function public.admin_update_sales_associate(uuid, uuid, text, boolean, text, boolean, text, numeric, numeric, numeric) from public;
grant execute on function public.admin_update_sales_associate(uuid, uuid, text, boolean, text, boolean, text, numeric, numeric, numeric) to authenticated;
