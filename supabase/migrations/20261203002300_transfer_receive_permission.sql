-- Phase 3.9: destination receivers handle transfer receipt and short closure.
--
-- Receiving only needs inventory.receive at the destination. Closing short and
-- resolving a discrepancy need either that or inventory.transfer at the source,
-- so a single-location branch account can finish the receiving workflow without
-- access to the source location.

create or replace function app.assert_transfer_receive_permission(
  p_source_id uuid,
  p_destination_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_destination_ok boolean := app.has_permission('inventory.receive')
    and app.has_location_access(p_destination_id);
  v_source_ok boolean := app.has_permission('inventory.transfer')
    and app.has_location_access(p_source_id);
  v_loc public.locations%rowtype;
begin
  if not app.is_active_user() then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if not (v_destination_ok or v_source_ok) then
    if not app.has_permission('inventory.receive')
       and not app.has_permission('inventory.transfer') then
      raise exception 'FORBIDDEN' using errcode = 'P0001';
    end if;
    raise exception 'LOCATION_FORBIDDEN' using errcode = 'P0001';
  end if;

  select * into v_loc
  from public.locations
  where id = case when v_destination_ok then p_destination_id else p_source_id end;
  if not found or not v_loc.is_active then
    raise exception 'NOT_FOUND' using errcode = 'P0001';
  end if;
  if v_loc.inventory_frozen then
    raise exception 'LOCATION_FROZEN' using errcode = 'P0001';
  end if;
end;
$$;

revoke all on function app.assert_transfer_receive_permission(uuid, uuid)
  from public, anon, authenticated;

create or replace function public.receive_transfer(
  p_payload jsonb,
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
  v_transfer_id uuid := (p_payload ->> 'transfer_id')::uuid;
  v_lines jsonb := p_payload -> 'lines';
  v_transfer public.stock_transfers%rowtype;
  v_item public.stock_transfer_items%rowtype;
  v_line record;
  v_transit uuid;
  v_group uuid := gen_random_uuid();
  v_receipt_id uuid;
  v_receipt_no text;
  v_complete boolean;
  v_status text;
  v_count integer := 0;
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;
  if v_lines is null or jsonb_typeof(v_lines) <> 'array' or jsonb_array_length(v_lines) = 0 then
    raise exception 'VALIDATION_FAILED: lines required' using errcode = 'P0001';
  end if;

  select * into v_transfer from public.stock_transfers where id = v_transfer_id for update;
  if not found then
    raise exception 'NOT_FOUND: transfer' using errcode = 'P0001';
  end if;

  perform app.assert_stock_permission('inventory.receive', v_transfer.destination_location_id);

  select state, result into v_state, v_existing
  from app.begin_idempotent('receive_transfer', p_idempotency_key, p_payload);
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  if v_transfer.status not in ('in_transit', 'partially_received') then
    raise exception 'INVALID_TRANSITION: transfer not in transit' using errcode = 'P0001';
  end if;

  v_transit := app.transit_location_id();
  if v_transit is null then
    raise exception 'NOT_FOUND: in-transit location' using errcode = 'P0001';
  end if;

  v_receipt_no := app.next_doc_no('TRN');
  insert into public.transfer_receipts (
    transfer_id, receipt_no, received_by, notes
  ) values (
    v_transfer_id, v_receipt_no, app.actor_id(), nullif(p_payload ->> 'notes', '')
  )
  returning id into v_receipt_id;

  for v_line in
    select * from jsonb_to_recordset(v_lines) as x(
      item_id uuid, received_qty integer, damaged_qty integer
    )
    order by item_id
  loop
    if coalesce(v_line.received_qty, 0) < 0 or coalesce(v_line.damaged_qty, 0) < 0
       or coalesce(v_line.received_qty, 0) + coalesce(v_line.damaged_qty, 0) = 0 then
      raise exception 'VALIDATION_FAILED: received or damaged qty required' using errcode = 'P0001';
    end if;

    select * into v_item from public.stock_transfer_items
    where id = v_line.item_id for update;
    if not found or v_item.transfer_id <> v_transfer_id then
      raise exception 'NOT_FOUND: transfer line' using errcode = 'P0001';
    end if;
    if v_item.dispatched_qty = 0 then
      raise exception 'INVALID_STATE: line not dispatched' using errcode = 'P0001';
    end if;

    if v_item.received_qty + v_item.damaged_qty
       + coalesce(v_line.received_qty, 0) + coalesce(v_line.damaged_qty, 0)
       > v_item.dispatched_qty then
      raise exception 'OVERRECEIPT: exceeds dispatched quantity' using errcode = 'P0001';
    end if;

    if coalesce(v_line.received_qty, 0) > 0 then
      perform app.apply_balance_delta(
        v_item.variant_id, v_transit, v_item.batch_id, null, 'sellable',
        -v_line.received_qty, v_item.unit_cost, 'transfer_receipt', v_group,
        'stock_transfer', v_transfer.id, v_transfer.transfer_no, null,
        v_transfer.source_location_id, v_transfer.destination_location_id
      );
      perform app.apply_balance_delta(
        v_item.variant_id, v_transfer.destination_location_id, v_item.batch_id, null,
        'sellable', v_line.received_qty, v_item.unit_cost, 'transfer_receipt', v_group,
        'stock_transfer', v_transfer.id, v_transfer.transfer_no, null,
        v_transfer.source_location_id, v_transfer.destination_location_id
      );
    end if;

    if coalesce(v_line.damaged_qty, 0) > 0 then
      perform app.apply_balance_delta(
        v_item.variant_id, v_transit, v_item.batch_id, null, 'sellable',
        -v_line.damaged_qty, v_item.unit_cost, 'transfer_receipt', v_group,
        'stock_transfer', v_transfer.id, v_transfer.transfer_no, 'Damaged in transit',
        v_transfer.source_location_id, v_transfer.destination_location_id
      );
      perform app.apply_balance_delta(
        v_item.variant_id, v_transfer.destination_location_id, v_item.batch_id, null,
        'damaged', v_line.damaged_qty, v_item.unit_cost, 'transfer_receipt', v_group,
        'stock_transfer', v_transfer.id, v_transfer.transfer_no, 'Damaged in transit',
        v_transfer.source_location_id, v_transfer.destination_location_id
      );
    end if;

    insert into public.transfer_receipt_items (
      receipt_id, transfer_item_id, received_qty, damaged_qty
    ) values (
      v_receipt_id, v_item.id, coalesce(v_line.received_qty, 0), coalesce(v_line.damaged_qty, 0)
    );

    update public.stock_transfer_items
    set received_qty = received_qty + coalesce(v_line.received_qty, 0),
        damaged_qty = damaged_qty + coalesce(v_line.damaged_qty, 0)
    where id = v_item.id;

    v_count := v_count + 1;
  end loop;

  select bool_and(received_qty + damaged_qty >= dispatched_qty)
  into v_complete
  from public.stock_transfer_items where transfer_id = v_transfer_id;

  v_status := case when v_complete then 'received' else 'partially_received' end;

  update public.stock_transfers
  set status = v_status,
      received_at = case when v_complete then now() else received_at end
  where id = v_transfer_id;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after)
  values (
    app.actor_id(), 'transfer.received', 'stock_transfer', v_transfer_id,
    jsonb_build_object(
      'transfer_no', v_transfer.transfer_no, 'receipt_no', v_receipt_no,
      'movement_group_id', v_group, 'line_count', v_count, 'status', v_status
    )
  );

  v_existing := jsonb_build_object(
    'transfer_id', v_transfer_id, 'receipt_id', v_receipt_id,
    'receipt_no', v_receipt_no, 'status', v_status,
    'movement_group_id', v_group
  );
  perform app.complete_idempotent('receive_transfer', p_idempotency_key, v_existing);
  return v_existing;
end;
$$;

create or replace function public.close_transfer(
  p_payload jsonb,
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
  v_transfer_id uuid := (p_payload ->> 'transfer_id')::uuid;
  v_reason text := p_payload ->> 'reason';
  v_transfer public.stock_transfers%rowtype;
  v_item public.stock_transfer_items%rowtype;
  v_transit uuid;
  v_group uuid := gen_random_uuid();
  v_residual integer;
  v_count integer := 0;
  v_total integer := 0;
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;
  if v_reason is null or length(trim(v_reason)) = 0 then
    raise exception 'VALIDATION_FAILED: reason required' using errcode = 'P0001';
  end if;

  select * into v_transfer from public.stock_transfers where id = v_transfer_id for update;
  if not found then
    raise exception 'NOT_FOUND: transfer' using errcode = 'P0001';
  end if;

  perform app.assert_transfer_receive_permission(v_transfer.source_location_id, v_transfer.destination_location_id);

  select state, result into v_state, v_existing
  from app.begin_idempotent('close_transfer', p_idempotency_key, p_payload);
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  if v_transfer.status not in ('in_transit', 'partially_received') then
    raise exception 'INVALID_TRANSITION: transfer not open' using errcode = 'P0001';
  end if;

  v_transit := app.transit_location_id();
  if v_transit is null then
    raise exception 'NOT_FOUND: in-transit location' using errcode = 'P0001';
  end if;

  for v_item in
    select * from public.stock_transfer_items
    where transfer_id = v_transfer_id and dispatched_qty > 0
    order by variant_id, batch_id nulls first
    for update
  loop
    v_residual := v_item.dispatched_qty - v_item.received_qty - v_item.damaged_qty
                  - v_item.returned_qty;
    if v_residual > 0 then
      perform app.apply_balance_delta(
        v_item.variant_id, v_transit, v_item.batch_id, null, 'sellable',
        -v_residual, v_item.unit_cost, 'transfer_reject', v_group,
        'stock_transfer', v_transfer.id, v_transfer.transfer_no, v_reason,
        v_transfer.source_location_id, v_transfer.destination_location_id
      );
      perform app.apply_balance_delta(
        v_item.variant_id, v_transfer.source_location_id, v_item.batch_id, null,
        'sellable', v_residual, v_item.unit_cost, 'transfer_reject', v_group,
        'stock_transfer', v_transfer.id, v_transfer.transfer_no, v_reason,
        v_transfer.source_location_id, v_transfer.destination_location_id
      );

      insert into public.transfer_discrepancies (
        transfer_id, transfer_item_id, qty, reason, status
      ) values (
        v_transfer_id, v_item.id, v_residual, v_reason, 'open'
      );

      update public.stock_transfer_items
      set returned_qty = returned_qty + v_residual
      where id = v_item.id;

      v_total := v_total + v_residual;
      v_count := v_count + 1;
    end if;
  end loop;

  update public.stock_transfers
  set status = 'closed', received_at = coalesce(received_at, now())
  where id = v_transfer_id;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after, reason)
  values (
    app.actor_id(), 'transfer.closed', 'stock_transfer', v_transfer_id,
    jsonb_build_object(
      'transfer_no', v_transfer.transfer_no, 'movement_group_id', v_group,
      'discrepancy_lines', v_count, 'returned_qty', v_total
    ),
    v_reason
  );

  v_existing := jsonb_build_object(
    'transfer_id', v_transfer_id, 'movement_group_id', v_group,
    'discrepancy_lines', v_count, 'returned_qty', v_total
  );
  perform app.complete_idempotent('close_transfer', p_idempotency_key, v_existing);
  return v_existing;
end;
$$;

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

  perform app.assert_transfer_receive_permission(v_transfer.source_location_id, v_transfer.destination_location_id);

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

-- Replacing a function keeps its existing ACL; re-assert the closed grants.
revoke all on function public.receive_transfer(jsonb, text) from public;
revoke all on function public.close_transfer(jsonb, text) from public;
revoke all on function public.resolve_transfer_discrepancy(uuid, text, text) from public;
grant execute on function public.receive_transfer(jsonb, text) to authenticated;
grant execute on function public.close_transfer(jsonb, text) to authenticated;
grant execute on function public.resolve_transfer_discrepancy(uuid, text, text) to authenticated;
