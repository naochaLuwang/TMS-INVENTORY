-- Customer edit, duplicate-phone merge, and normalized phone matching for online sync.

begin;

drop index if exists public.customers_location_phone_idx;
create index if not exists customers_location_phone_idx
  on public.customers (location_id, phone)
  where phone is not null;

create or replace function app.normalize_phone10(p_phone text)
returns text
language sql
immutable
as $$
  select case
    when length(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g')) >= 7
      then right(regexp_replace(coalesce(p_phone, ''), '\D', '', 'g'), 10)
    else null
  end;
$$;

create or replace function public.update_pos_customer(
  p_customer_id uuid,
  p_name text,
  p_phone text default null,
  p_email text default null,
  p_gstin text default null
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_cust public.customers%rowtype;
  v_name text := left(nullif(btrim(coalesce(p_name, '')), ''), 100);
  v_phone text := left(nullif(btrim(coalesce(p_phone, '')), ''), 20);
  v_email text := left(nullif(btrim(coalesce(p_email, '')), ''), 160);
  v_gstin text := upper(left(nullif(btrim(coalesce(p_gstin, '')), ''), 20));
begin
  if not app.is_active_user()
     or not (app.has_permission('pos.sell') or app.has_permission('pos.read')) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_name is null then
    raise exception 'VALIDATION_FAILED: customer name is required' using errcode = 'P0001';
  end if;

  select * into v_cust
  from public.customers
  where id = p_customer_id
  for update;

  if not found then
    raise exception 'NOT_FOUND: customer' using errcode = 'P0001';
  end if;

  if v_phone is not null and exists (
    select 1
    from public.customers
    where location_id = v_cust.location_id
      and phone = v_phone
      and id <> p_customer_id
  ) then
    raise exception 'CONFLICT: Another customer at this branch already has this phone number. Merge them instead.'
      using errcode = 'P0001';
  end if;

  update public.customers
  set name = v_name,
      phone = v_phone,
      email = v_email,
      gstin = v_gstin
  where id = p_customer_id;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after)
  values (
    app.actor_id(),
    'pos.customer.updated',
    'customer',
    p_customer_id,
    jsonb_build_object('name', v_name, 'phone', v_phone, 'email', v_email, 'gstin', v_gstin)
  );

  return p_customer_id;
end;
$$;

create or replace function public.merge_pos_customers(
  p_primary_id uuid,
  p_duplicate_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_primary public.customers%rowtype;
  v_dup public.customers%rowtype;
  v_moved_sales integer := 0;
begin
  if not app.is_active_user()
     or not (app.has_permission('pos.sell') or app.has_permission('pos.read')) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if p_primary_id is null or p_duplicate_id is null or p_primary_id = p_duplicate_id then
    raise exception 'VALIDATION_FAILED: choose two distinct customers to merge' using errcode = 'P0001';
  end if;

  -- Lock in deterministic order
  if p_primary_id < p_duplicate_id then
    select * into v_primary from public.customers where id = p_primary_id for update;
    select * into v_dup from public.customers where id = p_duplicate_id for update;
  else
    select * into v_dup from public.customers where id = p_duplicate_id for update;
    select * into v_primary from public.customers where id = p_primary_id for update;
  end if;

  if v_primary.id is null or v_dup.id is null then
    raise exception 'NOT_FOUND: customer' using errcode = 'P0001';
  end if;

  if v_primary.external_customer_id is not null
     and v_dup.external_customer_id is not null
     and v_primary.external_customer_id <> v_dup.external_customer_id then
    raise exception 'CONFLICT: Both customers are linked to different online store accounts.'
      using errcode = 'P0001';
  end if;

  update public.sales
  set customer_id = p_primary_id
  where customer_id = p_duplicate_id;
  get diagnostics v_moved_sales = row_count;

  -- Clear external_customer_id / phone on duplicate before deleting/updating primary
  update public.customers
  set external_customer_id = null
  where id = p_duplicate_id;

  update public.customers
  set name = coalesce(nullif(btrim(v_primary.name), ''), v_dup.name),
      phone = coalesce(v_primary.phone, v_dup.phone),
      email = coalesce(v_primary.email, v_dup.email),
      gstin = coalesce(v_primary.gstin, v_dup.gstin),
      source = case
        when v_primary.source = 'online' or v_dup.source = 'online' then 'online'
        else 'pos'
      end,
      external_customer_id = coalesce(v_primary.external_customer_id, v_dup.external_customer_id)
  where id = p_primary_id;

  delete from public.customers where id = p_duplicate_id;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after)
  values (
    app.actor_id(),
    'pos.customer.merged',
    'customer',
    p_primary_id,
    jsonb_build_object(
      'merged_from_id', p_duplicate_id,
      'merged_from_name', v_dup.name,
      'moved_sales', v_moved_sales
    )
  );

  return jsonb_build_object(
    'primary_id', p_primary_id,
    'merged_from_id', p_duplicate_id,
    'moved_sales', v_moved_sales
  );
end;
$$;

create or replace function public.sync_online_customers(
  p_location_id uuid,
  p_customers jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_item record;
  v_ext_id text;
  v_name text;
  v_phone text;
  v_phone10 text;
  v_email text;
  v_existing_id uuid;
  v_inserted integer := 0;
  v_updated integer := 0;
begin
  if not app.is_active_user()
     or not (app.has_permission('pos.sell') or app.has_permission('pos.read')) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if p_location_id is null then
    raise exception 'VALIDATION_FAILED: location required' using errcode = 'P0001';
  end if;
  if p_customers is null or jsonb_typeof(p_customers) <> 'array' then
    raise exception 'VALIDATION_FAILED: customers array required' using errcode = 'P0001';
  end if;

  for v_item in
    select * from jsonb_to_recordset(p_customers) as x(
      external_id text, name text, phone text, email text
    )
  loop
    v_ext_id := nullif(btrim(coalesce(v_item.external_id, '')), '');
    v_name := left(nullif(btrim(coalesce(v_item.name, '')), ''), 100);
    v_phone := left(nullif(btrim(coalesce(v_item.phone, '')), ''), 20);
    v_phone10 := app.normalize_phone10(v_phone);
    v_email := left(nullif(btrim(coalesce(v_item.email, '')), ''), 160);

    if v_name is null and v_phone is not null then
      v_name := v_phone;
    elsif v_name is null and v_email is not null then
      v_name := split_part(v_email, '@', 1);
    end if;
    if v_name is null or v_ext_id is null then
      continue;
    end if;

    v_existing_id := null;
    select id into v_existing_id
    from public.customers
    where external_customer_id = v_ext_id
    limit 1;

    if v_existing_id is null and v_phone10 is not null then
      select id into v_existing_id
      from public.customers
      where app.normalize_phone10(phone) = v_phone10
        and external_customer_id is null
      order by created_at asc
      limit 1;
    end if;

    if v_existing_id is not null then
      update public.customers
      set name = coalesce(nullif(name, ''), v_name),
          phone = coalesce(phone, v_phone),
          email = coalesce(v_email, email),
          source = 'online',
          external_customer_id = coalesce(external_customer_id, v_ext_id)
      where id = v_existing_id;
      v_updated := v_updated + 1;
    else
      insert into public.customers (
        location_id, name, phone, email, source, external_customer_id, created_by
      )
      values (
        p_location_id, v_name, v_phone, v_email, 'online', v_ext_id, app.actor_id()
      );
      v_inserted := v_inserted + 1;
    end if;
  end loop;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after)
  values (
    app.actor_id(), 'pos.customers.synced_online', 'location', p_location_id,
    jsonb_build_object('inserted', v_inserted, 'updated', v_updated)
  );

  return jsonb_build_object('inserted', v_inserted, 'updated', v_updated);
end;
$$;

revoke all on function public.update_pos_customer(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.update_pos_customer(uuid, text, text, text, text) to authenticated;

revoke all on function public.merge_pos_customers(uuid, uuid) from public, anon, authenticated;
grant execute on function public.merge_pos_customers(uuid, uuid) to authenticated;

commit;
