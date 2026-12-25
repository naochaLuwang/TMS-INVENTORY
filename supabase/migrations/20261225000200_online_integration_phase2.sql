-- Phase 5.2 (website adapter): HMAC replay protection, order-id binding,
-- returns/restock, and hold-backed legacy fulfilment wrappers.

create table if not exists public.integration_request_nonces (
  nonce text primary key,
  request_timestamp bigint not null,
  expires_at timestamptz not null,
  created_at timestamptz not null default now()
);
create index if not exists integration_request_nonces_expiry_idx
  on public.integration_request_nonces (expires_at);

alter table public.integration_request_nonces enable row level security;
revoke all on table public.integration_request_nonces
  from public, anon, authenticated;

create or replace function public.integration_register_nonce(
  p_nonce text,
  p_timestamp bigint
)
returns boolean
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_inserted boolean := false;
begin
  if p_nonce is null
     or char_length(p_nonce) not between 16 and 128
     or p_timestamp is null
     or abs(extract(epoch from now())::bigint - p_timestamp) > 300 then
    raise exception 'VALIDATION_FAILED: invalid integration request timestamp or nonce'
      using errcode = 'P0001';
  end if;

  delete from public.integration_request_nonces
  where expires_at <= now();

  insert into public.integration_request_nonces (nonce, request_timestamp, expires_at)
  values (p_nonce, p_timestamp, to_timestamp(p_timestamp) + interval '10 minutes')
  on conflict (nonce) do nothing
  returning true into v_inserted;

  return coalesce(v_inserted, false);
end;
$$;

revoke all on function public.integration_register_nonce(text, bigint)
  from public, anon, authenticated;
grant execute on function public.integration_register_nonce(text, bigint)
  to service_role;

alter table public.online_stock_holds
  add column if not exists website_order_id text;

create unique index if not exists online_stock_holds_website_order_idx
  on public.online_stock_holds (website_order_id)
  where website_order_id is not null;

create table if not exists public.online_hold_returns (
  id bigint generated always as identity primary key,
  hold_id uuid not null references public.online_stock_holds (id) on delete restrict,
  reservation_id uuid not null references public.stock_reservations (id) on delete restrict,
  variant_id uuid not null references public.product_variants (id),
  qty integer not null check (qty > 0),
  movement_id uuid references public.inventory_movements (id),
  created_at timestamptz not null default now()
);
create index if not exists online_hold_returns_hold_idx
  on public.online_hold_returns (hold_id, variant_id);
create index if not exists online_hold_returns_reservation_idx
  on public.online_hold_returns (reservation_id);

alter table public.online_hold_returns enable row level security;
revoke all on table public.online_hold_returns
  from public, anon, authenticated;

create or replace function app.online_hold_ref(p_reference text)
returns text
language sql
stable
set search_path = ''
as $$
  select coalesce(
    (select h.external_order_id
       from public.online_stock_holds h
      where h.external_order_id = p_reference),
    (select h.external_order_id
       from public.online_stock_holds h
      where h.website_order_id = p_reference)
  );
$$;
revoke all on function app.online_hold_ref(text)
  from public, anon, authenticated, service_role;

-- Keep the original bodies as core functions and wrap them with website-id lookup.
alter function public.online_reserve_hold(text, jsonb, uuid, integer, text)
  rename to online_reserve_hold_core;
alter function public.online_commit_hold(text, text, text)
  rename to online_commit_hold_core;
alter function public.online_release_hold(text, text)
  rename to online_release_hold_core;
alter function public.online_consume_hold(text, text, text)
  rename to online_consume_hold_core;

create or replace function public.online_reserve_hold(
  p_external_order_id text,
  p_lines jsonb,
  p_location_id uuid default null,
  p_ttl_minutes integer default 20,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ref text := nullif(btrim(coalesce(p_external_order_id, '')), '');
  v_hold public.online_stock_holds%rowtype;
begin
  if v_ref is not null then
    select * into v_hold
    from public.online_stock_holds
    where website_order_id = v_ref
    for update;
    if found then
      if v_hold.status = 'held' and v_hold.expires_at <= now() then
        return app.online_hold_release(v_hold.id, 'expired');
      end if;
      return jsonb_build_object(
        'hold_id', v_hold.id,
        'external_order_id', v_hold.external_order_id,
        'website_order_id', v_hold.website_order_id,
        'location_id', v_hold.location_id,
        'status', v_hold.status,
        'expires_at', v_hold.expires_at
      );
    end if;
  end if;

  return public.online_reserve_hold_core(
    p_external_order_id, p_lines, p_location_id, p_ttl_minutes, p_idempotency_key
  );
end;
$$;

revoke all on function public.online_reserve_hold(text, jsonb, uuid, integer, text)
  from public, anon, authenticated;
grant execute on function public.online_reserve_hold(text, jsonb, uuid, integer, text)
  to service_role;

create or replace function public.online_commit_hold(
  p_external_order_id text,
  p_payment_reference text default null,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ref text := nullif(btrim(coalesce(p_external_order_id, '')), '');
  v_external text := app.online_hold_ref(v_ref);
begin
  return public.online_commit_hold_core(
    coalesce(v_external, p_external_order_id), p_payment_reference, p_idempotency_key
  );
end;
$$;

revoke all on function public.online_commit_hold(text, text, text)
  from public, anon, authenticated;
grant execute on function public.online_commit_hold(text, text, text)
  to service_role;

create or replace function public.online_release_hold(
  p_external_order_id text,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ref text := nullif(btrim(coalesce(p_external_order_id, '')), '');
  v_external text := app.online_hold_ref(v_ref);
begin
  return public.online_release_hold_core(
    coalesce(v_external, p_external_order_id), p_idempotency_key
  );
end;
$$;

revoke all on function public.online_release_hold(text, text)
  from public, anon, authenticated;
grant execute on function public.online_release_hold(text, text)
  to service_role;

create or replace function public.online_consume_hold(
  p_external_order_id text,
  p_reason text default null,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ref text := nullif(btrim(coalesce(p_external_order_id, '')), '');
  v_external text := app.online_hold_ref(v_ref);
begin
  return public.online_consume_hold_core(
    coalesce(v_external, p_external_order_id), p_reason, p_idempotency_key
  );
end;
$$;

revoke all on function public.online_consume_hold(text, text, text)
  from public, anon, authenticated;
grant execute on function public.online_consume_hold(text, text, text)
  to service_role;

create or replace function public.online_bind_hold(
  p_external_order_id text,
  p_website_order_id text,
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ref text := nullif(btrim(coalesce(p_external_order_id, '')), '');
  v_website text := nullif(btrim(coalesce(p_website_order_id, '')), '');
  v_payload jsonb;
  v_idem text;
  v_state text;
  v_existing jsonb;
  v_hold public.online_stock_holds%rowtype;
  v_result jsonb;
begin
  if v_ref is null or v_website is null
     or char_length(v_ref) > 200 or char_length(v_website) > 200 then
    raise exception 'VALIDATION_FAILED: external and website order ids are required'
      using errcode = 'P0001';
  end if;

  v_payload := jsonb_build_object(
    'external_order_id', v_ref,
    'website_order_id', v_website
  );
  v_idem := coalesce(
    nullif(btrim(coalesce(p_idempotency_key, '')), ''),
    'online-bind:' || v_ref
  );
  select state, result into v_state, v_existing
  from app.begin_idempotent('online_hold.bind', v_idem, v_payload);
  if v_state = 'completed' then
    return v_existing;
  elsif v_state = 'failed' then
    raise exception 'CONFLICT: previous bind failed' using errcode = 'P0001';
  end if;

  select * into v_hold
  from public.online_stock_holds
  where external_order_id = v_ref or website_order_id = v_ref
  order by (external_order_id = v_ref) desc
  limit 1
  for update;

  if not found then
    raise exception 'NOT_FOUND: online hold not found' using errcode = 'P0001';
  end if;
  if v_hold.website_order_id is not null and v_hold.website_order_id <> v_website then
    raise exception 'IDEMPOTENCY_MISMATCH' using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.online_stock_holds
    where website_order_id = v_website and id <> v_hold.id
  ) then
    raise exception 'IDEMPOTENCY_MISMATCH' using errcode = 'P0001';
  end if;
  if v_hold.status not in ('held', 'committed', 'consumed') then
    raise exception 'CONFLICT: online hold is %', v_hold.status using errcode = 'P0001';
  end if;

  update public.online_stock_holds
  set website_order_id = v_website
  where id = v_hold.id
  returning * into v_hold;

  insert into public.integration_outbox (connection, event_type, aggregate_id, payload)
  values (
    'online_store',
    'online_hold.bound',
    v_hold.external_order_id,
    jsonb_build_object(
      'hold_id', v_hold.id,
      'external_order_id', v_hold.external_order_id,
      'website_order_id', v_website,
      'status', v_hold.status
    )
  );

  v_result := jsonb_build_object(
    'hold_id', v_hold.id,
    'external_order_id', v_hold.external_order_id,
    'website_order_id', v_hold.website_order_id,
    'location_id', v_hold.location_id,
    'status', v_hold.status
  );
  perform app.complete_idempotent('online_hold.bind', v_idem, v_result);
  return v_result;
end;
$$;

revoke all on function public.online_bind_hold(text, text, text)
  from public, anon, authenticated;
grant execute on function public.online_bind_hold(text, text, text)
  to service_role;

create or replace function public.online_return_hold(
  p_external_order_id text,
  p_lines jsonb,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_ref text := nullif(btrim(coalesce(p_external_order_id, '')), '');
  v_key text := nullif(btrim(coalesce(p_idempotency_key, '')), '');
  v_lines_norm jsonb;
  v_payload jsonb;
  v_state text;
  v_existing jsonb;
  v_hold public.online_stock_holds%rowtype;
  v_line record;
  v_variant_id uuid;
  v_needs jsonb := '{}'::jsonb;
  v_need record;
  v_remaining integer;
  v_take integer;
  v_total integer := 0;
  v_returned integer := 0;
  v_res record;
  v_bal public.inventory_balances%rowtype;
  v_already integer;
  v_available integer;
  v_return_id bigint;
  v_movement_id uuid;
  v_result jsonb;
begin
  if v_ref is null or char_length(v_ref) > 200 then
    raise exception 'VALIDATION_FAILED: external order id required' using errcode = 'P0001';
  end if;
  if v_key is null or char_length(v_key) > 200 then
    raise exception 'VALIDATION_FAILED: return idempotency key required' using errcode = 'P0001';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array'
     or jsonb_array_length(p_lines) < 1 or jsonb_array_length(p_lines) > 100 then
    raise exception 'VALIDATION_FAILED: one or more return lines required' using errcode = 'P0001';
  end if;

  select coalesce(jsonb_agg(jsonb_build_object(
      'external_variant_id', nullif(btrim(coalesce(x.external_variant_id, '')), ''),
      'barcode', nullif(btrim(coalesce(x.barcode, '')), ''),
      'qty', x.qty
    ) order by coalesce(nullif(btrim(coalesce(x.external_variant_id, '')), ''), ''),
               coalesce(nullif(btrim(coalesce(x.barcode, '')), ''), ''),
               x.qty), '[]'::jsonb)
    into v_lines_norm
  from jsonb_to_recordset(p_lines) as x(external_variant_id text, barcode text, qty integer);

  if exists (
    select 1 from jsonb_to_recordset(p_lines) as x(external_variant_id text, barcode text, qty integer)
    where x.qty is null or x.qty < 1 or x.qty > 1000
       or (nullif(btrim(coalesce(x.external_variant_id, '')), '') is null
           and nullif(btrim(coalesce(x.barcode, '')), '') is null)
  ) then
    raise exception 'VALIDATION_FAILED: invalid return line' using errcode = 'P0001';
  end if;

  select coalesce(sum((x->>'qty')::integer), 0) into v_total
  from jsonb_array_elements(v_lines_norm) x;

  v_payload := jsonb_build_object('external_order_id', v_ref, 'lines', v_lines_norm);
  select state, result into v_state, v_existing
  from app.begin_idempotent('online_hold.return', v_key, v_payload);
  if v_state = 'completed' then
    return v_existing;
  elsif v_state = 'failed' then
    raise exception 'CONFLICT: previous return failed' using errcode = 'P0001';
  end if;

  select * into v_hold
  from public.online_stock_holds
  where external_order_id = v_ref or website_order_id = v_ref
  order by (external_order_id = v_ref) desc
  limit 1
  for update;

  if not found then
    v_result := jsonb_build_object(
      'external_order_id', v_ref, 'status', 'not_found',
      'returned_qty', 0, 'unapplied_qty', v_total
    );
    perform app.complete_idempotent('online_hold.return', v_key, v_result);
    return v_result;
  end if;

  if v_hold.status not in ('held', 'committed', 'consumed') then
    v_result := jsonb_build_object(
      'hold_id', v_hold.id, 'external_order_id', v_hold.external_order_id,
      'website_order_id', v_hold.website_order_id, 'location_id', v_hold.location_id,
      'status', v_hold.status, 'returned_qty', 0, 'unapplied_qty', v_total
    );
    perform app.complete_idempotent('online_hold.return', v_key, v_result);
    return v_result;
  end if;

  for v_line in
    select * from jsonb_to_recordset(v_lines_norm)
      as x(external_variant_id text, barcode text, qty integer)
  loop
    v_variant_id := null;
    if v_line.external_variant_id is not null then
      select m.variant_id into v_variant_id
      from public.external_product_mappings m
      where m.external_variant_id = v_line.external_variant_id
      limit 1;
    end if;
    if v_variant_id is null and v_line.barcode is not null then
      select pb.variant_id into v_variant_id
      from public.product_barcodes pb
      where upper(btrim(pb.barcode)) = upper(v_line.barcode)
      limit 1;
    end if;
    if v_variant_id is null then
      raise exception 'NOT_FOUND: online item is not mapped to inventory' using errcode = 'P0001';
    end if;
    v_needs := jsonb_set(
      v_needs,
      array[v_variant_id::text],
      to_jsonb(coalesce((v_needs ->> v_variant_id::text)::integer, 0) + v_line.qty),
      true
    );
  end loop;

  for v_need in
    select e.k::uuid as variant_id, e.v::integer as qty
    from jsonb_each_text(v_needs) as e(k, v)
    order by e.k::uuid
  loop
    v_remaining := v_need.qty;

    if v_hold.status in ('held', 'committed') then
      for v_res in
        select * from public.stock_reservations
        where reference_type = 'online_hold'
          and reference_id = v_hold.id
          and variant_id = v_need.variant_id
          and status = 'active'
        order by batch_id nulls last, id
        for update
      loop
        exit when v_remaining <= 0;
        v_take := least(v_remaining, v_res.qty);
        select * into v_bal
        from public.inventory_balances
        where variant_id = v_res.variant_id
          and location_id = v_res.location_id
          and batch_id is not distinct from v_res.batch_id
          and classification = 'sellable'
        for update;
        if not found or v_bal.reserved_qty < v_take then
          raise exception 'CONFLICT: reservation balance mismatch' using errcode = 'P0001';
        end if;
        update public.inventory_balances
        set reserved_qty = reserved_qty - v_take
        where id = v_bal.id;
        if v_take = v_res.qty then
          update public.stock_reservations set status = 'released' where id = v_res.id;
        else
          update public.stock_reservations set qty = qty - v_take where id = v_res.id;
        end if;
        v_remaining := v_remaining - v_take;
        v_returned := v_returned + v_take;
      end loop;
    elsif v_hold.status = 'consumed' then
      for v_res in
        select * from public.stock_reservations
        where reference_type = 'online_hold'
          and reference_id = v_hold.id
          and variant_id = v_need.variant_id
          and status = 'consumed'
        order by id
        for update
      loop
        exit when v_remaining <= 0;
        select coalesce(sum(r.qty), 0) into v_already
        from public.online_hold_returns r
        where r.reservation_id = v_res.id;
        v_available := v_res.qty - v_already;
        continue when v_available <= 0;
        v_take := least(v_remaining, v_available);
        select * into v_bal
        from public.inventory_balances
        where variant_id = v_res.variant_id
          and location_id = v_res.location_id
          and batch_id is not distinct from v_res.batch_id
          and classification = 'sellable'
        for update;
        if not found then
          raise exception 'CONFLICT: balance missing for return restock' using errcode = 'P0001';
        end if;
        insert into public.online_hold_returns (hold_id, reservation_id, variant_id, qty)
        values (v_hold.id, v_res.id, v_res.variant_id, v_take)
        returning id into v_return_id;

        update public.inventory_balances
        set on_hand_qty = on_hand_qty + v_take
        where id = v_bal.id;

        insert into public.inventory_movements (
          movement_type, classification, signed_qty,
          variant_id, location_id, batch_id,
          reference_type, reference_id, reference_no,
          actor_id, reason, idempotency_key, unit_cost
        )
        values (
          'sales_return', 'sellable', v_take,
          v_res.variant_id, v_res.location_id, v_res.batch_id,
          'online_hold_return', v_hold.id, v_hold.external_order_id,
          null, 'Online order return', 'online-return:' || v_return_id::text, v_bal.avg_unit_cost
        )
        returning id into v_movement_id;

        update public.online_hold_returns
        set movement_id = v_movement_id
        where id = v_return_id;

        v_remaining := v_remaining - v_take;
        v_returned := v_returned + v_take;
      end loop;
    end if;

    if v_remaining > 0 and v_hold.status = 'consumed' then
      raise exception 'INVALID_STATE: return quantity exceeds consumed quantity' using errcode = 'P0001';
    end if;
    if v_remaining > 0 and v_hold.status in ('held', 'committed') then
      raise exception 'INVALID_STATE: return quantity exceeds active reservation' using errcode = 'P0001';
    end if;
  end loop;

  if v_hold.status in ('held', 'committed')
     and not exists (
       select 1 from public.stock_reservations
       where reference_type = 'online_hold'
         and reference_id = v_hold.id
         and status = 'active'
     ) then
    update public.online_stock_holds
    set status = 'released'
    where id = v_hold.id
    returning * into v_hold;
  end if;

  if v_returned > 0 then
    insert into public.integration_outbox (connection, event_type, aggregate_id, payload)
    values (
      'online_store',
      'online_hold.returned',
      v_hold.external_order_id,
      jsonb_build_object(
        'hold_id', v_hold.id,
        'external_order_id', v_hold.external_order_id,
        'website_order_id', v_hold.website_order_id,
        'location_id', v_hold.location_id,
        'status', v_hold.status,
        'returned_qty', v_returned
      )
    );
  end if;

  v_result := jsonb_build_object(
    'hold_id', v_hold.id,
    'external_order_id', v_hold.external_order_id,
    'website_order_id', v_hold.website_order_id,
    'location_id', v_hold.location_id,
    'status', v_hold.status,
    'returned_qty', v_returned,
    'unapplied_qty', greatest(0, v_total - v_returned)
  );
  perform app.complete_idempotent('online_hold.return', v_key, v_result);
  return v_result;
end;
$$;

revoke all on function public.online_return_hold(text, jsonb, text)
  from public, anon, authenticated;
grant execute on function public.online_return_hold(text, jsonb, text)
  to service_role;

-- Consolidate legacy pickup/delivery stock reservations into online holds.
do $$
declare
  r record;
  v_hold_id uuid;
begin
  for r in
    select * from public.online_pickup_fulfillments
    where status in ('reserved', 'ready_for_pickup')
  loop
    select id into v_hold_id from public.online_stock_holds
    where external_order_id = r.external_order_id or website_order_id = r.external_order_id
    limit 1;
    if v_hold_id is null then
      insert into public.online_stock_holds (
        external_order_id, website_order_id, location_id, status, payment_reference, payload_hash
      )
      values (
        r.external_order_id, r.external_order_id, r.location_id, 'committed',
        'legacy-pickup', 'legacy-migration'
      )
      returning id into v_hold_id;
    end if;
    update public.stock_reservations
    set reference_type = 'online_hold', reference_id = v_hold_id
    where reference_type = 'online_pickup'
      and reference_id = r.id
      and status = 'active';
  end loop;

  for r in
    select * from public.online_delivery_fulfillments
    where status = 'reserved'
  loop
    select id into v_hold_id from public.online_stock_holds
    where external_order_id = r.external_order_id or website_order_id = r.external_order_id
    limit 1;
    if v_hold_id is null then
      insert into public.online_stock_holds (
        external_order_id, website_order_id, location_id, status, payment_reference, payload_hash
      )
      values (
        r.external_order_id, r.external_order_id, r.location_id, 'committed',
        'legacy-delivery', 'legacy-migration'
      )
      returning id into v_hold_id;
    end if;
    update public.stock_reservations
    set reference_type = 'online_hold', reference_id = v_hold_id
    where reference_type = 'online_delivery'
      and reference_id = r.id
      and status = 'active';
  end loop;
end;
$$;

create or replace function public.reserve_online_pickup(
  p_external_order_id text,
  p_location_id uuid,
  p_lines jsonb,
  p_payment_status text default 'pending',
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_id text := nullif(btrim(coalesce(p_external_order_id, '')), '');
  v_loc public.locations%rowtype;
  v_hold jsonb;
  v_status text;
  v_location_id uuid;
  v_fulfillment_id uuid;
  v_existing_id uuid;
begin
  if not app.is_active_user() then raise exception 'UNAUTHENTICATED' using errcode = 'P0001'; end if;
  if not (app.has_permission('pos.sell') or app.has_permission('pos.read')) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_order_id is null or p_location_id is null then
    raise exception 'VALIDATION_FAILED: order and pickup branch required' using errcode = 'P0001';
  end if;
  if not app.has_location_access(p_location_id) then
    raise exception 'LOCATION_FORBIDDEN' using errcode = 'P0001';
  end if;
  select * into v_loc from public.locations where id = p_location_id;
  if not found or not v_loc.is_active or not v_loc.pickup_enabled then
    raise exception 'VALIDATION_FAILED: store pickup is not enabled at this branch' using errcode = 'P0001';
  end if;

  v_hold := public.online_reserve_hold(v_order_id, p_lines, p_location_id, 20, p_idempotency_key);
  v_status := v_hold->>'status';
  if v_status = 'held' then
    v_hold := public.online_commit_hold(v_order_id, 'PICKUP', p_idempotency_key);
    v_status := v_hold->>'status';
  end if;
  if v_status not in ('committed', 'consumed') then
    raise exception 'CONFLICT: pickup hold is %', v_status using errcode = 'P0001';
  end if;
  v_location_id := coalesce((v_hold->>'location_id')::uuid, p_location_id);

  select id into v_existing_id from public.online_pickup_fulfillments
  where external_order_id = v_order_id;
  if v_status = 'consumed' and v_existing_id is not null then
    select id into v_fulfillment_id from public.online_pickup_fulfillments where id = v_existing_id;
  else
    insert into public.online_pickup_fulfillments (
      external_order_id, location_id, status, payment_status, reserved_by
    )
    values (
      v_order_id, v_location_id, 'reserved',
      coalesce(nullif(btrim(coalesce(p_payment_status, '')), ''), 'pending'),
      app.actor_id()
    )
    on conflict (external_order_id) do update
      set location_id = excluded.location_id,
          status = 'reserved',
          payment_status = excluded.payment_status,
          reserved_by = excluded.reserved_by
    returning id into v_fulfillment_id;
  end if;

  return jsonb_build_object(
    'fulfillment_id', v_fulfillment_id,
    'external_order_id', v_order_id,
    'location_id', v_location_id,
    'status', 'reserved'
  );
end;
$$;

create or replace function public.handover_online_pickup(
  p_external_order_id text,
  p_location_id uuid,
  p_idempotency_key text,
  p_shift_id uuid default null,
  p_collected_amount numeric default 0,
  p_collected_method text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_id text := nullif(btrim(coalesce(p_external_order_id, '')), '');
  v_hold jsonb;
  v_fulfillment_id uuid;
  v_location_id uuid;
begin
  if not app.is_active_user() then raise exception 'UNAUTHENTICATED' using errcode = 'P0001'; end if;
  if not app.has_permission('pos.sell') then raise exception 'FORBIDDEN' using errcode = 'P0001'; end if;
  if v_order_id is null or p_location_id is null then
    raise exception 'VALIDATION_FAILED: order and location required' using errcode = 'P0001';
  end if;
  if not app.has_location_access(p_location_id) then
    raise exception 'LOCATION_FORBIDDEN' using errcode = 'P0001';
  end if;

  v_hold := public.online_consume_hold(
    v_order_id, 'Online Click & Collect pickup handover', p_idempotency_key
  );
  if (v_hold->>'status') <> 'consumed' then
    raise exception 'INVALID_STATE: pickup hold is %', v_hold->>'status' using errcode = 'P0001';
  end if;
  v_location_id := coalesce((v_hold->>'location_id')::uuid, p_location_id);

  insert into public.online_pickup_fulfillments (
    external_order_id, location_id, status, payment_status,
    collected_amount, collected_method, shift_id, handed_over_by
  )
  values (
    v_order_id, v_location_id, 'picked_up', 'paid',
    coalesce(p_collected_amount, 0), nullif(btrim(coalesce(p_collected_method, '')), ''),
    p_shift_id, app.actor_id()
  )
  on conflict (external_order_id) do update
    set location_id = excluded.location_id,
        status = 'picked_up',
        payment_status = 'paid',
        collected_amount = excluded.collected_amount,
        collected_method = excluded.collected_method,
        shift_id = excluded.shift_id,
        handed_over_by = excluded.handed_over_by
  returning id into v_fulfillment_id;

  return jsonb_build_object(
    'fulfillment_id', v_fulfillment_id,
    'external_order_id', v_order_id,
    'status', 'picked_up'
  );
end;
$$;

create or replace function public.release_online_pickup(
  p_external_order_id text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_id text := nullif(btrim(coalesce(p_external_order_id, '')), '');
  v_hold jsonb;
  v_fulfillment_id uuid;
  v_location_id uuid;
begin
  if not app.is_active_user() then raise exception 'UNAUTHENTICATED' using errcode = 'P0001'; end if;
  if not (app.has_permission('pos.sell') or app.has_permission('pos.read')) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_order_id is null then
    raise exception 'VALIDATION_FAILED: external order id required' using errcode = 'P0001';
  end if;

  select id, location_id into v_fulfillment_id, v_location_id
  from public.online_pickup_fulfillments where external_order_id = v_order_id for update;
  if v_fulfillment_id is null then
    select id, location_id into v_fulfillment_id, v_location_id
    from public.online_pickup_fulfillments where external_order_id = v_order_id;
  end if;
  if v_location_id is not null and not app.has_location_access(v_location_id) then
    raise exception 'LOCATION_FORBIDDEN' using errcode = 'P0001';
  end if;

  v_hold := public.online_release_hold(v_order_id, p_idempotency_key);
  update public.online_pickup_fulfillments
  set status = 'cancelled'
  where external_order_id = v_order_id and status <> 'picked_up';

  return jsonb_build_object(
    'fulfillment_id', coalesce(v_fulfillment_id, (v_hold->>'hold_id')::uuid),
    'external_order_id', v_order_id,
    'status', 'cancelled'
  );
end;
$$;

create or replace function public.system_reserve_online_delivery(
  p_external_order_id text,
  p_lines jsonb,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_id text := nullif(btrim(coalesce(p_external_order_id, '')), '');
  v_hold jsonb;
  v_status text;
  v_location_id uuid;
  v_fulfillment_id uuid;
begin
  if v_order_id is null then
    raise exception 'VALIDATION_FAILED: external_order_id required' using errcode = 'P0001';
  end if;

  v_hold := public.online_reserve_hold(v_order_id, p_lines, null, 20, p_idempotency_key);
  v_status := v_hold->>'status';
  if v_status = 'held' then
    v_hold := public.online_commit_hold(v_order_id, 'DELIVERY', p_idempotency_key);
    v_status := v_hold->>'status';
  end if;
  if v_status not in ('committed', 'consumed') then
    raise exception 'CONFLICT: delivery hold is %', v_status using errcode = 'P0001';
  end if;
  v_location_id := (v_hold->>'location_id')::uuid;

  insert into public.online_delivery_fulfillments (external_order_id, location_id, status)
  values (v_order_id, v_location_id, 'reserved')
  on conflict (external_order_id) do update
    set location_id = excluded.location_id, status = 'reserved'
  returning id into v_fulfillment_id;

  return jsonb_build_object(
    'fulfillment_id', v_fulfillment_id,
    'external_order_id', v_order_id,
    'location_id', v_location_id,
    'status', 'reserved'
  );
end;
$$;

create or replace function public.system_release_online_delivery(
  p_external_order_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_id text := nullif(btrim(coalesce(p_external_order_id, '')), '');
  v_hold jsonb;
  v_fulfillment_id uuid;
begin
  if v_order_id is null then
    raise exception 'VALIDATION_FAILED: external_order_id required' using errcode = 'P0001';
  end if;
  v_hold := public.online_release_hold(v_order_id, null);
  update public.online_delivery_fulfillments
  set status = 'cancelled'
  where external_order_id = v_order_id and status <> 'dispatched';
  select id into v_fulfillment_id from public.online_delivery_fulfillments
  where external_order_id = v_order_id;
  return jsonb_build_object(
    'fulfillment_id', coalesce(v_fulfillment_id, (v_hold->>'hold_id')::uuid),
    'external_order_id', v_order_id,
    'status', 'cancelled'
  );
end;
$$;

create or replace function public.dispatch_online_delivery(
  p_external_order_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_id text := nullif(btrim(coalesce(p_external_order_id, '')), '');
  v_hold jsonb;
  v_fulfillment_id uuid;
begin
  if not app.is_active_user() or not app.has_permission('pos.sell') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_order_id is null then
    raise exception 'VALIDATION_FAILED: external_order_id required' using errcode = 'P0001';
  end if;

  v_hold := public.online_consume_hold(v_order_id, 'Online delivery dispatch', null);
  if (v_hold->>'status') <> 'consumed' then
    raise exception 'INVALID_STATE: delivery hold is %', v_hold->>'status' using errcode = 'P0001';
  end if;
  update public.online_delivery_fulfillments
  set status = 'dispatched'
  where external_order_id = v_order_id;
  select id into v_fulfillment_id from public.online_delivery_fulfillments
  where external_order_id = v_order_id;

  return jsonb_build_object(
    'fulfillment_id', coalesce(v_fulfillment_id, (v_hold->>'hold_id')::uuid),
    'external_order_id', v_order_id,
    'status', 'dispatched'
  );
end;
$$;
