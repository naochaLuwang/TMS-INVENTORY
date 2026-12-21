-- Persistent POS customers for later CRM use. Customers are location-scoped,
-- and a sale records both the immutable buyer snapshot and an optional link to
-- the customer record. Browser clients can read their own location's customers
-- to search; all writes happen inside the sale RPC below.

create table public.customers (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.locations (id) on delete restrict,
  name text not null
    check (name = btrim(name) and length(name) between 1 and 100),
  phone text
    check (
      phone is null
      or (phone = btrim(phone) and length(phone) between 1 and 20)
    ),
  gstin text
    check (
      gstin is null
      or (gstin = btrim(gstin) and length(gstin) between 1 and 20)
    ),
  created_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index customers_location_phone_key
  on public.customers (location_id, phone)
  where phone is not null;
create index customers_location_created_idx
  on public.customers (location_id, created_at desc);

create trigger customers_set_updated_at
before update on public.customers
for each row execute function app.set_updated_at();

alter table public.sales
  add column customer_id uuid references public.customers (id) on delete restrict;

create index sales_customer_created_idx
  on public.sales (customer_id, created_at desc)
  where customer_id is not null;

alter table public.customers enable row level security;

revoke all on public.customers from public, anon, authenticated;
grant select on public.customers to authenticated;

create policy customers_select on public.customers
for select to authenticated
using (
  app.is_active_user()
  and (app.has_permission('pos.read') or app.has_permission('pos.sell'))
  and app.has_location_access(location_id)
);

-- complete_sale remains the stock core. This wrapper persists/attaches the
-- customer in the same transaction as the sale, so a failed sale never leaves
-- a stray customer and a successful sale's buyer is saved for CRM.
create or replace function public.complete_sale_with_customer(
  p_location_id uuid,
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
  v_state text;
  v_existing jsonb;
  v_input_name text := nullif(btrim(coalesce(p_customer_name, '')), '');
  v_input_phone text := nullif(btrim(coalesce(p_customer_phone, '')), '');
  v_input_gstin text := nullif(btrim(coalesce(p_customer_gstin, '')), '');
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_name text;
  v_phone text;
  v_gstin text;
  v_customer public.customers%rowtype;
  v_customer_id uuid;
  v_sale jsonb;
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required'
      using errcode = 'P0001';
  end if;

  -- Permission, location access, active location and frozen-stock checks run
  -- before looking up a customer so denied callers cannot probe customer ids.
  perform app.assert_stock_permission('pos.sell', p_location_id);

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'complete_sale_with_customer', p_idempotency_key,
    jsonb_build_object(
      'location_id', p_location_id,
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

  if p_customer_id is not null then
    select * into v_customer
    from public.customers
    where id = p_customer_id and location_id = p_location_id;
    if not found then
      raise exception 'NOT_FOUND: customer' using errcode = 'P0001';
    end if;
    v_customer_id := v_customer.id;
    v_name := v_customer.name;
    v_phone := v_customer.phone;
    v_gstin := v_customer.gstin;
  else
    v_name := v_input_name;
    v_phone := v_input_phone;
    v_gstin := v_input_gstin;
    if v_name is null and (v_phone is not null or v_gstin is not null) then
      raise exception 'VALIDATION_FAILED: customer name is required to save this customer'
        using errcode = 'P0001';
    end if;
    if v_name is not null and v_phone is not null then
      select * into v_customer
      from public.customers
      where location_id = p_location_id and phone = v_phone;
      if found then
        raise exception 'CONFLICT: customer with this phone already exists; search and select them'
          using errcode = 'P0001';
      end if;
    end if;
  end if;

  v_sale := public.complete_sale(
    p_location_id, p_lines, p_tenders, v_name, v_phone, v_gstin, p_notes,
    p_idempotency_key
  );

  if v_customer_id is null and v_name is not null then
    begin
      insert into public.customers (location_id, name, phone, gstin, created_by)
      values (p_location_id, v_name, v_phone, v_gstin, app.actor_id())
      returning * into v_customer;
    exception when unique_violation then
      raise exception 'CONFLICT: customer with this phone already exists; search and select them'
        using errcode = 'P0001';
    end;
    v_customer_id := v_customer.id;

    insert into public.audit_logs (actor_id, action, entity_type, entity_id, after)
    values (
      app.actor_id(), 'pos.customer.created', 'customer', v_customer_id,
      jsonb_build_object(
        'location_id', p_location_id,
        'name', v_name,
        'phone', v_phone,
        'gstin', v_gstin
      )
    );
  end if;

  if v_customer_id is not null then
    update public.sales
    set customer_id = v_customer_id
    where id = (v_sale ->> 'sale_id')::uuid;
  end if;

  perform app.complete_idempotent(
    'complete_sale_with_customer', p_idempotency_key, v_sale
  );
  return v_sale;
end;
$$;

revoke all on function public.complete_sale_with_customer(
  uuid, jsonb, jsonb, uuid, text, text, text, text, text
) from public, anon, authenticated;
grant execute on function public.complete_sale_with_customer(
  uuid, jsonb, jsonb, uuid, text, text, text, text, text
) to authenticated;
