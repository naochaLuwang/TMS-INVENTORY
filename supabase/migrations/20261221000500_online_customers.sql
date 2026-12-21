-- Online store customer sync metadata and source tagging ('pos' | 'online').

alter table public.customers
  add column if not exists source text not null default 'pos'
    check (source in ('pos', 'online')),
  add column if not exists external_customer_id text null,
  add column if not exists email text null;

create unique index if not exists customers_external_customer_id_idx
  on public.customers (external_customer_id)
  where external_customer_id is not null;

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

    if v_existing_id is null and v_phone is not null then
      select id into v_existing_id
      from public.customers
      where phone = v_phone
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

revoke all on function public.sync_online_customers(uuid, jsonb) from public, anon, authenticated;
grant execute on function public.sync_online_customers(uuid, jsonb) to authenticated;
