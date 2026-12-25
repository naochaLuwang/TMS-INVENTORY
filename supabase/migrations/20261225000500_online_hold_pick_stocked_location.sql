-- Fix online_reserve_hold_core so that when p_location_id is null it picks
-- the first online-fulfillment-enabled location that actually has enough
-- sellable non-expired stock for all requested lines (still preferring
-- warehouses first), instead of blindly picking the first warehouse even when
-- stock is held at another online-enabled branch.

create or replace function public.online_reserve_hold_core(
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

  if p_location_id is null then
    -- Pick the first enabled location that can fulfill all requested lines
    -- (preferring warehouses first), or fall back to the first enabled location.
    select l.* into v_loc
    from public.locations l
    where l.is_active = true
      and l.is_system = false
      and l.online_fulfillment_enabled = true
      and not exists (
        select 1
        from jsonb_each_text(v_needs) as n(k, v)
        where coalesce((
          select sum(ib.on_hand_qty - ib.reserved_qty)
          from public.inventory_balances ib
          left join public.product_batches pb on pb.id = ib.batch_id
          where ib.variant_id = n.k::uuid
            and ib.location_id = l.id
            and ib.classification = 'sellable'
            and (ib.on_hand_qty - ib.reserved_qty) > 0
            and (pb.expiry_date is null or pb.expiry_date >= v_today_ist)
        ), 0) < n.v::integer
      )
    order by (l.type = 'warehouse') desc, l.created_at asc
    limit 1;

    if not found then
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
  end if;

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

revoke all on function public.online_reserve_hold_core(text, jsonb, uuid, integer, text)
  from public, anon, authenticated;
grant execute on function public.online_reserve_hold_core(text, jsonb, uuid, integer, text)
  to service_role;
