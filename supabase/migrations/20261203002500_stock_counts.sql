-- Phase 4.1 — stock counts (cycle counts).
-- A count snapshots the expected quantity per balance row, records what staff
-- counted, and on approval becomes one posted adjustment document. Counts never
-- write balances directly (invariant I19). Full-count location freeze and blind
-- entry are deferred; this builds the cycle-count path end to end.

-- ---------------------------------------------------------------------------
-- Permissions and role grants
-- ---------------------------------------------------------------------------

insert into public.permissions (code, description) values
  ('inventory.count', 'Perform stock counts'),
  ('inventory.count.approve', 'Approve a stock count and post its variance')
on conflict (code) do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.code in ('inventory.count', 'inventory.count.approve')
where r.code in ('owner', 'super_admin')
on conflict do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.code = 'inventory.count'
where r.code in (
  'inventory_manager', 'warehouse_manager', 'warehouse_associate',
  'branch_manager', 'branch_associate'
)
on conflict do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.code = 'inventory.count.approve'
where r.code in ('inventory_manager', 'warehouse_manager', 'branch_manager')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Schema
-- ---------------------------------------------------------------------------

create type public.stock_count_status as enum (
  'counting', 'submitted', 'approved', 'cancelled'
);

create table public.stock_count_sessions (
  id uuid primary key default gen_random_uuid(),
  count_no text not null unique,
  location_id uuid not null references public.locations(id),
  status public.stock_count_status not null default 'counting',
  notes text,
  started_by uuid not null references public.profiles(id),
  started_at timestamptz not null default now(),
  submitted_by uuid references public.profiles(id),
  submitted_at timestamptz,
  approved_by uuid references public.profiles(id),
  approved_at timestamptz,
  cancelled_by uuid references public.profiles(id),
  cancelled_at timestamptz,
  cancelled_reason text,
  adjustment_id uuid references public.stock_adjustments(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger set_updated_at
before update on public.stock_count_sessions
for each row execute function app.set_updated_at();

create table public.stock_count_items (
  id uuid primary key default gen_random_uuid(),
  session_id uuid not null references public.stock_count_sessions(id) on delete cascade,
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  batch_id uuid references public.product_batches(id) on delete restrict,
  bin_id uuid references public.storage_bins(id) on delete restrict,
  classification text not null default 'sellable' check (
    classification in (
      'sellable', 'tester', 'gwp', 'sample', 'damaged', 'expired', 'quarantined'
    )
  ),
  expected_qty integer not null check (expected_qty >= 0),
  counted_qty integer check (counted_qty is null or counted_qty >= 0),
  counted_by uuid references public.profiles(id),
  counted_at timestamptz,
  created_at timestamptz not null default now(),
  constraint stock_count_items_identity
    unique nulls not distinct (
      session_id, variant_id, batch_id, bin_id, classification
    )
);

create index idx_stock_count_sessions_location
  on public.stock_count_sessions (location_id);
create index idx_stock_count_sessions_status
  on public.stock_count_sessions (status);
create index idx_stock_count_items_session
  on public.stock_count_items (session_id);
create index idx_stock_count_items_variant
  on public.stock_count_items (variant_id);

-- ---------------------------------------------------------------------------
-- RLS and grants: read-only for staff; all writes go through the RPCs.
-- ---------------------------------------------------------------------------

alter table public.stock_count_sessions enable row level security;
alter table public.stock_count_items enable row level security;

create policy stock_count_sessions_select on public.stock_count_sessions
  for select to authenticated
  using (
    (
      app.has_permission('inventory.count')
      or app.has_permission('inventory.count.approve')
    )
    and app.has_location_access(location_id)
  );

create policy stock_count_items_select on public.stock_count_items
  for select to authenticated
  using (
    exists (
      select 1 from public.stock_count_sessions s
      where s.id = session_id
        and (
          app.has_permission('inventory.count')
          or app.has_permission('inventory.count.approve')
        )
        and app.has_location_access(s.location_id)
    )
  );

revoke all on public.stock_count_sessions from public, anon, authenticated;
revoke all on public.stock_count_items from public, anon, authenticated;
grant select on public.stock_count_sessions to authenticated;
grant select on public.stock_count_items to authenticated;

-- ---------------------------------------------------------------------------
-- start_stock_count: snapshot every positive balance at the location.
-- ---------------------------------------------------------------------------

create or replace function public.start_stock_count(
  p_location_id uuid,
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
  v_id uuid;
  v_no text;
  v_count integer := 0;
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;

  perform app.assert_stock_permission('inventory.count', p_location_id);

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'start_stock_count', p_idempotency_key,
    jsonb_build_object('location_id', p_location_id, 'notes', p_notes)
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.stock_count_sessions
    where location_id = p_location_id and status in ('counting', 'submitted')
  ) then
    raise exception 'VALIDATION_FAILED: an open count already exists for this location'
      using errcode = 'P0001';
  end if;

  v_no := app.next_doc_no('CNT');
  insert into public.stock_count_sessions (
    count_no, location_id, notes, started_by
  )
  values (v_no, p_location_id, nullif(trim(p_notes), ''), app.actor_id())
  returning id into v_id;

  insert into public.stock_count_items (
    session_id, variant_id, batch_id, bin_id, classification, expected_qty
  )
  select v_id, b.variant_id, b.batch_id, b.bin_id, b.classification, b.on_hand_qty
  from public.inventory_balances b
  where b.location_id = p_location_id and b.on_hand_qty > 0;
  get diagnostics v_count = row_count;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after)
  values (
    app.actor_id(), 'stock_count.started', 'stock_count_session', v_id,
    jsonb_build_object(
      'count_no', v_no, 'location_id', p_location_id, 'line_count', v_count
    )
  );

  v_existing := jsonb_build_object(
    'session_id', v_id, 'count_no', v_no, 'line_count', v_count
  );
  perform app.complete_idempotent('start_stock_count', p_idempotency_key, v_existing);
  return v_existing;
end;
$$;

-- ---------------------------------------------------------------------------
-- save_stock_count_lines: record counted quantities. No stock change; saving
-- the same lines again is naturally idempotent.
-- ---------------------------------------------------------------------------

create or replace function public.save_stock_count_lines(
  p_session_id uuid,
  p_items jsonb
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_session public.stock_count_sessions%rowtype;
  v_item record;
  v_saved integer := 0;
begin
  select * into v_session from public.stock_count_sessions
  where id = p_session_id for update;
  if not found then
    raise exception 'NOT_FOUND: count session' using errcode = 'P0001';
  end if;

  perform app.assert_stock_permission('inventory.count', v_session.location_id);

  if v_session.status <> 'counting' then
    raise exception 'INVALID_TRANSITION: count is %', v_session.status
      using errcode = 'P0001';
  end if;
  if p_items is null or jsonb_typeof(p_items) <> 'array' then
    raise exception 'VALIDATION_FAILED: items required' using errcode = 'P0001';
  end if;

  for v_item in
    select * from jsonb_to_recordset(p_items) as x(item_id uuid, counted_qty integer)
  loop
    if v_item.counted_qty is null or v_item.counted_qty < 0 then
      raise exception 'VALIDATION_FAILED: counted quantity must be zero or more'
        using errcode = 'P0001';
    end if;

    update public.stock_count_items
    set counted_qty = v_item.counted_qty, counted_by = app.actor_id(), counted_at = now()
    where id = v_item.item_id and session_id = p_session_id;

    if not found then
      raise exception 'NOT_FOUND: count line' using errcode = 'P0001';
    end if;
    v_saved := v_saved + 1;
  end loop;

  return jsonb_build_object('saved', v_saved);
end;
$$;

-- ---------------------------------------------------------------------------
-- submit_stock_count: every line must be counted before approval.
-- ---------------------------------------------------------------------------

create or replace function public.submit_stock_count(
  p_session_id uuid,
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
  v_session public.stock_count_sessions%rowtype;
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;

  select * into v_session from public.stock_count_sessions
  where id = p_session_id for update;
  if not found then
    raise exception 'NOT_FOUND: count session' using errcode = 'P0001';
  end if;

  perform app.assert_stock_permission('inventory.count', v_session.location_id);

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'submit_stock_count', p_idempotency_key,
    jsonb_build_object('session_id', p_session_id)
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  if v_session.status <> 'counting' then
    raise exception 'INVALID_TRANSITION: submit from %', v_session.status
      using errcode = 'P0001';
  end if;
  if exists (
    select 1 from public.stock_count_items
    where session_id = p_session_id and counted_qty is null
  ) then
    raise exception 'VALIDATION_FAILED: count every line before submitting'
      using errcode = 'P0001';
  end if;

  update public.stock_count_sessions
  set status = 'submitted', submitted_by = app.actor_id(), submitted_at = now()
  where id = p_session_id;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after)
  values (
    app.actor_id(), 'stock_count.submitted', 'stock_count_session', p_session_id,
    jsonb_build_object('count_no', v_session.count_no)
  );

  v_existing := jsonb_build_object('session_id', p_session_id, 'status', 'submitted');
  perform app.complete_idempotent('submit_stock_count', p_idempotency_key, v_existing);
  return v_existing;
end;
$$;

-- ---------------------------------------------------------------------------
-- approve_stock_count: the only stock-changing step. Recomputes the expected
-- quantity from the current balance, then posts one adjustment document.
-- ---------------------------------------------------------------------------

create or replace function public.approve_stock_count(
  p_session_id uuid,
  p_acknowledge_movements boolean,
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
  v_session public.stock_count_sessions%rowtype;
  v_item record;
  v_balance public.inventory_balances%rowtype;
  v_group uuid := gen_random_uuid();
  v_variance integer;
  v_adj_id uuid;
  v_adj_no text;
  v_reason text;
  v_var_count integer := 0;
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;

  select * into v_session from public.stock_count_sessions
  where id = p_session_id for update;
  if not found then
    raise exception 'NOT_FOUND: count session' using errcode = 'P0001';
  end if;

  perform app.assert_stock_permission('inventory.count.approve', v_session.location_id);

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'approve_stock_count', p_idempotency_key,
    jsonb_build_object(
      'session_id', p_session_id,
      'acknowledge_movements', coalesce(p_acknowledge_movements, false),
      'reason', p_reason
    )
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  if v_session.status <> 'submitted' then
    raise exception 'INVALID_TRANSITION: approve from %', v_session.status
      using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.inventory_movements
    where location_id = v_session.location_id
      and created_at >= v_session.started_at
  ) and not coalesce(p_acknowledge_movements, false) then
    raise exception 'MOVEMENTS_SINCE_COUNT: stock moved after this count started; acknowledge to continue'
      using errcode = 'P0001';
  end if;

  v_reason := coalesce(
    nullif(trim(p_reason), ''),
    'Stock count ' || v_session.count_no
  );

  for v_item in
    select *
    from public.stock_count_items
    where session_id = p_session_id
    order by variant_id, batch_id nulls first, bin_id nulls first, classification
  loop
    v_balance := app.ensure_balance(
      v_item.variant_id, v_session.location_id, v_item.batch_id, v_item.bin_id,
      v_item.classification
    );

    v_variance := v_item.counted_qty - v_balance.on_hand_qty;

    update public.stock_count_items
    set expected_qty = v_balance.on_hand_qty
    where id = v_item.id;

    if v_variance <> 0 then
      if v_adj_id is null then
        v_adj_no := app.next_doc_no('ADJ');
        insert into public.stock_adjustments (
          adjustment_no, location_id, status, reason, reference_no,
          requested_by, approved_by, approved_at, posted_at, movement_group_id
        )
        values (
          v_adj_no, v_session.location_id, 'posted', v_reason, v_session.count_no,
          v_session.started_by, app.actor_id(), now(), now(), v_group
        )
        returning id into v_adj_id;
      end if;

      insert into public.stock_adjustment_items (
        adjustment_id, variant_id, batch_id, bin_id, classification, qty_delta
      )
      values (
        v_adj_id, v_item.variant_id, v_item.batch_id, v_item.bin_id,
        v_item.classification, v_variance
      );

      perform app.apply_balance_delta(
        v_item.variant_id, v_session.location_id, v_item.batch_id, v_item.bin_id,
        v_item.classification, v_variance, null,
        'adjustment', v_group, 'stock_count', v_session.id,
        v_session.count_no, v_reason
      );
      v_var_count := v_var_count + 1;
    end if;
  end loop;

  update public.stock_count_sessions
  set status = 'approved', approved_by = app.actor_id(), approved_at = now(),
      adjustment_id = v_adj_id
  where id = p_session_id;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after, reason)
  values (
    app.actor_id(), 'stock_count.approved', 'stock_count_session', p_session_id,
    jsonb_build_object(
      'count_no', v_session.count_no,
      'adjustment_id', v_adj_id,
      'variance_lines', v_var_count,
      'movements_acknowledged', coalesce(p_acknowledge_movements, false)
    ),
    v_reason
  );

  if v_adj_id is not null then
    insert into public.audit_logs (actor_id, action, entity_type, entity_id, after, reason)
    values (
      app.actor_id(), 'adjustment.posted', 'stock_adjustment', v_adj_id,
      jsonb_build_object(
        'adjustment_no', v_adj_no,
        'location_id', v_session.location_id,
        'movement_group_id', v_group,
        'source', 'stock_count',
        'session_id', p_session_id
      ),
      v_reason
    );
  end if;

  v_existing := jsonb_build_object(
    'session_id', p_session_id,
    'status', 'approved',
    'adjustment_id', v_adj_id,
    'variance_lines', v_var_count
  );
  perform app.complete_idempotent('approve_stock_count', p_idempotency_key, v_existing);
  return v_existing;
end;
$$;

-- ---------------------------------------------------------------------------
-- cancel_stock_count: abandon an open or submitted count; moves no stock.
-- ---------------------------------------------------------------------------

create or replace function public.cancel_stock_count(
  p_session_id uuid,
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
  v_session public.stock_count_sessions%rowtype;
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;
  if p_reason is null or length(trim(p_reason)) < 3 then
    raise exception 'VALIDATION_FAILED: reason required' using errcode = 'P0001';
  end if;

  select * into v_session from public.stock_count_sessions
  where id = p_session_id for update;
  if not found then
    raise exception 'NOT_FOUND: count session' using errcode = 'P0001';
  end if;

  perform app.assert_stock_permission('inventory.count', v_session.location_id);

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'cancel_stock_count', p_idempotency_key,
    jsonb_build_object('session_id', p_session_id, 'reason', p_reason)
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  if v_session.status not in ('counting', 'submitted') then
    raise exception 'INVALID_TRANSITION: cancel from %', v_session.status
      using errcode = 'P0001';
  end if;

  update public.stock_count_sessions
  set status = 'cancelled', cancelled_by = app.actor_id(), cancelled_at = now(),
      cancelled_reason = trim(p_reason)
  where id = p_session_id;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after, reason)
  values (
    app.actor_id(), 'stock_count.cancelled', 'stock_count_session', p_session_id,
    jsonb_build_object('count_no', v_session.count_no),
    trim(p_reason)
  );

  v_existing := jsonb_build_object('session_id', p_session_id, 'status', 'cancelled');
  perform app.complete_idempotent('cancel_stock_count', p_idempotency_key, v_existing);
  return v_existing;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke all on function public.start_stock_count(uuid, text, text)
  from public, anon, authenticated;
revoke all on function public.save_stock_count_lines(uuid, jsonb)
  from public, anon, authenticated;
revoke all on function public.submit_stock_count(uuid, text)
  from public, anon, authenticated;
revoke all on function public.approve_stock_count(uuid, boolean, text, text)
  from public, anon, authenticated;
revoke all on function public.cancel_stock_count(uuid, text, text)
  from public, anon, authenticated;

grant execute on function public.start_stock_count(uuid, text, text) to authenticated;
grant execute on function public.save_stock_count_lines(uuid, jsonb) to authenticated;
grant execute on function public.submit_stock_count(uuid, text) to authenticated;
grant execute on function public.approve_stock_count(uuid, boolean, text, text) to authenticated;
grant execute on function public.cancel_stock_count(uuid, text, text) to authenticated;
