-- Add Member ID (member_code, e.g. TMS-123456) to customers for exact identification across POS and online store.

begin;

alter table public.customers
  add column if not exists member_code text null;

create unique index if not exists customers_member_code_idx
  on public.customers (member_code)
  where member_code is not null;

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
  v_member_code text;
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
      external_id text, name text, phone text, email text, member_code text
    )
  loop
    v_ext_id := nullif(btrim(coalesce(v_item.external_id, '')), '');
    v_name := left(nullif(btrim(coalesce(v_item.name, '')), ''), 100);
    v_phone := left(nullif(btrim(coalesce(v_item.phone, '')), ''), 20);
    v_phone10 := app.normalize_phone10(v_phone);
    v_email := left(nullif(btrim(coalesce(v_item.email, '')), ''), 160);
    v_member_code := upper(left(nullif(btrim(coalesce(v_item.member_code, '')), ''), 32));

    if v_name is null and v_phone is not null then
      v_name := v_phone;
    elsif v_name is null and v_email is not null then
      v_name := split_part(v_email, '@', 1);
    elsif v_name is null and v_member_code is not null then
      v_name := v_member_code;
    end if;
    if v_name is null or v_ext_id is null then
      continue;
    end if;

    v_existing_id := null;
    select id into v_existing_id
    from public.customers
    where external_customer_id = v_ext_id
    limit 1;

    if v_existing_id is null and v_member_code is not null then
      select id into v_existing_id
      from public.customers
      where member_code = v_member_code
      limit 1;
    end if;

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
          member_code = coalesce(v_member_code, member_code),
          source = 'online',
          external_customer_id = coalesce(external_customer_id, v_ext_id)
      where id = v_existing_id;
      v_updated := v_updated + 1;
    else
      insert into public.customers (
        location_id, name, phone, email, member_code, source, external_customer_id, created_by
      )
      values (
        p_location_id, v_name, v_phone, v_email, v_member_code, 'online', v_ext_id, app.actor_id()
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

commit;
