-- Allow staff with POS access to create a CRM customer directly from /pos/customers.

create or replace function public.create_pos_customer(
  p_location_id uuid,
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
  v_name text := left(nullif(btrim(coalesce(p_name, '')), ''), 100);
  v_phone text := left(nullif(btrim(coalesce(p_phone, '')), ''), 20);
  v_email text := left(nullif(btrim(coalesce(p_email, '')), ''), 160);
  v_gstin text := upper(left(nullif(btrim(coalesce(p_gstin, '')), ''), 20));
  v_id uuid;
begin
  if not app.is_active_user()
     or not (app.has_permission('pos.sell') or app.has_permission('pos.read')) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if p_location_id is null then
    raise exception 'VALIDATION_FAILED: location required' using errcode = 'P0001';
  end if;
  if v_name is null then
    raise exception 'VALIDATION_FAILED: customer name is required' using errcode = 'P0001';
  end if;

  if v_phone is not null and exists (
    select 1 from public.customers where phone = v_phone
  ) then
    raise exception 'CONFLICT: A customer with this phone number already exists.' using errcode = 'P0001';
  end if;

  insert into public.customers (
    location_id, name, phone, email, gstin, source, created_by
  )
  values (
    p_location_id, v_name, v_phone, v_email, v_gstin, 'pos', app.actor_id()
  )
  returning id into v_id;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after)
  values (
    app.actor_id(),
    'pos.customer.created',
    'customer',
    v_id,
    jsonb_build_object('name', v_name, 'phone', v_phone, 'email', v_email, 'gstin', v_gstin)
  );

  return v_id;
end;
$$;

revoke all on function public.create_pos_customer(uuid, text, text, text, text) from public, anon, authenticated;
grant execute on function public.create_pos_customer(uuid, text, text, text, text) to authenticated;
