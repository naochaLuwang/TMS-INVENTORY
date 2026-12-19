-- Phase 4 — stock adjustment approval.
-- An adjustment is created as a submitted document and only moves stock when an
-- approver posts it. Approval is the single atomic RPC that writes the document
-- transition, ledger rows, balance updates, audit row and idempotency record
-- together. The old direct post_adjustment path is closed to clients so the
-- approval step cannot be bypassed.

-- ---------------------------------------------------------------------------
-- Permissions and role grants
-- ---------------------------------------------------------------------------

insert into public.permissions (code, description) values
  ('inventory.adjust.approve', 'Approve or reject stock adjustments')
on conflict (code) do nothing;

-- owner / super_admin: request and approve
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.code in ('inventory.adjust', 'inventory.adjust.approve')
where r.code in ('owner', 'super_admin')
on conflict do nothing;

-- inventory.adjust (raise an adjustment): managers already hold it; associates
-- can now raise one for manager approval.
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.code = 'inventory.adjust'
where r.code in ('warehouse_associate', 'branch_associate')
on conflict do nothing;

-- inventory.adjust.approve: managers only, limited to their own location.
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.code = 'inventory.adjust.approve'
where r.code in (
  'inventory_manager', 'warehouse_manager', 'branch_manager'
)
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Schema
-- ---------------------------------------------------------------------------

create type public.adjustment_status as enum ('submitted', 'posted', 'rejected');

create table public.stock_adjustments (
  id uuid primary key default gen_random_uuid(),
  adjustment_no text not null unique,
  location_id uuid not null references public.locations(id),
  status public.adjustment_status not null default 'submitted',
  reason text not null,
  reference_no text,
  requested_by uuid not null references public.profiles(id),
  submitted_at timestamptz not null default now(),
  approved_by uuid references public.profiles(id),
  approved_at timestamptz,
  rejected_by uuid references public.profiles(id),
  rejected_at timestamptz,
  rejected_reason text,
  posted_at timestamptz,
  movement_group_id uuid,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger set_updated_at
before update on public.stock_adjustments
for each row execute function app.set_updated_at();

create table public.stock_adjustment_items (
  id uuid primary key default gen_random_uuid(),
  adjustment_id uuid not null references public.stock_adjustments(id) on delete cascade,
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  batch_id uuid references public.product_batches(id) on delete restrict,
  bin_id uuid references public.storage_bins(id) on delete restrict,
  classification text not null default 'sellable' check (
    classification in (
      'sellable', 'tester', 'gwp', 'sample', 'damaged', 'expired', 'quarantined'
    )
  ),
  qty_delta integer not null check (qty_delta <> 0),
  unit_cost numeric(14,4),
  created_at timestamptz not null default now()
);

create index idx_stock_adjustments_location on public.stock_adjustments (location_id);
create index idx_stock_adjustments_status on public.stock_adjustments (status);
create index idx_stock_adjustments_requested_by on public.stock_adjustments (requested_by);
create index idx_stock_adjustment_items_adjustment
  on public.stock_adjustment_items (adjustment_id);
create index idx_stock_adjustment_items_variant
  on public.stock_adjustment_items (variant_id);

-- ---------------------------------------------------------------------------
-- RLS and grants: read-only for staff; all writes happen through the RPCs.
-- ---------------------------------------------------------------------------

alter table public.stock_adjustments enable row level security;
alter table public.stock_adjustment_items enable row level security;

create policy stock_adjustments_select on public.stock_adjustments
  for select to authenticated
  using (
    (
      app.has_permission('inventory.adjust')
      or app.has_permission('inventory.adjust.approve')
    )
    and app.has_location_access(location_id)
  );

create policy stock_adjustment_items_select on public.stock_adjustment_items
  for select to authenticated
  using (
    exists (
      select 1 from public.stock_adjustments a
      where a.id = adjustment_id
        and (
          app.has_permission('inventory.adjust')
          or app.has_permission('inventory.adjust.approve')
        )
        and app.has_location_access(a.location_id)
    )
  );

revoke all on public.stock_adjustments from public, anon, authenticated;
revoke all on public.stock_adjustment_items from public, anon, authenticated;
grant select on public.stock_adjustments to authenticated;
grant select on public.stock_adjustment_items to authenticated;

-- ---------------------------------------------------------------------------
-- create_stock_adjustment: record a submitted correction; moves no stock.
-- ---------------------------------------------------------------------------

create or replace function public.create_stock_adjustment(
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
  v_line record;
  v_no text;
  v_id uuid;
  v_count integer := 0;
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;
  if p_reason is null or length(trim(p_reason)) < 3 then
    raise exception 'VALIDATION_FAILED: reason required' using errcode = 'P0001';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array'
     or jsonb_array_length(p_lines) = 0 then
    raise exception 'VALIDATION_FAILED: lines required' using errcode = 'P0001';
  end if;

  perform app.assert_stock_permission('inventory.adjust', p_location_id);

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'create_stock_adjustment',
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

  -- Validate every line before writing the document, so a bad line leaves nothing.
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
  loop
    if v_line.qty_delta is null or v_line.qty_delta = 0 then
      raise exception 'VALIDATION_FAILED: qty_delta required' using errcode = 'P0001';
    end if;
    perform app.assert_stock_line(
      v_line.variant_id, p_location_id, v_line.batch_id, v_line.bin_id,
      coalesce(v_line.classification, 'sellable')
    );
  end loop;

  v_no := app.next_doc_no('ADJ');
  insert into public.stock_adjustments (
    adjustment_no, location_id, reason, reference_no, requested_by
  )
  values (
    v_no, p_location_id, trim(p_reason), nullif(trim(p_reference_no), ''), app.actor_id()
  )
  returning id into v_id;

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
  loop
    insert into public.stock_adjustment_items (
      adjustment_id, variant_id, batch_id, bin_id, classification, qty_delta, unit_cost
    )
    values (
      v_id, v_line.variant_id, v_line.batch_id, v_line.bin_id,
      coalesce(v_line.classification, 'sellable'), v_line.qty_delta, v_line.unit_cost
    );
    v_count := v_count + 1;
  end loop;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after, reason)
  values (
    app.actor_id(), 'adjustment.submitted', 'stock_adjustment', v_id,
    jsonb_build_object(
      'adjustment_no', v_no, 'location_id', p_location_id, 'line_count', v_count
    ),
    trim(p_reason)
  );

  v_existing := jsonb_build_object(
    'adjustment_id', v_id,
    'adjustment_no', v_no,
    'status', 'submitted',
    'line_count', v_count
  );
  perform app.complete_idempotent('create_stock_adjustment', p_idempotency_key, v_existing);
  return v_existing;
end;
$$;

-- ---------------------------------------------------------------------------
-- transition_stock_adjustment: approve (post stock) or reject.
-- Approval is the only path that writes balances and ledger rows.
-- ---------------------------------------------------------------------------

create or replace function public.transition_stock_adjustment(
  p_adjustment_id uuid,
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
  v_adj public.stock_adjustments%rowtype;
  v_line record;
  v_group uuid;
  v_count integer := 0;
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;
  if p_action not in ('approve', 'reject') then
    raise exception 'VALIDATION_FAILED: unknown action' using errcode = 'P0001';
  end if;

  select * into v_adj from public.stock_adjustments
  where id = p_adjustment_id for update;
  if not found then
    raise exception 'NOT_FOUND: adjustment' using errcode = 'P0001';
  end if;

  perform app.assert_stock_permission('inventory.adjust.approve', v_adj.location_id);

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'transition_stock_adjustment',
    p_idempotency_key,
    jsonb_build_object('adjustment_id', p_adjustment_id, 'action', p_action)
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  if v_adj.status <> 'submitted' then
    raise exception 'INVALID_TRANSITION: % from %', p_action, v_adj.status
      using errcode = 'P0001';
  end if;

  if p_action = 'reject' then
    if p_reason is null or length(trim(p_reason)) < 3 then
      raise exception 'VALIDATION_FAILED: reason required' using errcode = 'P0001';
    end if;
    update public.stock_adjustments
    set status = 'rejected', rejected_by = app.actor_id(), rejected_at = now(),
        rejected_reason = trim(p_reason)
    where id = p_adjustment_id;

    insert into public.audit_logs (actor_id, action, entity_type, entity_id, after, reason)
    values (
      app.actor_id(), 'adjustment.rejected', 'stock_adjustment', p_adjustment_id,
      jsonb_build_object('adjustment_no', v_adj.adjustment_no),
      trim(p_reason)
    );

    v_existing := jsonb_build_object(
      'adjustment_id', p_adjustment_id, 'status', 'rejected'
    );
    perform app.complete_idempotent('transition_stock_adjustment', p_idempotency_key, v_existing);
    return v_existing;
  end if;

  v_group := gen_random_uuid();

  -- Deterministic order matches the shared balance lock order (invariant I13).
  for v_line in
    select *
    from public.stock_adjustment_items
    where adjustment_id = p_adjustment_id
    order by variant_id, batch_id nulls first, bin_id nulls first, classification
  loop
    perform app.apply_balance_delta(
      v_line.variant_id, v_adj.location_id, v_line.batch_id, v_line.bin_id,
      v_line.classification, v_line.qty_delta, v_line.unit_cost,
      'adjustment', v_group, 'stock_adjustment', p_adjustment_id,
      v_adj.reference_no, v_adj.reason
    );
    v_count := v_count + 1;
  end loop;

  update public.stock_adjustments
  set status = 'posted', approved_by = app.actor_id(), approved_at = now(),
      posted_at = now(), movement_group_id = v_group
  where id = p_adjustment_id;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after, reason)
  values (
    app.actor_id(), 'adjustment.posted', 'stock_adjustment', p_adjustment_id,
    jsonb_build_object(
      'adjustment_no', v_adj.adjustment_no,
      'location_id', v_adj.location_id,
      'movement_group_id', v_group,
      'line_count', v_count
    ),
    v_adj.reason
  );

  v_existing := jsonb_build_object(
    'adjustment_id', p_adjustment_id,
    'status', 'posted',
    'movement_group_id', v_group,
    'line_count', v_count
  );
  perform app.complete_idempotent('transition_stock_adjustment', p_idempotency_key, v_existing);
  return v_existing;
end;
$$;

-- ---------------------------------------------------------------------------
-- Close the direct post path: approvals are mandatory.
-- ---------------------------------------------------------------------------

revoke all on function public.post_adjustment(uuid, jsonb, text, text, text)
  from public, anon, authenticated;
grant execute on function public.post_adjustment(uuid, jsonb, text, text, text)
  to service_role;

revoke all on function public.create_stock_adjustment(uuid, jsonb, text, text, text)
  from public, anon, authenticated;
revoke all on function public.transition_stock_adjustment(uuid, text, text, text)
  from public, anon, authenticated;

grant execute on function public.create_stock_adjustment(uuid, jsonb, text, text, text)
  to authenticated;
grant execute on function public.transition_stock_adjustment(uuid, text, text, text)
  to authenticated;
