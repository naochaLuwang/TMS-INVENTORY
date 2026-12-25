-- Correct the online fulfilment RPCs written against non-existent
-- inventory_balances columns. The live schema (and every other stock
-- function) uses on_hand_qty / reserved_qty; these seven bodies still
-- referenced on_hand / reserved and fail at runtime with
-- "column ... does not exist", breaking reserve, dispatch, handover,
-- release and the website stock snapshot. Column references only —
-- behaviour, signatures and grants are unchanged.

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
  v_idem text := coalesce(nullif(btrim(coalesce(p_idempotency_key, '')), ''), 'delivery-reserve:' || coalesce(v_order_id, ''));
  v_loc public.locations%rowtype;
  v_fulfillment_id uuid := gen_random_uuid();
  v_today_ist date := (now() at time zone 'Asia/Kolkata')::date;
  v_line record;
  v_variant_id uuid;
  v_remaining integer;
  v_take integer;
  v_bal record;
begin
  if v_order_id is null then
    raise exception 'VALIDATION_FAILED: external_order_id required' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.online_delivery_fulfillments
    where external_order_id = v_order_id and status <> 'cancelled'
  ) then
    return jsonb_build_object(
      'external_order_id', v_order_id,
      'status', 'already_reserved'
    );
  end if;

  select * into v_loc
  from public.locations
  where is_active = true
    and is_system = false
    and online_fulfillment_enabled = true
  order by (type = 'warehouse') desc, created_at asc
  limit 1;

  if not found then
    raise exception 'NOT_FOUND: no active online fulfillment location' using errcode = 'P0001';
  end if;

  insert into public.online_delivery_fulfillments (
    id, external_order_id, location_id, status
  )
  values (v_fulfillment_id, v_order_id, v_loc.id, 'reserved')
  on conflict (external_order_id) do update
    set location_id = excluded.location_id,
        status = 'reserved'
  returning id into v_fulfillment_id;

  for v_line in
    select * from jsonb_to_recordset(coalesce(p_lines, '[]'::jsonb)) as x(
      external_variant_id text, barcode text, qty integer
    )
  loop
    if v_line.qty is null or v_line.qty <= 0 then
      continue;
    end if;

    v_variant_id := null;
    if nullif(btrim(coalesce(v_line.external_variant_id, '')), '') is not null then
      select m.variant_id into v_variant_id
      from public.external_product_mappings m
      where m.external_variant_id = btrim(v_line.external_variant_id)
      limit 1;
    end if;

    if v_variant_id is null and nullif(btrim(coalesce(v_line.barcode, '')), '') is not null then
      select pb.variant_id into v_variant_id
      from public.product_barcodes pb
      where upper(btrim(pb.barcode)) = upper(btrim(v_line.barcode))
      limit 1;
    end if;

    if v_variant_id is null then
      continue;
    end if;

    v_remaining := v_line.qty;

    for v_bal in
      select ib.id, ib.batch_id, (ib.on_hand_qty - ib.reserved_qty) as avail
      from public.inventory_balances ib
      left join public.product_batches pb on pb.id = ib.batch_id
      where ib.variant_id = v_variant_id
        and ib.location_id = v_loc.id
        and ib.classification = 'sellable'
        and (ib.on_hand_qty - ib.reserved_qty) > 0
        and (pb.expiry_date is null or pb.expiry_date >= v_today_ist)
      order by pb.expiry_date asc nulls last, ib.created_at asc, ib.id asc
      for update of ib
    loop
      exit when v_remaining <= 0;
      v_take := least(v_remaining, v_bal.avail);

      update public.inventory_balances
      set reserved_qty = reserved_qty + v_take
      where id = v_bal.id;

      insert into public.stock_reservations (
        variant_id, location_id, batch_id, qty,
        reference_type, reference_id, status
      )
      values (
        v_variant_id, v_loc.id, v_bal.batch_id, v_take,
        'online_delivery', v_fulfillment_id, 'active'
      );

      v_remaining := v_remaining - v_take;
    end loop;
  end loop;

  return jsonb_build_object(
    'fulfillment_id', v_fulfillment_id,
    'external_order_id', v_order_id,
    'location_id', v_loc.id,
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
  v_fulfillment public.online_delivery_fulfillments%rowtype;
  v_res record;
begin
  if v_order_id is null then
    raise exception 'VALIDATION_FAILED: external_order_id required' using errcode = 'P0001';
  end if;

  select * into v_fulfillment
  from public.online_delivery_fulfillments
  where external_order_id = v_order_id
  for update;

  if not found or v_fulfillment.status <> 'reserved' then
    return jsonb_build_object(
      'external_order_id', v_order_id,
      'status', coalesce(v_fulfillment.status, 'not_found')
    );
  end if;

  for v_res in
    select * from public.stock_reservations
    where reference_type = 'online_delivery'
      and reference_id = v_fulfillment.id
      and status = 'active'
    for update
  loop
    update public.inventory_balances
    set reserved_qty = greatest(0, reserved_qty - v_res.qty)
    where variant_id = v_res.variant_id
      and location_id = v_res.location_id
      and batch_id is not distinct from v_res.batch_id
      and classification = 'sellable';

    update public.stock_reservations
    set status = 'released'
    where id = v_res.id;
  end loop;

  update public.online_delivery_fulfillments
  set status = 'cancelled'
  where id = v_fulfillment.id;

  return jsonb_build_object(
    'fulfillment_id', v_fulfillment.id,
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
  v_fulfillment public.online_delivery_fulfillments%rowtype;
  v_res record;
  v_bal public.inventory_balances%rowtype;
begin
  if not app.is_active_user() or not app.has_permission('pos.sell') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select * into v_fulfillment
  from public.online_delivery_fulfillments
  where external_order_id = v_order_id
  for update;

  if not found then
    raise exception 'NOT_FOUND: delivery reservation not found' using errcode = 'P0001';
  end if;
  if v_fulfillment.status <> 'reserved' then
    raise exception 'INVALID_STATE: delivery is already %', v_fulfillment.status
      using errcode = 'P0001';
  end if;

  for v_res in
    select * from public.stock_reservations
    where reference_type = 'online_delivery'
      and reference_id = v_fulfillment.id
      and status = 'active'
    order by variant_id, batch_id nulls last
    for update
  loop
    select * into v_bal
    from public.inventory_balances
    where variant_id = v_res.variant_id
      and location_id = v_res.location_id
      and batch_id is not distinct from v_res.batch_id
      and classification = 'sellable'
    for update;

    if found and v_bal.on_hand_qty >= v_res.qty and v_bal.reserved_qty >= v_res.qty then
      update public.inventory_balances
      set on_hand_qty = on_hand_qty - v_res.qty,
          reserved_qty = reserved_qty - v_res.qty
      where id = v_bal.id;

      insert into public.inventory_movements (
        movement_type, classification, signed_qty,
        variant_id, location_id, batch_id,
        reference_type, reference_id, reference_no, actor_id, reason
      )
      values (
        'sale', 'sellable', -v_res.qty,
        v_res.variant_id, v_res.location_id, v_res.batch_id,
        'online_delivery', v_fulfillment.id, v_order_id, app.actor_id(),
        'Online delivery dispatch'
      );
    end if;

    update public.stock_reservations
    set status = 'consumed'
    where id = v_res.id;
  end loop;

  update public.online_delivery_fulfillments
  set status = 'dispatched'
  where id = v_fulfillment.id;

  return jsonb_build_object(
    'fulfillment_id', v_fulfillment.id,
    'external_order_id', v_order_id,
    'status', 'dispatched'
  );
end;
$$;

create or replace function public.get_online_stock_snapshot(
  p_variant_ids uuid[] default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
stable
as $$
declare
  v_today_ist date := (now() at time zone 'Asia/Kolkata')::date;
  v_result jsonb;
begin
  if not app.is_active_user() then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;

  with mapped as (
    select
      m.variant_id,
      m.external_variant_id
    from public.external_product_mappings m
    where p_variant_ids is null or m.variant_id = any(p_variant_ids)
  ),
  stock as (
    select
      ib.variant_id,
      coalesce(sum(greatest(0, ib.on_hand_qty - ib.reserved_qty)), 0)::integer as available_qty
    from public.inventory_balances ib
    join public.locations l on l.id = ib.location_id
    left join public.product_batches pb on pb.id = ib.batch_id
    where l.is_active = true
      and l.is_system = false
      and l.online_fulfillment_enabled = true
      and ib.classification = 'sellable'
      and (pb.expiry_date is null or pb.expiry_date >= v_today_ist)
      and (p_variant_ids is null or ib.variant_id = any(p_variant_ids))
    group by ib.variant_id
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'variant_id', mapped.variant_id,
        'external_variant_id', mapped.external_variant_id,
        'available_qty', coalesce(stock.available_qty, 0)
      )
    ),
    '[]'::jsonb
  )
  into v_result
  from mapped
  left join stock on stock.variant_id = mapped.variant_id;

  return v_result;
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
  v_idem text := coalesce(nullif(btrim(coalesce(p_idempotency_key, '')), ''), 'reserve:' || coalesce(v_order_id, ''));
  v_state text;
  v_existing jsonb;
  v_loc public.locations%rowtype;
  v_fulfillment_id uuid := gen_random_uuid();
  v_today_ist date := (now() at time zone 'Asia/Kolkata')::date;
  v_line record;
  v_variant_id uuid;
  v_remaining integer;
  v_take integer;
  v_bal record;
begin
  if not app.is_active_user() then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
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

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'reserve_online_pickup', v_idem,
    jsonb_build_object(
      'external_order_id', v_order_id,
      'location_id', p_location_id,
      'lines', p_lines
    )
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.online_pickup_fulfillments
    where external_order_id = v_order_id and status <> 'cancelled'
  ) then
    raise exception 'CONFLICT: pickup order already reserved' using errcode = 'P0001';
  end if;

  insert into public.online_pickup_fulfillments (
    id, external_order_id, location_id, status, payment_status, reserved_by
  )
  values (
    v_fulfillment_id, v_order_id, p_location_id, 'reserved',
    coalesce(nullif(btrim(p_payment_status), ''), 'pending'),
    app.actor_id()
  )
  on conflict (external_order_id) do update
    set location_id = excluded.location_id,
        status = 'reserved',
        payment_status = excluded.payment_status,
        reserved_by = excluded.reserved_by
  returning id into v_fulfillment_id;

  for v_line in
    select * from jsonb_to_recordset(coalesce(p_lines, '[]'::jsonb)) as x(
      barcode text, qty integer
    )
  loop
    if v_line.qty is null or v_line.qty <= 0 then
      raise exception 'VALIDATION_FAILED: invalid pickup qty' using errcode = 'P0001';
    end if;

    select pb.variant_id into v_variant_id
    from public.product_barcodes pb
    where upper(btrim(pb.barcode)) = upper(btrim(coalesce(v_line.barcode, '')))
    limit 1;

    if not found then
      raise exception 'NOT_FOUND: barcode % not found in TMS catalogue', coalesce(v_line.barcode, '')
        using errcode = 'P0001';
    end if;

    v_remaining := v_line.qty;

    for v_bal in
      select ib.id, ib.batch_id, (ib.on_hand_qty - ib.reserved_qty) as avail
      from public.inventory_balances ib
      left join public.product_batches pb on pb.id = ib.batch_id
      where ib.variant_id = v_variant_id
        and ib.location_id = p_location_id
        and ib.classification = 'sellable'
        and (ib.on_hand_qty - ib.reserved_qty) > 0
        and (pb.expiry_date is null or pb.expiry_date >= v_today_ist)
      order by pb.expiry_date asc nulls last, ib.created_at asc, ib.id asc
      for update of ib
    loop
      exit when v_remaining <= 0;
      v_take := least(v_remaining, v_bal.avail);

      update public.inventory_balances
      set reserved_qty = reserved_qty + v_take
      where id = v_bal.id;

      insert into public.stock_reservations (
        variant_id, location_id, batch_id, qty,
        reference_type, reference_id, status, created_by
      )
      values (
        v_variant_id, p_location_id, v_bal.batch_id, v_take,
        'online_pickup', v_fulfillment_id, 'active', app.actor_id()
      );

      v_remaining := v_remaining - v_take;
    end loop;

    if v_remaining > 0 then
      raise exception 'INSUFFICIENT_STOCK: not enough sellable stock for barcode % at %',
        v_line.barcode, v_loc.code
        using errcode = 'P0001';
    end if;
  end loop;

  v_existing := jsonb_build_object(
    'fulfillment_id', v_fulfillment_id,
    'external_order_id', v_order_id,
    'location_id', p_location_id,
    'status', 'reserved'
  );

  perform app.complete_idempotent('reserve_online_pickup', v_idem, v_existing);
  return v_existing;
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
  v_state text;
  v_existing jsonb;
  v_fulfillment public.online_pickup_fulfillments%rowtype;
  v_res record;
  v_bal public.inventory_balances%rowtype;
begin
  if not app.is_active_user() then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if not app.has_permission('pos.sell') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_order_id is null or p_location_id is null then
    raise exception 'VALIDATION_FAILED: order and location required' using errcode = 'P0001';
  end if;
  if not app.has_location_access(p_location_id) then
    raise exception 'LOCATION_FORBIDDEN' using errcode = 'P0001';
  end if;

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'handover_online_pickup', p_idempotency_key,
    jsonb_build_object(
      'external_order_id', v_order_id,
      'location_id', p_location_id,
      'collected_amount', coalesce(p_collected_amount, 0)
    )
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  select * into v_fulfillment
  from public.online_pickup_fulfillments
  where external_order_id = v_order_id
    and location_id = p_location_id
  for update;

  if not found then
    raise exception 'NOT_FOUND: pickup reservation not found at this branch' using errcode = 'P0001';
  end if;
  if v_fulfillment.status not in ('reserved', 'ready_for_pickup') then
    raise exception 'INVALID_STATE: pickup order is already %', v_fulfillment.status
      using errcode = 'P0001';
  end if;

  for v_res in
    select * from public.stock_reservations
    where reference_type = 'online_pickup'
      and reference_id = v_fulfillment.id
      and status = 'active'
    order by variant_id, batch_id nulls last
    for update
  loop
    select * into v_bal
    from public.inventory_balances
    where variant_id = v_res.variant_id
      and location_id = v_res.location_id
      and batch_id is not distinct from v_res.batch_id
      and classification = 'sellable'
    for update;

    if not found or v_bal.on_hand_qty < v_res.qty or v_bal.reserved_qty < v_res.qty then
      raise exception 'INSUFFICIENT_STOCK: reserved balance mismatch' using errcode = 'P0001';
    end if;

    update public.inventory_balances
    set on_hand_qty = on_hand_qty - v_res.qty,
        reserved_qty = reserved_qty - v_res.qty
    where id = v_bal.id;

    update public.stock_reservations
    set status = 'consumed'
    where id = v_res.id;

    insert into public.inventory_movements (
      movement_type, classification, signed_qty,
      variant_id, location_id, batch_id,
      reference_type, reference_id, reference_no, actor_id, reason
    )
    values (
      'sale', 'sellable', -v_res.qty,
      v_res.variant_id, v_res.location_id, v_res.batch_id,
      'online_pickup', v_fulfillment.id, v_order_id, app.actor_id(),
      'Online Click & Collect pickup handover'
    );
  end loop;

  update public.online_pickup_fulfillments
  set status = 'picked_up',
      payment_status = 'paid',
      collected_amount = coalesce(p_collected_amount, 0),
      collected_method = nullif(btrim(coalesce(p_collected_method, '')), ''),
      shift_id = p_shift_id,
      handed_over_by = app.actor_id()
  where id = v_fulfillment.id;

  v_existing := jsonb_build_object(
    'fulfillment_id', v_fulfillment.id,
    'external_order_id', v_order_id,
    'status', 'picked_up'
  );

  perform app.complete_idempotent('handover_online_pickup', p_idempotency_key, v_existing);
  return v_existing;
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
  v_state text;
  v_existing jsonb;
  v_fulfillment public.online_pickup_fulfillments%rowtype;
  v_res record;
begin
  if not app.is_active_user() then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if not (app.has_permission('pos.sell') or app.has_permission('pos.read')) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'release_online_pickup', p_idempotency_key,
    jsonb_build_object('external_order_id', v_order_id)
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  select * into v_fulfillment
  from public.online_pickup_fulfillments
  where external_order_id = v_order_id
  for update;

  if not found then
    raise exception 'NOT_FOUND: pickup reservation not found' using errcode = 'P0001';
  end if;
  if not app.has_location_access(v_fulfillment.location_id) then
    raise exception 'LOCATION_FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_fulfillment.status not in ('reserved', 'ready_for_pickup') then
    raise exception 'INVALID_STATE: cannot release % order', v_fulfillment.status
      using errcode = 'P0001';
  end if;

  for v_res in
    select * from public.stock_reservations
    where reference_type = 'online_pickup'
      and reference_id = v_fulfillment.id
      and status = 'active'
    for update
  loop
    update public.inventory_balances
    set reserved_qty = greatest(0, reserved_qty - v_res.qty)
    where variant_id = v_res.variant_id
      and location_id = v_res.location_id
      and batch_id is not distinct from v_res.batch_id
      and classification = 'sellable';

    update public.stock_reservations
    set status = 'released'
    where id = v_res.id;
  end loop;

  update public.online_pickup_fulfillments
  set status = 'cancelled'
  where id = v_fulfillment.id;

  v_existing := jsonb_build_object(
    'fulfillment_id', v_fulfillment.id,
    'external_order_id', v_order_id,
    'status', 'cancelled'
  );

  perform app.complete_idempotent('release_online_pickup', p_idempotency_key, v_existing);
  return v_existing;
end;
$$;

