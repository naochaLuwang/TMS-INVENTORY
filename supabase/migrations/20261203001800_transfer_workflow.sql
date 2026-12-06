-- Phase 3 extras: approval/picking/packed workflow stages and discrepancy resolution.
-- Lifecycle: draft → requested (submit) → approved (approve) → picking (reserve)
-- → packed (pack) → in_transit (dispatch) → partially_received/received → closed.
-- Reject moves requested → cancelled. Cancel releases reservations up to picking.

alter table public.stock_transfers
  drop constraint stock_transfers_status_check;

alter table public.stock_transfers
  add constraint stock_transfers_status_check check (
    status in (
      'draft', 'requested', 'approved', 'picking', 'packed', 'reserved',
      'in_transit', 'partially_received', 'received', 'closed', 'cancelled'
    )
  );

-- ---------------------------------------------------------------------------
-- transition_transfer: submit / approve / reject / pack.
-- ---------------------------------------------------------------------------

create or replace function public.transition_transfer(
  p_transfer_id uuid,
  p_action text,
  p_reason text,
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
  v_transfer public.stock_transfers%rowtype;
  v_to text;
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;
  if p_action not in ('submit', 'approve', 'reject', 'pack') then
    raise exception 'VALIDATION_FAILED: unknown transition' using errcode = 'P0001';
  end if;
  if p_action = 'reject' and (p_reason is null or length(trim(p_reason)) = 0) then
    raise exception 'VALIDATION_FAILED: reason required' using errcode = 'P0001';
  end if;

  select * into v_transfer from public.stock_transfers where id = p_transfer_id for update;
  if not found then
    raise exception 'NOT_FOUND: transfer' using errcode = 'P0001';
  end if;

  perform app.assert_stock_permission('inventory.transfer', v_transfer.source_location_id);

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'transition_transfer', p_idempotency_key,
    jsonb_build_object('transfer_id', p_transfer_id, 'action', p_action, 'reason', p_reason)
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  if p_action = 'submit' then
    if v_transfer.status <> 'draft' then
      raise exception 'INVALID_TRANSITION: transfer not draft' using errcode = 'P0001';
    end if;
    v_to := 'requested';
  elsif p_action = 'approve' then
    if v_transfer.status <> 'requested' then
      raise exception 'INVALID_TRANSITION: transfer not requested' using errcode = 'P0001';
    end if;
    v_to := 'approved';
  elsif p_action = 'reject' then
    if v_transfer.status <> 'requested' then
      raise exception 'INVALID_TRANSITION: transfer not requested' using errcode = 'P0001';
    end if;
    v_to := 'cancelled';
  else
    if v_transfer.status <> 'picking' then
      raise exception 'INVALID_TRANSITION: transfer not picking' using errcode = 'P0001';
    end if;
    v_to := 'packed';
  end if;

  update public.stock_transfers set status = v_to where id = p_transfer_id;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after, reason)
  values (
    app.actor_id(), 'transfer.' || p_action, 'stock_transfer', p_transfer_id,
    jsonb_build_object('transfer_no', v_transfer.transfer_no, 'status', v_to),
    p_reason
  );

  v_existing := jsonb_build_object('transfer_id', p_transfer_id, 'status', v_to);
  perform app.complete_idempotent('transition_transfer', p_idempotency_key, v_existing);
  return v_existing;
end;
$$;

-- ---------------------------------------------------------------------------
-- reserve_transfer now requires 'approved' and moves to 'picking'.
-- ---------------------------------------------------------------------------

create or replace function public.reserve_transfer(
  p_transfer_id uuid,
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
  v_transfer public.stock_transfers%rowtype;
  v_item record;
  v_balance public.inventory_balances%rowtype;
  v_count integer := 0;
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;

  select * into v_transfer from public.stock_transfers where id = p_transfer_id for update;
  if not found then
    raise exception 'NOT_FOUND: transfer' using errcode = 'P0001';
  end if;

  perform app.assert_stock_permission('inventory.transfer', v_transfer.source_location_id);
  perform app.assert_stock_permission('inventory.transfer', v_transfer.destination_location_id);

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'reserve_transfer', p_idempotency_key, jsonb_build_object('transfer_id', p_transfer_id)
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  if v_transfer.status <> 'approved' then
    raise exception 'INVALID_TRANSITION: transfer not approved' using errcode = 'P0001';
  end if;

  for v_item in
    select * from public.stock_transfer_items
    where transfer_id = p_transfer_id order by variant_id, batch_id nulls first
  loop
    v_balance := app.ensure_balance(
      v_item.variant_id, v_transfer.source_location_id, v_item.batch_id, null, 'sellable'
    );
    if v_balance.on_hand_qty - v_balance.reserved_qty < v_item.requested_qty then
      raise exception 'INSUFFICIENT_STOCK' using errcode = 'P0001';
    end if;

    update public.inventory_balances
    set reserved_qty = reserved_qty + v_item.requested_qty
    where id = v_balance.id;

    insert into public.stock_reservations (
      variant_id, location_id, batch_id, qty, reference_type, reference_id,
      status, created_by
    ) values (
      v_item.variant_id, v_transfer.source_location_id, v_item.batch_id,
      v_item.requested_qty, 'stock_transfer', v_transfer.id, 'active', app.actor_id()
    );
    v_count := v_count + 1;
  end loop;

  update public.stock_transfers set status = 'picking' where id = p_transfer_id;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after)
  values (
    app.actor_id(), 'transfer.reserved', 'stock_transfer', p_transfer_id,
    jsonb_build_object('transfer_no', v_transfer.transfer_no, 'line_count', v_count)
  );

  v_existing := jsonb_build_object('transfer_id', p_transfer_id, 'line_count', v_count);
  perform app.complete_idempotent('reserve_transfer', p_idempotency_key, v_existing);
  return v_existing;
end;
$$;

-- ---------------------------------------------------------------------------
-- dispatch_transfer now requires 'packed'.
-- ---------------------------------------------------------------------------

create or replace function public.dispatch_transfer(
  p_transfer_id uuid,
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
  v_transfer public.stock_transfers%rowtype;
  v_item record;
  v_reservation public.stock_reservations%rowtype;
  v_balance public.inventory_balances%rowtype;
  v_transit uuid;
  v_group uuid := gen_random_uuid();
  v_count integer := 0;
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;

  select * into v_transfer from public.stock_transfers where id = p_transfer_id for update;
  if not found then
    raise exception 'NOT_FOUND: transfer' using errcode = 'P0001';
  end if;

  perform app.assert_stock_permission('inventory.transfer', v_transfer.source_location_id);
  perform app.assert_stock_permission('inventory.transfer', v_transfer.destination_location_id);

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'dispatch_transfer', p_idempotency_key, jsonb_build_object('transfer_id', p_transfer_id)
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  if v_transfer.status <> 'packed' then
    raise exception 'INVALID_TRANSITION: transfer not packed' using errcode = 'P0001';
  end if;

  v_transit := app.transit_location_id();
  if v_transit is null then
    raise exception 'NOT_FOUND: in-transit location' using errcode = 'P0001';
  end if;

  for v_item in
    select * from public.stock_transfer_items
    where transfer_id = p_transfer_id order by variant_id, batch_id nulls first
  loop
    v_balance := app.ensure_balance(
      v_item.variant_id, v_transfer.source_location_id, v_item.batch_id, null, 'sellable'
    );

    select * into v_reservation from public.stock_reservations
    where reference_type = 'stock_transfer'
      and reference_id = p_transfer_id
      and variant_id = v_item.variant_id
      and location_id = v_transfer.source_location_id
      and batch_id is not distinct from v_item.batch_id
      and status = 'active'
    for update;
    if not found then
      raise exception 'INVALID_STATE: reservation missing' using errcode = 'P0001';
    end if;
    if v_balance.reserved_qty < v_item.requested_qty then
      raise exception 'INVALID_STATE: reserved below line qty' using errcode = 'P0001';
    end if;

    update public.inventory_balances
    set reserved_qty = reserved_qty - v_item.requested_qty
    where id = v_balance.id;

    update public.stock_reservations
    set status = 'consumed'
    where id = v_reservation.id;

    perform app.apply_balance_delta(
      v_item.variant_id, v_transfer.source_location_id, v_item.batch_id, null,
      'sellable', -v_item.requested_qty, v_balance.avg_unit_cost, 'transfer_dispatch',
      v_group, 'stock_transfer', v_transfer.id, v_transfer.transfer_no,
      v_transfer.reason, v_transfer.source_location_id, v_transfer.destination_location_id
    );
    perform app.apply_balance_delta(
      v_item.variant_id, v_transit, v_item.batch_id, null,
      'sellable', v_item.requested_qty, v_balance.avg_unit_cost, 'transfer_dispatch',
      v_group, 'stock_transfer', v_transfer.id, v_transfer.transfer_no,
      v_transfer.reason, v_transfer.source_location_id, v_transfer.destination_location_id
    );

    update public.stock_transfer_items
    set dispatched_qty = v_item.requested_qty, unit_cost = v_balance.avg_unit_cost
    where id = v_item.id;

    v_count := v_count + 1;
  end loop;

  update public.stock_transfers
  set status = 'in_transit', dispatched_at = now()
  where id = p_transfer_id;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after)
  values (
    app.actor_id(), 'transfer.dispatched', 'stock_transfer', p_transfer_id,
    jsonb_build_object(
      'transfer_no', v_transfer.transfer_no, 'movement_group_id', v_group,
      'line_count', v_count
    )
  );

  v_existing := jsonb_build_object(
    'transfer_id', p_transfer_id, 'movement_group_id', v_group, 'line_count', v_count
  );
  perform app.complete_idempotent('dispatch_transfer', p_idempotency_key, v_existing);
  return v_existing;
end;
$$;

-- ---------------------------------------------------------------------------
-- cancel_transfer: allowed up to 'picking'; releases active reservations.
-- ---------------------------------------------------------------------------

create or replace function public.cancel_transfer(
  p_transfer_id uuid,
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
  v_transfer public.stock_transfers%rowtype;
  v_res public.stock_reservations%rowtype;
  v_balance public.inventory_balances%rowtype;
  v_count integer := 0;
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;

  select * into v_transfer from public.stock_transfers where id = p_transfer_id for update;
  if not found then
    raise exception 'NOT_FOUND: transfer' using errcode = 'P0001';
  end if;

  perform app.assert_stock_permission('inventory.transfer', v_transfer.source_location_id);

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'cancel_transfer', p_idempotency_key, jsonb_build_object('transfer_id', p_transfer_id)
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  if v_transfer.status not in ('draft', 'requested', 'approved', 'picking') then
    raise exception 'INVALID_TRANSITION: transfer cannot be cancelled' using errcode = 'P0001';
  end if;

  for v_res in
    select * from public.stock_reservations
    where reference_type = 'stock_transfer'
      and reference_id = p_transfer_id
      and status = 'active'
    for update
  loop
    v_balance := app.ensure_balance(
      v_res.variant_id, v_res.location_id, v_res.batch_id, null, 'sellable'
    );
    update public.inventory_balances
    set reserved_qty = reserved_qty - v_res.qty
    where id = v_balance.id;
    update public.stock_reservations set status = 'released' where id = v_res.id;
    v_count := v_count + 1;
  end loop;

  update public.stock_transfers set status = 'cancelled' where id = p_transfer_id;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after)
  values (
    app.actor_id(), 'transfer.cancelled', 'stock_transfer', p_transfer_id,
    jsonb_build_object('transfer_no', v_transfer.transfer_no, 'released', v_count)
  );

  v_existing := jsonb_build_object('transfer_id', p_transfer_id, 'released', v_count);
  perform app.complete_idempotent('cancel_transfer', p_idempotency_key, v_existing);
  return v_existing;
end;
$$;

-- ---------------------------------------------------------------------------
-- resolve_transfer_discrepancy: close an open discrepancy with a reason.
-- ---------------------------------------------------------------------------

create or replace function public.resolve_transfer_discrepancy(
  p_discrepancy_id uuid,
  p_reason text,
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
  v_discrepancy public.transfer_discrepancies%rowtype;
  v_transfer public.stock_transfers%rowtype;
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;
  if p_reason is null or length(trim(p_reason)) = 0 then
    raise exception 'VALIDATION_FAILED: resolution reason required' using errcode = 'P0001';
  end if;

  select * into v_discrepancy from public.transfer_discrepancies
  where id = p_discrepancy_id for update;
  if not found then
    raise exception 'NOT_FOUND: discrepancy' using errcode = 'P0001';
  end if;

  select * into v_transfer from public.stock_transfers where id = v_discrepancy.transfer_id;
  perform app.assert_stock_permission('inventory.transfer', v_transfer.source_location_id);
  perform app.assert_stock_permission('inventory.transfer', v_transfer.destination_location_id);

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'resolve_transfer_discrepancy', p_idempotency_key,
    jsonb_build_object('discrepancy_id', p_discrepancy_id, 'reason', p_reason)
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  if v_discrepancy.status <> 'open' then
    raise exception 'INVALID_TRANSITION: discrepancy not open' using errcode = 'P0001';
  end if;

  update public.transfer_discrepancies
  set status = 'resolved', resolved_at = now(), resolved_by = app.actor_id()
  where id = p_discrepancy_id;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after, reason)
  values (
    app.actor_id(), 'transfer.discrepancy_resolved', 'transfer_discrepancy',
    p_discrepancy_id,
    jsonb_build_object('transfer_id', v_transfer.id, 'qty', v_discrepancy.qty),
    p_reason
  );

  v_existing := jsonb_build_object('discrepancy_id', p_discrepancy_id, 'status', 'resolved');
  perform app.complete_idempotent('resolve_transfer_discrepancy', p_idempotency_key, v_existing);
  return v_existing;
end;
$$;

revoke all on function public.transition_transfer(uuid, text, text, text) from public;
revoke all on function public.resolve_transfer_discrepancy(uuid, text, text) from public;

grant execute on function public.transition_transfer(uuid, text, text, text) to authenticated;
grant execute on function public.resolve_transfer_discrepancy(uuid, text, text) to authenticated;