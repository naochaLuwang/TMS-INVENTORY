-- Phase 1.2 — atomic stock RPCs (opening balance, receipt, adjustment,
-- reservation/release) with idempotency, locking and guards.

create or replace function app.assert_stock_permission(
  p_permission text,
  p_location_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_loc public.locations%rowtype;
begin
  if not app.is_active_user() then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if not app.has_permission(p_permission) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if not app.has_location_access(p_location_id) then
    raise exception 'LOCATION_FORBIDDEN' using errcode = 'P0001';
  end if;

  select * into v_loc from public.locations where id = p_location_id;
  if not found or not v_loc.is_active then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_loc.inventory_frozen then
    raise exception 'LOCATION_FROZEN' using errcode = 'P0001';
  end if;
end;
$$;

create or replace function app.assert_stock_line(
  p_variant_id uuid,
  p_location_id uuid,
  p_batch_id uuid,
  p_bin_id uuid,
  p_classification text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_track_batches boolean;
  v_track_expiry boolean;
  v_batch public.product_batches%rowtype;
  v_bin public.storage_bins%rowtype;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if p_classification not in (
    'sellable', 'tester', 'gwp', 'sample', 'damaged', 'expired', 'quarantined'
  ) then
    raise exception 'VALIDATION_FAILED: unknown classification' using errcode = 'P0001';
  end if;

  select p.track_batches, p.track_expiry
  into v_track_batches, v_track_expiry
  from public.product_variants v
  join public.products p on p.id = v.product_id
  where v.id = p_variant_id;

  if not found then
    raise exception 'NOT_FOUND: variant' using errcode = 'P0001';
  end if;

  if v_track_batches and p_batch_id is null then
    raise exception 'BATCH_REQUIRED' using errcode = 'P0001';
  end if;

  if p_batch_id is not null then
    select * into v_batch from public.product_batches where id = p_batch_id;
    if not found or v_batch.variant_id <> p_variant_id then
      raise exception 'NOT_FOUND: batch' using errcode = 'P0001';
    end if;
    if v_track_expiry and v_batch.expiry_date is null then
      raise exception 'INVALID_BATCH: expiry required' using errcode = 'P0001';
    end if;
    if p_classification = 'sellable'
       and v_batch.expiry_date is not null
       and v_batch.expiry_date < v_today then
      raise exception 'BATCH_EXPIRED' using errcode = 'P0001';
    end if;
  end if;

  if p_bin_id is not null then
    select * into v_bin from public.storage_bins where id = p_bin_id;
    if not found or v_bin.location_id <> p_location_id then
      raise exception 'NOT_FOUND: bin' using errcode = 'P0001';
    end if;
  end if;
end;
$$;

create or replace function app.ensure_balance(
  p_variant_id uuid,
  p_location_id uuid,
  p_batch_id uuid,
  p_bin_id uuid,
  p_classification text
)
returns public.inventory_balances
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_balance public.inventory_balances%rowtype;
begin
  insert into public.inventory_balances (
    variant_id, location_id, batch_id, bin_id, classification
  )
  values (
    p_variant_id, p_location_id, p_batch_id, p_bin_id, p_classification
  )
  on conflict (variant_id, location_id, batch_id, bin_id, classification)
  do nothing;

  select * into v_balance
  from public.inventory_balances
  where variant_id = p_variant_id
    and location_id = p_location_id
    and batch_id is not distinct from p_batch_id
    and bin_id is not distinct from p_bin_id
    and classification = p_classification
  for update;

  return v_balance;
end;
$$;

create or replace function app.apply_balance_delta(
  p_variant_id uuid,
  p_location_id uuid,
  p_batch_id uuid,
  p_bin_id uuid,
  p_classification text,
  p_delta integer,
  p_unit_cost numeric,
  p_movement_type text,
  p_group_id uuid,
  p_reference_type text,
  p_reference_id uuid,
  p_reference_no text,
  p_reason text
)
returns public.inventory_movements
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_balance public.inventory_balances%rowtype;
  v_movement public.inventory_movements%rowtype;
  v_new_on_hand integer;
  v_new_avg numeric(14, 4);
begin
  if p_delta = 0 then
    raise exception 'VALIDATION_FAILED: zero quantity' using errcode = 'P0001';
  end if;

  v_balance := app.ensure_balance(
    p_variant_id, p_location_id, p_batch_id, p_bin_id, p_classification
  );

  v_new_on_hand := v_balance.on_hand_qty + p_delta;
  if v_new_on_hand < 0 or v_new_on_hand < v_balance.reserved_qty then
    raise exception 'INSUFFICIENT_STOCK' using errcode = 'P0001';
  end if;

  if p_delta > 0 then
    v_new_avg := (
      (v_balance.on_hand_qty * v_balance.avg_unit_cost)
      + (p_delta * coalesce(p_unit_cost, v_balance.avg_unit_cost))
    ) / (v_balance.on_hand_qty + p_delta);
  else
    v_new_avg := v_balance.avg_unit_cost;
  end if;

  update public.inventory_balances
  set on_hand_qty = v_new_on_hand,
      avg_unit_cost = v_new_avg
  where id = v_balance.id;

  insert into public.inventory_movements (
    movement_group_id, movement_type, classification, signed_qty,
    variant_id, location_id, batch_id, bin_id, reference_type, reference_id,
    reference_no, actor_id, reason, unit_cost
  )
  values (
    p_group_id, p_movement_type, p_classification, p_delta,
    p_variant_id, p_location_id, p_batch_id, p_bin_id, p_reference_type,
    p_reference_id, p_reference_no, app.actor_id(), p_reason, p_unit_cost
  )
  returning * into v_movement;

  return v_movement;
end;
$$;

create or replace function public.post_opening_balance(
  p_location_id uuid,
  p_variant_id uuid,
  p_batch_id uuid,
  p_bin_id uuid,
  p_classification text,
  p_qty integer,
  p_unit_cost numeric,
  p_reference_no text,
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
  v_group uuid := gen_random_uuid();
  v_movement public.inventory_movements%rowtype;
  v_result jsonb;
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;
  if p_qty is null or p_qty <= 0 then
    raise exception 'VALIDATION_FAILED: qty must be positive' using errcode = 'P0001';
  end if;

  perform app.assert_stock_permission('inventory.opening_balance', p_location_id);

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'opening_balance',
    p_idempotency_key,
    jsonb_build_object(
      'location_id', p_location_id,
      'variant_id', p_variant_id,
      'batch_id', p_batch_id,
      'bin_id', p_bin_id,
      'classification', coalesce(p_classification, 'sellable'),
      'qty', p_qty,
      'unit_cost', p_unit_cost,
      'reference_no', p_reference_no
    )
  );

  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  perform app.assert_stock_line(
    p_variant_id, p_location_id, p_batch_id, p_bin_id,
    coalesce(p_classification, 'sellable')
  );

  v_movement := app.apply_balance_delta(
    p_variant_id, p_location_id, p_batch_id, p_bin_id,
    coalesce(p_classification, 'sellable'), p_qty, p_unit_cost,
    'opening_balance', v_group, 'opening_balance', null, p_reference_no, null
  );

  insert into public.audit_logs (
    actor_id, action, entity_type, entity_id, after, reason
  )
  values (
    app.actor_id(), 'opening_balance.posted', 'inventory_movement',
    v_movement.id,
    jsonb_build_object(
      'movement_group_id', v_group,
      'variant_id', p_variant_id,
      'location_id', p_location_id,
      'qty', p_qty
    ),
    'Opening balance'
  );

  v_result := jsonb_build_object(
    'movement_group_id', v_group,
    'movement_id', v_movement.id
  );
  perform app.complete_idempotent('opening_balance', p_idempotency_key, v_result);
  return v_result;
end;
$$;

create or replace function public.post_purchase_receipt(
  p_location_id uuid,
  p_lines jsonb,
  p_reference_no text,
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
  v_group uuid := gen_random_uuid();
  v_line record;
  v_count integer := 0;
  v_result jsonb;
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array'
     or jsonb_array_length(p_lines) = 0 then
    raise exception 'VALIDATION_FAILED: lines required' using errcode = 'P0001';
  end if;

  perform app.assert_stock_permission('inventory.receive', p_location_id);

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'purchase_receipt',
    p_idempotency_key,
    jsonb_build_object(
      'location_id', p_location_id,
      'lines', p_lines,
      'reference_no', p_reference_no
    )
  );

  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  for v_line in
    select *
    from jsonb_to_recordset(p_lines) as x(
      variant_id uuid,
      batch_id uuid,
      bin_id uuid,
      classification text,
      qty integer,
      unit_cost numeric
    )
    order by variant_id, batch_id nulls first, bin_id nulls first, classification
  loop
    if v_line.qty is null or v_line.qty <= 0 then
      raise exception 'VALIDATION_FAILED: qty must be positive' using errcode = 'P0001';
    end if;

    perform app.assert_stock_line(
      v_line.variant_id, p_location_id, v_line.batch_id, v_line.bin_id,
      coalesce(v_line.classification, 'sellable')
    );

    perform app.apply_balance_delta(
      v_line.variant_id, p_location_id, v_line.batch_id, v_line.bin_id,
      coalesce(v_line.classification, 'sellable'), v_line.qty, v_line.unit_cost,
      'purchase_receipt', v_group, 'purchase_receipt', null, p_reference_no, null
    );
    v_count := v_count + 1;
  end loop;

  insert into public.audit_logs (
    actor_id, action, entity_type, entity_id, after, reason
  )
  values (
    app.actor_id(), 'purchase_receipt.posted', 'inventory_movement', v_group,
    jsonb_build_object(
      'movement_group_id', v_group,
      'location_id', p_location_id,
      'line_count', v_count,
      'reference_no', p_reference_no
    ),
    null
  );

  v_result := jsonb_build_object(
    'movement_group_id', v_group,
    'line_count', v_count
  );
  perform app.complete_idempotent('purchase_receipt', p_idempotency_key, v_result);
  return v_result;
end;
$$;

create or replace function public.post_adjustment(
  p_location_id uuid,
  p_lines jsonb,
  p_reason text,
  p_reference_no text,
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
  v_group uuid := gen_random_uuid();
  v_line record;
  v_count integer := 0;
  v_result jsonb;
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;
  if p_reason is null or length(trim(p_reason)) = 0 then
    raise exception 'VALIDATION_FAILED: reason required' using errcode = 'P0001';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array'
     or jsonb_array_length(p_lines) = 0 then
    raise exception 'VALIDATION_FAILED: lines required' using errcode = 'P0001';
  end if;

  perform app.assert_stock_permission('inventory.adjust', p_location_id);

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'adjustment',
    p_idempotency_key,
    jsonb_build_object(
      'location_id', p_location_id,
      'lines', p_lines,
      'reason', p_reason,
      'reference_no', p_reference_no
    )
  );

  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  for v_line in
    select *
    from jsonb_to_recordset(p_lines) as x(
      variant_id uuid,
      batch_id uuid,
      bin_id uuid,
      classification text,
      qty_delta integer,
      unit_cost numeric
    )
    order by variant_id, batch_id nulls first, bin_id nulls first, classification
  loop
    if v_line.qty_delta is null or v_line.qty_delta = 0 then
      raise exception 'VALIDATION_FAILED: qty_delta required' using errcode = 'P0001';
    end if;

    perform app.assert_stock_line(
      v_line.variant_id, p_location_id, v_line.batch_id, v_line.bin_id,
      coalesce(v_line.classification, 'sellable')
    );

    perform app.apply_balance_delta(
      v_line.variant_id, p_location_id, v_line.batch_id, v_line.bin_id,
      coalesce(v_line.classification, 'sellable'), v_line.qty_delta,
      v_line.unit_cost, 'adjustment', v_group, 'adjustment', null,
      p_reference_no, p_reason
    );
    v_count := v_count + 1;
  end loop;

  insert into public.audit_logs (
    actor_id, action, entity_type, entity_id, after, reason
  )
  values (
    app.actor_id(), 'adjustment.posted', 'inventory_movement', v_group,
    jsonb_build_object(
      'movement_group_id', v_group,
      'location_id', p_location_id,
      'line_count', v_count,
      'reference_no', p_reference_no
    ),
    p_reason
  );

  v_result := jsonb_build_object(
    'movement_group_id', v_group,
    'line_count', v_count
  );
  perform app.complete_idempotent('adjustment', p_idempotency_key, v_result);
  return v_result;
end;
$$;

create or replace function public.reserve_stock(
  p_location_id uuid,
  p_variant_id uuid,
  p_batch_id uuid,
  p_qty integer,
  p_reference_type text,
  p_reference_id uuid,
  p_expires_at timestamptz,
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
  v_balance public.inventory_balances%rowtype;
  v_reservation public.stock_reservations%rowtype;
  v_result jsonb;
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;
  if p_qty is null or p_qty <= 0 then
    raise exception 'VALIDATION_FAILED: qty must be positive' using errcode = 'P0001';
  end if;

  perform app.assert_stock_permission('inventory.reserve', p_location_id);

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'reserve_stock',
    p_idempotency_key,
    jsonb_build_object(
      'location_id', p_location_id,
      'variant_id', p_variant_id,
      'batch_id', p_batch_id,
      'qty', p_qty,
      'reference_type', p_reference_type,
      'reference_id', p_reference_id,
      'expires_at', p_expires_at
    )
  );

  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  perform app.assert_stock_line(
    p_variant_id, p_location_id, p_batch_id, null, 'sellable'
  );

  v_balance := app.ensure_balance(
    p_variant_id, p_location_id, p_batch_id, null, 'sellable'
  );

  if v_balance.on_hand_qty - v_balance.reserved_qty < p_qty then
    raise exception 'INSUFFICIENT_STOCK' using errcode = 'P0001';
  end if;

  update public.inventory_balances
  set reserved_qty = reserved_qty + p_qty
  where id = v_balance.id;

  insert into public.stock_reservations (
    variant_id, location_id, batch_id, qty, reference_type, reference_id,
    status, expires_at, created_by
  )
  values (
    p_variant_id, p_location_id, p_batch_id, p_qty, p_reference_type,
    p_reference_id, 'active', p_expires_at, app.actor_id()
  )
  returning * into v_reservation;

  insert into public.audit_logs (
    actor_id, action, entity_type, entity_id, after
  )
  values (
    app.actor_id(), 'reservation.created', 'stock_reservation',
    v_reservation.id,
    jsonb_build_object(
      'variant_id', p_variant_id,
      'location_id', p_location_id,
      'qty', p_qty,
      'reference_type', p_reference_type,
      'reference_id', p_reference_id
    )
  );

  v_result := jsonb_build_object('reservation_id', v_reservation.id);
  perform app.complete_idempotent('reserve_stock', p_idempotency_key, v_result);
  return v_result;
end;
$$;

create or replace function public.release_reservation(
  p_reservation_id uuid,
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
  v_reservation public.stock_reservations%rowtype;
  v_balance public.inventory_balances%rowtype;
  v_result jsonb;
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;

  select * into v_reservation
  from public.stock_reservations
  where id = p_reservation_id
  for update;

  if not found then
    raise exception 'NOT_FOUND: reservation' using errcode = 'P0001';
  end if;

  perform app.assert_stock_permission('inventory.reserve', v_reservation.location_id);

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'release_reservation',
    p_idempotency_key,
    jsonb_build_object('reservation_id', p_reservation_id)
  );

  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  if v_reservation.status <> 'active' then
    raise exception 'INVALID_TRANSITION: reservation not active' using errcode = 'P0001';
  end if;

  v_balance := app.ensure_balance(
    v_reservation.variant_id, v_reservation.location_id,
    v_reservation.batch_id, null, 'sellable'
  );

  if v_balance.reserved_qty < v_reservation.qty then
    raise exception 'INVALID_STATE: reserved below reservation qty' using errcode = 'P0001';
  end if;

  update public.inventory_balances
  set reserved_qty = reserved_qty - v_reservation.qty
  where id = v_balance.id;

  update public.stock_reservations
  set status = 'released'
  where id = p_reservation_id;

  insert into public.audit_logs (
    actor_id, action, entity_type, entity_id, after
  )
  values (
    app.actor_id(), 'reservation.released', 'stock_reservation',
    p_reservation_id,
    jsonb_build_object('qty', v_reservation.qty)
  );

  v_result := jsonb_build_object('reservation_id', p_reservation_id, 'status', 'released');
  perform app.complete_idempotent('release_reservation', p_idempotency_key, v_result);
  return v_result;
end;
$$;

revoke all on function public.post_opening_balance(uuid, uuid, uuid, uuid, text, integer, numeric, text, text) from public;
revoke all on function public.post_purchase_receipt(uuid, jsonb, text, text) from public;
revoke all on function public.post_adjustment(uuid, jsonb, text, text, text) from public;
revoke all on function public.reserve_stock(uuid, uuid, uuid, integer, text, uuid, timestamptz, text) from public;
revoke all on function public.release_reservation(uuid, text) from public;

grant execute on function public.post_opening_balance(uuid, uuid, uuid, uuid, text, integer, numeric, text, text) to authenticated;
grant execute on function public.post_purchase_receipt(uuid, jsonb, text, text) to authenticated;
grant execute on function public.post_adjustment(uuid, jsonb, text, text, text) to authenticated;
grant execute on function public.reserve_stock(uuid, uuid, uuid, integer, text, uuid, timestamptz, text) to authenticated;
grant execute on function public.release_reservation(uuid, text) to authenticated;
