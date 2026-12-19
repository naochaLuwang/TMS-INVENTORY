-- Phase 3.5 — role-based inter-branch transfer requests.
-- A branch employee can request stock from a branch/warehouse they do not control;
-- a manager who controls the source approves it and the normal reserve → pack →
-- dispatch → receive flow takes over. Requests and approvals move no stock.
--
-- Request lines are variant + quantity. request_transfer allocates them across the
-- source's eligible batches (FEFO) at creation so the existing reserve/dispatch/
-- receive path keeps one batch per line. The allocation is a snapshot: reserve
-- re-checks and fails cleanly if stock has moved since.

-- ---------------------------------------------------------------------------
-- Permissions and role grants
-- ---------------------------------------------------------------------------

insert into public.permissions (code, description) values
  ('transfer.request', 'Request stock from another location'),
  ('transfer.approve', 'Approve or reject transfer requests')
on conflict (code) do nothing;

-- owner / super_admin: both request and approve
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.code in ('transfer.request', 'transfer.approve')
where r.code in ('owner', 'super_admin')
on conflict do nothing;

-- transfer.request: anyone who can raise a request
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.code = 'transfer.request'
where r.code in (
  'branch_associate', 'branch_manager', 'warehouse_associate',
  'warehouse_manager', 'inventory_manager'
)
on conflict do nothing;

-- transfer.approve: managers only, and only at the source they control
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.code = 'transfer.approve'
where r.code in ('branch_manager', 'warehouse_manager', 'inventory_manager')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- list_network_locations: sources a requester may name (active branch/warehouse).
-- ---------------------------------------------------------------------------

create or replace function public.list_network_locations()
returns table (
  location_id uuid,
  code text,
  name text,
  type text
)
language plpgsql
security definer
set search_path = ''
stable
as $$
begin
  if not app.is_active_user() then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if not app.has_permission('transfer.request') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  return query
  select l.id, l.code, l.name, l.type
  from public.locations l
  where l.is_active
    and not l.is_system
    and l.type in ('branch', 'warehouse')
  order by l.code;
end;
$$;

-- ---------------------------------------------------------------------------
-- list_network_availability: aggregate sellable availability across the network.
-- Never returns unit cost, batch or actor data.
-- ---------------------------------------------------------------------------

create or replace function public.list_network_availability(
  p_query text,
  p_location_id uuid
)
returns table (
  location_id uuid,
  location_code text,
  location_name text,
  location_type text,
  variant_id uuid,
  sku text,
  product_name text,
  variant_name text,
  available integer
)
language plpgsql
security definer
set search_path = ''
stable
as $$
declare
  v_term text := nullif(lower(trim(coalesce(p_query, ''))), '');
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if not app.is_active_user() then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if not app.has_permission('transfer.request') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if p_location_id is not null and not exists (
    select 1 from public.locations l
    where l.id = p_location_id
      and l.is_active
      and not l.is_system
      and l.type in ('branch', 'warehouse')
  ) then
    raise exception 'NOT_FOUND: location' using errcode = 'P0001';
  end if;

  return query
  select
    l.id,
    l.code,
    l.name,
    l.type,
    v.id,
    v.sku,
    p.name,
    v.name,
    sum(b.on_hand_qty - b.reserved_qty)::integer
  from public.inventory_balances b
  join public.locations l on l.id = b.location_id
  join public.product_variants v on v.id = b.variant_id
  join public.products p on p.id = v.product_id
  left join public.product_batches pb on pb.id = b.batch_id
  where b.classification = 'sellable'
    and b.on_hand_qty > b.reserved_qty
    and v.status = 'active'
    and p.status = 'active'
    and l.is_active
    and not l.is_system
    and l.type in ('branch', 'warehouse')
    and (p_location_id is null or l.id = p_location_id)
    and (pb.expiry_date is null or pb.expiry_date >= v_today)
    and (
      v_term is null
      or v.sku ilike '%' || v_term || '%'
      or v.name ilike '%' || v_term || '%'
      or p.name ilike '%' || v_term || '%'
    )
  group by l.id, l.code, l.name, l.type, v.id, v.sku, p.name, v.name
  having sum(b.on_hand_qty - b.reserved_qty) > 0
  order by l.code, p.name, v.name
  limit 500;
end;
$$;

-- ---------------------------------------------------------------------------
-- request_transfer: a destination employee asks a source for stock.
-- Requires transfer.request + destination access. Source may be any active
-- branch/warehouse. Writes no balance or ledger rows.
-- ---------------------------------------------------------------------------

create or replace function public.request_transfer(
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
  v_source uuid := (p_payload ->> 'source_location_id')::uuid;
  v_destination uuid := (p_payload ->> 'destination_location_id')::uuid;
  v_reason text := nullif(trim(p_payload ->> 'reason'), '');
  v_lines jsonb := p_payload -> 'lines';
  v_transfer public.stock_transfers%rowtype;
  v_source_row public.locations%rowtype;
  v_destination_row public.locations%rowtype;
  v_line record;
  v_alloc record;
  v_track_batches boolean;
  v_remaining integer;
  v_take integer;
  v_no text;
  v_line_count integer := 0;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;
  if v_source is null or v_destination is null then
    raise exception 'VALIDATION_FAILED: source and destination required' using errcode = 'P0001';
  end if;
  if v_source = v_destination then
    raise exception 'VALIDATION_FAILED: source and destination must differ' using errcode = 'P0001';
  end if;
  if v_reason is null or length(v_reason) < 3 then
    raise exception 'VALIDATION_FAILED: reason required' using errcode = 'P0001';
  end if;
  if v_lines is null or jsonb_typeof(v_lines) <> 'array' or jsonb_array_length(v_lines) = 0 then
    raise exception 'VALIDATION_FAILED: lines required' using errcode = 'P0001';
  end if;

  if not app.is_active_user() then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if not app.has_permission('transfer.request') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if not app.has_location_access(v_destination) then
    raise exception 'LOCATION_FORBIDDEN' using errcode = 'P0001';
  end if;

  select * into v_source_row from public.locations where id = v_source;
  if not found or not v_source_row.is_active or v_source_row.is_system
     or v_source_row.type not in ('branch', 'warehouse') then
    raise exception 'VALIDATION_FAILED: invalid source location' using errcode = 'P0001';
  end if;

  select * into v_destination_row from public.locations where id = v_destination;
  if not found or not v_destination_row.is_active or v_destination_row.is_system
     or v_destination_row.type not in ('branch', 'warehouse') then
    raise exception 'VALIDATION_FAILED: invalid destination location' using errcode = 'P0001';
  end if;

  select state, result into v_state, v_existing
  from app.begin_idempotent('request_transfer', p_idempotency_key, p_payload);
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  if (
    select count(*) <> count(distinct x.variant_id)
    from jsonb_to_recordset(v_lines) as x(variant_id uuid, qty integer)
  ) then
    raise exception 'VALIDATION_FAILED: duplicate variant in request' using errcode = 'P0001';
  end if;

  v_no := app.next_doc_no('TRF');
  insert into public.stock_transfers (
    transfer_no, source_location_id, destination_location_id, status, reason, created_by
  ) values (
    v_no, v_source, v_destination, 'requested', v_reason, app.actor_id()
  )
  returning * into v_transfer;

  for v_line in
    select * from jsonb_to_recordset(v_lines) as x(variant_id uuid, qty integer)
    order by variant_id
  loop
    if v_line.qty is null or v_line.qty <= 0 then
      raise exception 'VALIDATION_FAILED: qty must be positive' using errcode = 'P0001';
    end if;

    select p.track_batches into v_track_batches
    from public.product_variants v
    join public.products p on p.id = v.product_id
    where v.id = v_line.variant_id
      and v.status = 'active'
      and p.status = 'active';
    if not found then
      raise exception 'NOT_FOUND: variant' using errcode = 'P0001';
    end if;

    v_remaining := v_line.qty;
    for v_alloc in
      select
        b.batch_id,
        sum(b.on_hand_qty - b.reserved_qty)::integer as available,
        min(pb.expiry_date) as sort_expiry,
        min(pb.received_at) as sort_received
      from public.inventory_balances b
      left join public.product_batches pb on pb.id = b.batch_id
      where b.location_id = v_source
        and b.variant_id = v_line.variant_id
        and b.classification = 'sellable'
        and b.on_hand_qty > b.reserved_qty
        and (not v_track_batches or b.batch_id is not null)
        and (pb.expiry_date is null or pb.expiry_date >= v_today)
      group by b.batch_id
      order by min(pb.expiry_date) asc nulls last,
               min(pb.received_at) asc nulls last,
               b.batch_id asc nulls last
    loop
      exit when v_remaining = 0;

      v_take := least(v_remaining, v_alloc.available);
      if v_take > 0 then
        insert into public.stock_transfer_items (
          transfer_id, variant_id, batch_id, requested_qty
        ) values (
          v_transfer.id, v_line.variant_id, v_alloc.batch_id, v_take
        );
        v_remaining := v_remaining - v_take;
        v_line_count := v_line_count + 1;
      end if;
    end loop;

    if v_remaining > 0 then
      raise exception 'INSUFFICIENT_STOCK' using errcode = 'P0001';
    end if;
  end loop;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after)
  values (
    app.actor_id(), 'transfer.requested', 'stock_transfer', v_transfer.id,
    jsonb_build_object(
      'transfer_no', v_no, 'source_location_id', v_source,
      'destination_location_id', v_destination, 'line_count', v_line_count
    )
  );

  v_existing := jsonb_build_object(
    'transfer_id', v_transfer.id, 'transfer_no', v_no, 'status', 'requested'
  );
  perform app.complete_idempotent('request_transfer', p_idempotency_key, v_existing);
  return v_existing;
end;
$$;

-- ---------------------------------------------------------------------------
-- transition_transfer: split the permission by action.
--   submit  → transfer.request or inventory.transfer, source access
--   approve → transfer.approve, source access
--   reject  → transfer.approve, source access
--   pack    → inventory.transfer, source access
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

  if p_action in ('approve', 'reject') then
    perform app.assert_stock_permission('transfer.approve', v_transfer.source_location_id);
  elsif p_action = 'pack' then
    perform app.assert_stock_permission('inventory.transfer', v_transfer.source_location_id);
  else
    if not app.is_active_user() then
      raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
    end if;
    if not (app.has_permission('transfer.request') or app.has_permission('inventory.transfer')) then
      raise exception 'FORBIDDEN' using errcode = 'P0001';
    end if;
    if not app.has_location_access(v_transfer.source_location_id) then
      raise exception 'LOCATION_FORBIDDEN' using errcode = 'P0001';
    end if;
  end if;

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
-- Source-side execution: reserve and dispatch need source access only, because
-- the destination may be a branch the dispatcher does not control.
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
-- close/resolve: either side of the transfer may act when they hold
-- inventory.transfer, so a receiving branch can close a short shipment it does
-- not own the source for.
-- ---------------------------------------------------------------------------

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

  if not app.is_active_user() then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if not app.has_permission('inventory.transfer') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if not (
    app.has_location_access(v_transfer.source_location_id)
    or app.has_location_access(v_transfer.destination_location_id)
  ) then
    raise exception 'LOCATION_FORBIDDEN' using errcode = 'P0001';
  end if;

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

  if not app.is_active_user() then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if not app.has_permission('inventory.transfer') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if not (
    app.has_location_access(v_transfer.source_location_id)
    or app.has_location_access(v_transfer.destination_location_id)
  ) then
    raise exception 'LOCATION_FORBIDDEN' using errcode = 'P0001';
  end if;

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

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke all on function public.list_network_locations() from public, anon, authenticated;
revoke all on function public.list_network_availability(text, uuid) from public, anon, authenticated;
revoke all on function public.request_transfer(jsonb, text) from public, anon, authenticated;
revoke all on function public.transition_transfer(uuid, text, text, text) from public, anon, authenticated;
revoke all on function public.reserve_transfer(uuid, text) from public, anon, authenticated;
revoke all on function public.dispatch_transfer(uuid, text) from public, anon, authenticated;
revoke all on function public.close_transfer(jsonb, text) from public, anon, authenticated;
revoke all on function public.resolve_transfer_discrepancy(uuid, text, text) from public, anon, authenticated;

grant execute on function public.list_network_locations() to authenticated;
grant execute on function public.list_network_availability(text, uuid) to authenticated;
grant execute on function public.request_transfer(jsonb, text) to authenticated;
grant execute on function public.transition_transfer(uuid, text, text, text) to authenticated;
grant execute on function public.reserve_transfer(uuid, text) to authenticated;
grant execute on function public.dispatch_transfer(uuid, text) to authenticated;
grant execute on function public.close_transfer(jsonb, text) to authenticated;
grant execute on function public.resolve_transfer_discrepancy(uuid, text, text) to authenticated;
