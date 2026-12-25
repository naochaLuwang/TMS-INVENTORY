-- Online stock holds + durable outbox (TMS-only integration core).
-- Additive: no website schema or existing TMS flows are changed.

create table if not exists public.online_stock_holds (
  id uuid primary key default gen_random_uuid(),
  external_order_id text not null unique,
  location_id uuid not null references public.locations (id) on delete restrict,
  status text not null default 'held'
    check (status in ('held', 'committed', 'consumed', 'released', 'expired')),
  expires_at timestamptz,
  payment_reference text,
  payload_hash text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (status <> 'held' or expires_at is not null)
);

create index if not exists online_stock_holds_expiry_idx
  on public.online_stock_holds (expires_at)
  where status = 'held';

create index if not exists online_stock_holds_location_status_idx
  on public.online_stock_holds (location_id, status);

drop trigger if exists online_stock_holds_set_updated_at
  on public.online_stock_holds;
create trigger online_stock_holds_set_updated_at
before update on public.online_stock_holds
for each row execute function app.set_updated_at();

alter table public.online_stock_holds enable row level security;
revoke all on table public.online_stock_holds from public, anon, authenticated;

create table if not exists public.integration_outbox (
  id bigint generated always as identity primary key,
  connection text not null default 'online_store',
  event_type text not null,
  aggregate_id text not null,
  payload jsonb not null default '{}'::jsonb,
  status text not null default 'pending'
    check (status in ('pending', 'processing', 'sent', 'failed')),
  attempts integer not null default 0 check (attempts >= 0),
  next_attempt_at timestamptz not null default now(),
  locked_at timestamptz,
  last_error text,
  created_at timestamptz not null default now(),
  sent_at timestamptz
);

create index if not exists integration_outbox_claim_idx
  on public.integration_outbox (status, next_attempt_at, id);
create index if not exists integration_outbox_aggregate_idx
  on public.integration_outbox (connection, aggregate_id);

alter table public.integration_outbox enable row level security;
revoke all on table public.integration_outbox from public, anon, authenticated;

create or replace function app.online_hold_release(
  p_hold_id uuid,
  p_new_status text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_hold public.online_stock_holds%rowtype;
  v_res record;
begin
  if p_new_status not in ('released', 'expired') then
    raise exception 'VALIDATION_FAILED: invalid hold release status' using errcode = 'P0001';
  end if;

  select * into v_hold
  from public.online_stock_holds
  where id = p_hold_id
  for update;

  if not found then
    raise exception 'NOT_FOUND: online hold not found' using errcode = 'P0001';
  end if;

  if v_hold.status not in ('held', 'committed') then
    return jsonb_build_object(
      'hold_id', v_hold.id,
      'external_order_id', v_hold.external_order_id,
      'location_id', v_hold.location_id,
      'status', v_hold.status
    );
  end if;

  for v_res in
    select *
    from public.stock_reservations
    where reference_type = 'online_hold'
      and reference_id = v_hold.id
      and status = 'active'
    order by variant_id, batch_id nulls last, id
    for update
  loop
    update public.inventory_balances
    set reserved_qty = greatest(0, reserved_qty - v_res.qty)
    where variant_id = v_res.variant_id
      and location_id = v_res.location_id
      and batch_id is not distinct from v_res.batch_id
      and classification = 'sellable';

    update public.stock_reservations
    set status = case when p_new_status = 'expired' then 'expired' else 'released' end
    where id = v_res.id;
  end loop;

  update public.online_stock_holds
  set status = p_new_status
  where id = v_hold.id;

  insert into public.integration_outbox (connection, event_type, aggregate_id, payload)
  values (
    'online_store',
    'online_hold.' || p_new_status,
    v_hold.external_order_id,
    jsonb_build_object(
      'hold_id', v_hold.id,
      'external_order_id', v_hold.external_order_id,
      'location_id', v_hold.location_id,
      'status', p_new_status
    )
  );

  return jsonb_build_object(
    'hold_id', v_hold.id,
    'external_order_id', v_hold.external_order_id,
    'location_id', v_hold.location_id,
    'status', p_new_status
  );
end;
$$;

revoke all on function app.online_hold_release(uuid, text)
  from public, anon, authenticated, service_role;

create or replace function public.expire_online_holds(
  p_limit integer default 200
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
  v_count integer := 0;
  v_holds jsonb := '[]'::jsonb;
begin
  if p_limit is null or p_limit < 0 or p_limit > 1000 then
    raise exception 'VALIDATION_FAILED: limit must be between 0 and 1000' using errcode = 'P0001';
  end if;

  for v_id in
    select id
    from public.online_stock_holds
    where status = 'held'
      and expires_at <= now()
    order by expires_at, id
    limit p_limit
    for update skip locked
  loop
    v_holds := v_holds || jsonb_build_array(
      app.online_hold_release(v_id, 'expired')
    );
    v_count := v_count + 1;
  end loop;

  return jsonb_build_object('expired', v_count, 'holds', v_holds);
end;
$$;

revoke all on function public.expire_online_holds(integer)
  from public, anon, authenticated;
grant execute on function public.expire_online_holds(integer) to service_role;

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
  v_order_id text := nullif(btrim(coalesce(p_external_order_id, '')), '');
  v_ttl integer := coalesce(p_ttl_minutes, 20);
  v_loc public.locations%rowtype;
  v_lines_norm jsonb;
  v_payload jsonb;
  v_hash text;
  v_idem text;
  v_state text;
  v_existing jsonb;
  v_hold public.online_stock_holds%rowtype;
  v_expires_at timestamptz;
  v_today_ist date := (now() at time zone 'Asia/Kolkata')::date;
  v_line record;
  v_variant_id uuid;
  v_needs jsonb := '{}'::jsonb;
  v_need record;
  v_remaining integer;
  v_bal record;
  v_take integer;
  v_result jsonb;
begin
  if v_order_id is null or char_length(v_order_id) > 200 then
    raise exception 'VALIDATION_FAILED: external order id required' using errcode = 'P0001';
  end if;
  if v_ttl < 1 or v_ttl > 240 then
    raise exception 'VALIDATION_FAILED: ttl out of range' using errcode = 'P0001';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array'
     or jsonb_array_length(p_lines) < 1 or jsonb_array_length(p_lines) > 100 then
    raise exception 'VALIDATION_FAILED: one or more order lines required' using errcode = 'P0001';
  end if;

  if p_location_id is not null then
    select * into v_loc
    from public.locations
    where id = p_location_id;
    if not found or not v_loc.is_active or v_loc.is_system
       or not v_loc.online_fulfillment_enabled then
      raise exception 'VALIDATION_FAILED: location is not enabled for online fulfillment' using errcode = 'P0001';
    end if;
  end if;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'external_variant_id', nullif(btrim(coalesce(x.external_variant_id, '')), ''),
        'barcode', nullif(btrim(coalesce(x.barcode, '')), ''),
        'qty', x.qty
      )
      order by coalesce(nullif(btrim(coalesce(x.external_variant_id, '')), ''), ''),
               coalesce(nullif(btrim(coalesce(x.barcode, '')), ''), ''),
               x.qty
    ),
    '[]'::jsonb
  )
  into v_lines_norm
  from jsonb_to_recordset(p_lines) as x(external_variant_id text, barcode text, qty integer);

  if exists (
    select 1
    from jsonb_to_recordset(p_lines) as x(external_variant_id text, barcode text, qty integer)
    where x.qty is null or x.qty < 1 or x.qty > 1000
  ) then
    raise exception 'VALIDATION_FAILED: invalid line quantity' using errcode = 'P0001';
  end if;
  if exists (
    select 1
    from jsonb_to_recordset(v_lines_norm) as x(external_variant_id text, barcode text, qty integer)
    where x.external_variant_id is null and x.barcode is null
  ) then
    raise exception 'VALIDATION_FAILED: each line needs a variant id or barcode' using errcode = 'P0001';
  end if;

  v_payload := jsonb_build_object(
    'external_order_id', v_order_id,
    'location_id', p_location_id,
    'lines', v_lines_norm
  );
  v_hash := encode(extensions.digest(v_payload::text, 'sha256'), 'hex');
  v_idem := coalesce(
    nullif(btrim(coalesce(p_idempotency_key, '')), ''),
    'online-hold:' || v_order_id
  );

  select state, result into v_state, v_existing
  from app.begin_idempotent('online_hold.reserve', v_idem, v_payload);

  if v_state = 'completed' then
    return v_existing;
  elsif v_state = 'failed' then
    raise exception 'CONFLICT: previous reserve failed' using errcode = 'P0001';
  end if;

  perform public.expire_online_holds(200);

  select * into v_hold
  from public.online_stock_holds
  where external_order_id = v_order_id
  for update;

  if found then
    if v_hold.payload_hash <> v_hash then
      raise exception 'IDEMPOTENCY_MISMATCH' using errcode = 'P0001';
    end if;
    if v_hold.status = 'held' and v_hold.expires_at <= now() then
      v_result := app.online_hold_release(v_hold.id, 'expired');
    else
      v_result := jsonb_build_object(
        'hold_id', v_hold.id,
        'external_order_id', v_hold.external_order_id,
        'location_id', v_hold.location_id,
        'status', v_hold.status,
        'expires_at', v_hold.expires_at
      );
    end if;
    perform app.complete_idempotent('online_hold.reserve', v_idem, v_result);
    return v_result;
  end if;

  if p_location_id is null then
    select * into v_loc
    from public.locations
    where is_active = true
      and is_system = false
      and online_fulfillment_enabled = true
    order by (type = 'warehouse') desc, created_at asc
    limit 1;
    if not found then
      raise exception 'VALIDATION_FAILED: no online fulfillment location is enabled' using errcode = 'P0001';
    end if;
  end if;

  for v_line in
    select *
    from jsonb_to_recordset(v_lines_norm) as x(external_variant_id text, barcode text, qty integer)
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

  v_expires_at := now() + make_interval(mins => v_ttl);
  insert into public.online_stock_holds (
    external_order_id, location_id, status, expires_at, payload_hash
  )
  values (v_order_id, v_loc.id, 'held', v_expires_at, v_hash)
  on conflict (external_order_id) do nothing
  returning * into v_hold;

  if not found then
    select * into v_hold
    from public.online_stock_holds
    where external_order_id = v_order_id
    for update;
    if v_hold.payload_hash <> v_hash then
      raise exception 'IDEMPOTENCY_MISMATCH' using errcode = 'P0001';
    end if;
    if v_hold.status = 'held' and v_hold.expires_at <= now() then
      v_result := app.online_hold_release(v_hold.id, 'expired');
    else
      v_result := jsonb_build_object(
        'hold_id', v_hold.id,
        'external_order_id', v_hold.external_order_id,
        'location_id', v_hold.location_id,
        'status', v_hold.status,
        'expires_at', v_hold.expires_at
      );
    end if;
    perform app.complete_idempotent('online_hold.reserve', v_idem, v_result);
    return v_result;
  end if;

  for v_need in
    select e.k::uuid as variant_id, e.v::integer as qty
    from jsonb_each_text(v_needs) as e(k, v)
    order by e.k::uuid
  loop
    v_remaining := v_need.qty;

    for v_bal in
      select ib.id, ib.batch_id, (ib.on_hand_qty - ib.reserved_qty) as avail
      from public.inventory_balances ib
      left join public.product_batches pb on pb.id = ib.batch_id
      where ib.variant_id = v_need.variant_id
        and ib.location_id = v_loc.id
        and ib.classification = 'sellable'
        and (ib.on_hand_qty - ib.reserved_qty) > 0
        and (pb.expiry_date is null or pb.expiry_date >= v_today_ist)
      order by pb.expiry_date asc nulls last,
               pb.received_at asc nulls last,
               ib.batch_id asc nulls last,
               ib.bin_id asc nulls last,
               ib.id asc
      for update of ib
    loop
      exit when v_remaining <= 0;
      v_take := least(v_remaining, v_bal.avail);

      update public.inventory_balances
      set reserved_qty = reserved_qty + v_take
      where id = v_bal.id
        and reserved_qty + v_take <= on_hand_qty;
      if not found then
        raise exception 'INSUFFICIENT_STOCK: concurrent stock change' using errcode = 'P0001';
      end if;

      insert into public.stock_reservations (
        variant_id, location_id, batch_id, qty,
        reference_type, reference_id, status, expires_at
      )
      values (
        v_need.variant_id, v_loc.id, v_bal.batch_id, v_take,
        'online_hold', v_hold.id, 'active', v_expires_at
      );

      v_remaining := v_remaining - v_take;
    end loop;

    if v_remaining > 0 then
      raise exception 'INSUFFICIENT_STOCK: not enough sellable stock for one or more items' using errcode = 'P0001';
    end if;
  end loop;

  insert into public.integration_outbox (connection, event_type, aggregate_id, payload)
  values (
    'online_store',
    'online_hold.held',
    v_order_id,
    jsonb_build_object(
      'hold_id', v_hold.id,
      'external_order_id', v_order_id,
      'location_id', v_loc.id,
      'status', 'held',
      'expires_at', v_expires_at
    )
  );

  v_result := jsonb_build_object(
    'hold_id', v_hold.id,
    'external_order_id', v_order_id,
    'location_id', v_loc.id,
    'status', 'held',
    'expires_at', v_expires_at
  );
  perform app.complete_idempotent('online_hold.reserve', v_idem, v_result);
  return v_result;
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
  v_order_id text := nullif(btrim(coalesce(p_external_order_id, '')), '');
  v_payment_reference text := nullif(btrim(coalesce(p_payment_reference, '')), '');
  v_payload jsonb;
  v_idem text;
  v_state text;
  v_existing jsonb;
  v_hold public.online_stock_holds%rowtype;
  v_result jsonb;
begin
  if v_order_id is null then
    raise exception 'VALIDATION_FAILED: external order id required' using errcode = 'P0001';
  end if;

  v_payload := jsonb_build_object(
    'external_order_id', v_order_id,
    'payment_reference', v_payment_reference
  );
  v_idem := coalesce(
    nullif(btrim(coalesce(p_idempotency_key, '')), ''),
    'online-commit:' || v_order_id
  );

  select state, result into v_state, v_existing
  from app.begin_idempotent('online_hold.commit', v_idem, v_payload);
  if v_state = 'completed' then
    return v_existing;
  elsif v_state = 'failed' then
    raise exception 'CONFLICT: previous commit failed' using errcode = 'P0001';
  end if;

  select * into v_hold
  from public.online_stock_holds
  where external_order_id = v_order_id
  for update;

  if not found then
    raise exception 'NOT_FOUND: online hold not found' using errcode = 'P0001';
  end if;

  if v_hold.status = 'held' and v_hold.expires_at <= now() then
    v_result := app.online_hold_release(v_hold.id, 'expired');
    perform app.complete_idempotent('online_hold.commit', v_idem, v_result);
    return v_result;
  end if;

  if v_hold.status = 'committed' then
    if v_payment_reference is not null
       and v_hold.payment_reference is not null
       and v_hold.payment_reference <> v_payment_reference then
      raise exception 'IDEMPOTENCY_MISMATCH' using errcode = 'P0001';
    end if;
    v_result := jsonb_build_object(
      'hold_id', v_hold.id,
      'external_order_id', v_hold.external_order_id,
      'location_id', v_hold.location_id,
      'status', 'committed'
    );
    perform app.complete_idempotent('online_hold.commit', v_idem, v_result);
    return v_result;
  end if;

  if v_hold.status <> 'held' then
    v_result := jsonb_build_object(
      'hold_id', v_hold.id,
      'external_order_id', v_hold.external_order_id,
      'location_id', v_hold.location_id,
      'status', v_hold.status
    );
    perform app.complete_idempotent('online_hold.commit', v_idem, v_result);
    return v_result;
  end if;

  update public.online_stock_holds
  set status = 'committed',
      payment_reference = v_payment_reference,
      expires_at = null
  where id = v_hold.id
  returning * into v_hold;

  update public.stock_reservations
  set expires_at = null
  where reference_type = 'online_hold'
    and reference_id = v_hold.id
    and status = 'active';

  insert into public.integration_outbox (connection, event_type, aggregate_id, payload)
  values (
    'online_store',
    'online_hold.committed',
    v_hold.external_order_id,
    jsonb_build_object(
      'hold_id', v_hold.id,
      'external_order_id', v_hold.external_order_id,
      'location_id', v_hold.location_id,
      'status', 'committed',
      'payment_reference', v_hold.payment_reference
    )
  );

  v_result := jsonb_build_object(
    'hold_id', v_hold.id,
    'external_order_id', v_hold.external_order_id,
    'location_id', v_hold.location_id,
    'status', 'committed'
  );
  perform app.complete_idempotent('online_hold.commit', v_idem, v_result);
  return v_result;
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
  v_order_id text := nullif(btrim(coalesce(p_external_order_id, '')), '');
  v_payload jsonb;
  v_idem text;
  v_state text;
  v_existing jsonb;
  v_hold public.online_stock_holds%rowtype;
  v_result jsonb;
begin
  if v_order_id is null then
    raise exception 'VALIDATION_FAILED: external order id required' using errcode = 'P0001';
  end if;

  v_payload := jsonb_build_object('external_order_id', v_order_id);
  v_idem := coalesce(
    nullif(btrim(coalesce(p_idempotency_key, '')), ''),
    'online-release:' || v_order_id
  );

  select state, result into v_state, v_existing
  from app.begin_idempotent('online_hold.release', v_idem, v_payload);
  if v_state = 'completed' then
    return v_existing;
  elsif v_state = 'failed' then
    raise exception 'CONFLICT: previous release failed' using errcode = 'P0001';
  end if;

  select * into v_hold
  from public.online_stock_holds
  where external_order_id = v_order_id
  for update;

  if not found then
    v_result := jsonb_build_object(
      'external_order_id', v_order_id,
      'status', 'not_found'
    );
  elsif v_hold.status in ('held', 'committed') then
    v_result := app.online_hold_release(v_hold.id, 'released');
  else
    v_result := jsonb_build_object(
      'hold_id', v_hold.id,
      'external_order_id', v_hold.external_order_id,
      'location_id', v_hold.location_id,
      'status', v_hold.status
    );
  end if;

  perform app.complete_idempotent('online_hold.release', v_idem, v_result);
  return v_result;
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
  v_order_id text := nullif(btrim(coalesce(p_external_order_id, '')), '');
  v_reason text := coalesce(nullif(btrim(coalesce(p_reason, '')), ''), 'Online order dispatch');
  v_payload jsonb;
  v_idem text;
  v_state text;
  v_existing jsonb;
  v_hold public.online_stock_holds%rowtype;
  v_res record;
  v_bal public.inventory_balances%rowtype;
  v_lines integer := 0;
  v_result jsonb;
begin
  if v_order_id is null then
    raise exception 'VALIDATION_FAILED: external order id required' using errcode = 'P0001';
  end if;

  v_payload := jsonb_build_object('external_order_id', v_order_id, 'reason', v_reason);
  v_idem := coalesce(
    nullif(btrim(coalesce(p_idempotency_key, '')), ''),
    'online-consume:' || v_order_id
  );

  select state, result into v_state, v_existing
  from app.begin_idempotent('online_hold.consume', v_idem, v_payload);
  if v_state = 'completed' then
    return v_existing;
  elsif v_state = 'failed' then
    raise exception 'CONFLICT: previous consume failed' using errcode = 'P0001';
  end if;

  select * into v_hold
  from public.online_stock_holds
  where external_order_id = v_order_id
  for update;

  if not found then
    raise exception 'NOT_FOUND: online hold not found' using errcode = 'P0001';
  end if;

  if v_hold.status = 'consumed' then
    v_result := jsonb_build_object(
      'hold_id', v_hold.id,
      'external_order_id', v_hold.external_order_id,
      'location_id', v_hold.location_id,
      'status', 'consumed'
    );
    perform app.complete_idempotent('online_hold.consume', v_idem, v_result);
    return v_result;
  end if;

  if v_hold.status <> 'committed' then
    raise exception 'INVALID_STATE: online hold is %', v_hold.status using errcode = 'P0001';
  end if;

  for v_res in
    select *
    from public.stock_reservations
    where reference_type = 'online_hold'
      and reference_id = v_hold.id
      and status = 'active'
    order by variant_id, batch_id nulls last, id
    for update
  loop
    select * into v_bal
    from public.inventory_balances
    where variant_id = v_res.variant_id
      and location_id = v_res.location_id
      and batch_id is not distinct from v_res.batch_id
      and classification = 'sellable'
    for update;

    if not found
       or v_bal.on_hand_qty < v_res.qty
       or v_bal.reserved_qty < v_res.qty then
      raise exception 'CONFLICT: reservation balance mismatch' using errcode = 'P0001';
    end if;

    update public.inventory_balances
    set on_hand_qty = on_hand_qty - v_res.qty,
        reserved_qty = reserved_qty - v_res.qty
    where id = v_bal.id;

    insert into public.inventory_movements (
      movement_type, classification, signed_qty,
      variant_id, location_id, batch_id,
      reference_type, reference_id, reference_no,
      actor_id, reason, idempotency_key, unit_cost
    )
    values (
      'sale', 'sellable', -v_res.qty,
      v_res.variant_id, v_res.location_id, v_res.batch_id,
      'online_hold', v_hold.id, v_hold.external_order_id,
      null, v_reason, v_idem || ':' || v_res.id::text, v_bal.avg_unit_cost
    );

    update public.stock_reservations
    set status = 'consumed'
    where id = v_res.id;

    v_lines := v_lines + 1;
  end loop;

  if v_lines = 0 then
    raise exception 'CONFLICT: online hold has no active reservations' using errcode = 'P0001';
  end if;

  update public.online_stock_holds
  set status = 'consumed'
  where id = v_hold.id;

  insert into public.integration_outbox (connection, event_type, aggregate_id, payload)
  values (
    'online_store',
    'online_hold.consumed',
    v_hold.external_order_id,
    jsonb_build_object(
      'hold_id', v_hold.id,
      'external_order_id', v_hold.external_order_id,
      'location_id', v_hold.location_id,
      'status', 'consumed'
    )
  );

  v_result := jsonb_build_object(
    'hold_id', v_hold.id,
    'external_order_id', v_hold.external_order_id,
    'location_id', v_hold.location_id,
    'status', 'consumed'
  );
  perform app.complete_idempotent('online_hold.consume', v_idem, v_result);
  return v_result;
end;
$$;

revoke all on function public.online_consume_hold(text, text, text)
  from public, anon, authenticated;
grant execute on function public.online_consume_hold(text, text, text)
  to service_role;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('tms-expire-online-holds')
    where exists (
      select 1 from cron.job where jobname = 'tms-expire-online-holds'
    );
    perform cron.schedule(
      'tms-expire-online-holds',
      '* * * * *',
      $cron$select public.expire_online_holds(200);$cron$
    );
  end if;
exception
  when others then
    null;
end $$;
