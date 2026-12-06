-- Phase 3 — two-phase transfers. A transfer document is created (draft), reserved
-- at the source, dispatched to the single system in-transit location, then received
-- at the destination (partial and damaged allowed). Conservation is enforced by one
-- ledger group per dispatch/receipt/reject. Lifecycle approval/picking/packing
-- stages and per-line multi-batch allocations are deferred (see IMPLEMENTATION_PLAN).

-- Single system in-transit location (hidden from normal pickers, not assignable).
insert into public.locations (code, name, type, is_system)
select 'IN-TRANSIT', 'In transit', 'in_transit', true
where not exists (select 1 from public.locations where type = 'in_transit');

create or replace function app.transit_location_id()
returns uuid
language sql
security definer
set search_path = ''
as $$
  select id from public.locations where type = 'in_transit' limit 1;
$$;

-- ---------------------------------------------------------------------------
-- Document tables
-- ---------------------------------------------------------------------------

create table public.stock_transfers (
  id uuid primary key default gen_random_uuid(),
  transfer_no text not null unique,
  source_location_id uuid not null references public.locations (id),
  destination_location_id uuid not null references public.locations (id),
  status text not null default 'draft' check (
    status in (
      'draft', 'reserved', 'in_transit', 'partially_received', 'received',
      'closed', 'cancelled'
    )
  ),
  reference_no text,
  reason text,
  created_by uuid references public.profiles (id),
  dispatched_at timestamptz,
  received_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (source_location_id <> destination_location_id)
);

create index stock_transfers_source_idx on public.stock_transfers (source_location_id);
create index stock_transfers_destination_idx on public.stock_transfers (destination_location_id);
create index stock_transfers_status_idx on public.stock_transfers (status);

create table public.stock_transfer_items (
  id uuid primary key default gen_random_uuid(),
  transfer_id uuid not null references public.stock_transfers (id) on delete cascade,
  variant_id uuid not null references public.product_variants (id),
  batch_id uuid references public.product_batches (id),
  requested_qty integer not null check (requested_qty > 0),
  dispatched_qty integer not null default 0
    check (dispatched_qty >= 0 and dispatched_qty <= requested_qty),
  received_qty integer not null default 0 check (received_qty >= 0),
  damaged_qty integer not null default 0 check (damaged_qty >= 0),
  returned_qty integer not null default 0 check (returned_qty >= 0),
  unit_cost numeric(14, 4) not null default 0 check (unit_cost >= 0),
  created_at timestamptz not null default now(),
  check (received_qty + damaged_qty <= dispatched_qty)
);

create unique index stock_transfer_items_line_idx
  on public.stock_transfer_items (transfer_id, variant_id, batch_id)
  nulls not distinct;
create index stock_transfer_items_transfer_idx on public.stock_transfer_items (transfer_id);

create table public.transfer_receipts (
  id uuid primary key default gen_random_uuid(),
  transfer_id uuid not null references public.stock_transfers (id),
  receipt_no text not null unique,
  received_by uuid references public.profiles (id),
  received_at timestamptz not null default now(),
  notes text,
  created_at timestamptz not null default now()
);
create index transfer_receipts_transfer_idx on public.transfer_receipts (transfer_id);

create table public.transfer_receipt_items (
  id uuid primary key default gen_random_uuid(),
  receipt_id uuid not null references public.transfer_receipts (id) on delete cascade,
  transfer_item_id uuid not null references public.stock_transfer_items (id),
  received_qty integer not null default 0 check (received_qty >= 0),
  damaged_qty integer not null default 0 check (damaged_qty >= 0),
  created_at timestamptz not null default now(),
  check (received_qty + damaged_qty > 0)
);
create index transfer_receipt_items_receipt_idx on public.transfer_receipt_items (receipt_id);
create index transfer_receipt_items_item_idx on public.transfer_receipt_items (transfer_item_id);

create table public.transfer_discrepancies (
  id uuid primary key default gen_random_uuid(),
  transfer_id uuid not null references public.stock_transfers (id),
  transfer_item_id uuid not null references public.stock_transfer_items (id),
  qty integer not null check (qty > 0),
  reason text not null,
  status text not null default 'open' check (status in ('open', 'resolved')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz,
  resolved_by uuid references public.profiles (id)
);
create index transfer_discrepancies_transfer_idx on public.transfer_discrepancies (transfer_id);

create trigger stock_transfers_set_updated_at
before update on public.stock_transfers
for each row execute function app.set_updated_at();

-- ---------------------------------------------------------------------------
-- RLS + grants (clients read scoped rows; all writes go through RPCs)
-- ---------------------------------------------------------------------------

alter table public.stock_transfers enable row level security;
alter table public.stock_transfer_items enable row level security;
alter table public.transfer_receipts enable row level security;
alter table public.transfer_receipt_items enable row level security;
alter table public.transfer_discrepancies enable row level security;

create policy stock_transfers_read on public.stock_transfers
for select to authenticated
using (
  app.has_permission('inventory.read')
  and (
    app.has_location_access(source_location_id)
    or app.has_location_access(destination_location_id)
  )
);

create policy stock_transfer_items_read on public.stock_transfer_items
for select to authenticated
using (
  exists (
    select 1 from public.stock_transfers t
    where t.id = transfer_id
      and (
        app.has_location_access(t.source_location_id)
        or app.has_location_access(t.destination_location_id)
      )
  )
);

create policy transfer_receipts_read on public.transfer_receipts
for select to authenticated
using (
  exists (
    select 1 from public.stock_transfers t
    where t.id = transfer_id
      and (
        app.has_location_access(t.source_location_id)
        or app.has_location_access(t.destination_location_id)
      )
  )
);

create policy transfer_receipt_items_read on public.transfer_receipt_items
for select to authenticated
using (
  exists (
    select 1
    from public.transfer_receipts r
    join public.stock_transfers t on t.id = r.transfer_id
    where r.id = receipt_id
      and (
        app.has_location_access(t.source_location_id)
        or app.has_location_access(t.destination_location_id)
      )
  )
);

create policy transfer_discrepancies_read on public.transfer_discrepancies
for select to authenticated
using (
  exists (
    select 1 from public.stock_transfers t
    where t.id = transfer_id
      and (
        app.has_location_access(t.source_location_id)
        or app.has_location_access(t.destination_location_id)
      )
  )
);

revoke all on table public.stock_transfers from anon, authenticated;
revoke all on table public.stock_transfer_items from anon, authenticated;
revoke all on table public.transfer_receipts from anon, authenticated;
revoke all on table public.transfer_receipt_items from anon, authenticated;
revoke all on table public.transfer_discrepancies from anon, authenticated;

grant select on table public.stock_transfers to authenticated;
grant select on table public.stock_transfer_items to authenticated;
grant select on table public.transfer_receipts to authenticated;
grant select on table public.transfer_receipt_items to authenticated;
grant select on table public.transfer_discrepancies to authenticated;

revoke execute on function app.transit_location_id() from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- create_transfer: draft document; no stock moves.
-- ---------------------------------------------------------------------------

create or replace function public.create_transfer(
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
  v_lines jsonb := p_payload -> 'lines';
  v_transfer public.stock_transfers%rowtype;
  v_line record;
  v_no text;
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
  if v_lines is null or jsonb_typeof(v_lines) <> 'array' or jsonb_array_length(v_lines) = 0 then
    raise exception 'VALIDATION_FAILED: lines required' using errcode = 'P0001';
  end if;

  perform app.assert_stock_permission('inventory.transfer', v_source);
  perform app.assert_stock_permission('inventory.transfer', v_destination);

  select state, result into v_state, v_existing
  from app.begin_idempotent('create_transfer', p_idempotency_key, p_payload);
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  v_no := app.next_doc_no('TRF');
  insert into public.stock_transfers (
    transfer_no, source_location_id, destination_location_id, reference_no, reason, created_by
  ) values (
    v_no, v_source, v_destination,
    nullif(p_payload ->> 'reference_no', ''),
    nullif(p_payload ->> 'reason', ''),
    app.actor_id()
  )
  returning * into v_transfer;

  for v_line in
    select * from jsonb_to_recordset(v_lines) as x(
      variant_id uuid, batch_id uuid, qty integer
    )
    order by variant_id, batch_id nulls first
  loop
    if v_line.qty is null or v_line.qty <= 0 then
      raise exception 'VALIDATION_FAILED: qty must be positive' using errcode = 'P0001';
    end if;
    perform app.assert_stock_line(v_line.variant_id, v_source, v_line.batch_id, null, 'sellable');
    perform app.assert_stock_line(v_line.variant_id, v_destination, v_line.batch_id, null, 'sellable');

    insert into public.stock_transfer_items (
      transfer_id, variant_id, batch_id, requested_qty
    ) values (
      v_transfer.id, v_line.variant_id, v_line.batch_id, v_line.qty
    );
  end loop;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after)
  values (
    app.actor_id(), 'transfer.created', 'stock_transfer', v_transfer.id,
    jsonb_build_object(
      'transfer_no', v_no, 'source_location_id', v_source,
      'destination_location_id', v_destination
    )
  );

  v_existing := jsonb_build_object('transfer_id', v_transfer.id, 'transfer_no', v_no);
  perform app.complete_idempotent('create_transfer', p_idempotency_key, v_existing);
  return v_existing;
end;
$$;

-- ---------------------------------------------------------------------------
-- reserve_transfer: reserve requested units at the source (reserved_qty only).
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

  if v_transfer.status <> 'draft' then
    raise exception 'INVALID_TRANSITION: transfer not draft' using errcode = 'P0001';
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

  update public.stock_transfers set status = 'reserved' where id = p_transfer_id;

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
-- dispatch_transfer: consume reservations; source -q, transit +q (one group).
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

  if v_transfer.status <> 'reserved' then
    raise exception 'INVALID_TRANSITION: transfer not reserved' using errcode = 'P0001';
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
-- receive_transfer: transit -r, destination +r sellable / +d damaged. Partial ok.
-- ---------------------------------------------------------------------------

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

  perform app.assert_stock_permission('inventory.transfer', v_transfer.destination_location_id);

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

-- ---------------------------------------------------------------------------
-- close_transfer: return residual transit stock to source, record discrepancies.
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

  perform app.assert_stock_permission('inventory.transfer', v_transfer.source_location_id);
  perform app.assert_stock_permission('inventory.transfer', v_transfer.destination_location_id);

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

-- ---------------------------------------------------------------------------
-- cancel_transfer: draft (free) or reserved (release reservations).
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

  if v_transfer.status not in ('draft', 'reserved') then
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

-- Grants: revoke PUBLIC, allow authenticated only.
revoke all on function public.create_transfer(jsonb, text) from public;
revoke all on function public.reserve_transfer(uuid, text) from public;
revoke all on function public.dispatch_transfer(uuid, text) from public;
revoke all on function public.receive_transfer(jsonb, text) from public;
revoke all on function public.close_transfer(jsonb, text) from public;
revoke all on function public.cancel_transfer(uuid, text) from public;

grant execute on function public.create_transfer(jsonb, text) to authenticated;
grant execute on function public.reserve_transfer(uuid, text) to authenticated;
grant execute on function public.dispatch_transfer(uuid, text) to authenticated;
grant execute on function public.receive_transfer(jsonb, text) to authenticated;
grant execute on function public.close_transfer(jsonb, text) to authenticated;
grant execute on function public.cancel_transfer(uuid, text) to authenticated;