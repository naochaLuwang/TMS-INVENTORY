-- Phase 4.3 — tester/GWP conversions.
--
-- Sellable stock is converted to a non-sellable classification (tester, GWP or
-- sample) only through an approved document. Creating a conversion moves no
-- stock; approval is one atomic RPC that writes the document transition, two
-- ledger rows per line in one movement group (total units and value conserved),
-- balance updates, audit row and idempotency record.
--
-- Valuation stays at cost: the source average unit cost is carried to the
-- target balance. Whether testers/GWP are valued at zero for reporting remains
-- an open business question (docs/risks.md R15), not a mechanics decision.

-- ---------------------------------------------------------------------------
-- Permissions and role grants
-- ---------------------------------------------------------------------------

insert into public.permissions (code, description) values
  ('inventory.convert', 'Convert sellable stock to tester/GWP/sample'),
  ('inventory.convert.approve', 'Approve or reject stock conversions')
on conflict (code) do nothing;

-- owner / super_admin: raise and approve
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p
  on p.code in ('inventory.convert', 'inventory.convert.approve')
where r.code in ('owner', 'super_admin')
on conflict do nothing;

-- associates can raise a conversion for manager approval.
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.code = 'inventory.convert'
where r.code in ('warehouse_associate', 'branch_associate')
on conflict do nothing;

-- managers raise and approve at their own location.
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p
  on p.code in ('inventory.convert', 'inventory.convert.approve')
where r.code in ('inventory_manager', 'warehouse_manager', 'branch_manager')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Schema
-- ---------------------------------------------------------------------------

create type public.conversion_status as enum ('submitted', 'posted', 'rejected');

create table public.stock_conversions (
  id uuid primary key default gen_random_uuid(),
  conversion_no text not null unique,
  location_id uuid not null references public.locations(id),
  status public.conversion_status not null default 'submitted',
  reason text not null,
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
before update on public.stock_conversions
for each row execute function app.set_updated_at();

create table public.stock_conversion_items (
  id uuid primary key default gen_random_uuid(),
  conversion_id uuid not null references public.stock_conversions(id) on delete cascade,
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  batch_id uuid references public.product_batches(id) on delete restrict,
  bin_id uuid references public.storage_bins(id) on delete restrict,
  from_classification text not null default 'sellable' check (from_classification = 'sellable'),
  to_classification text not null check (
    to_classification in ('tester', 'gwp', 'sample')
  ),
  qty integer not null check (qty > 0),
  created_at timestamptz not null default now()
);

create index idx_stock_conversions_location on public.stock_conversions (location_id);
create index idx_stock_conversions_status on public.stock_conversions (status);
create index idx_stock_conversions_requested_by on public.stock_conversions (requested_by);
create index idx_stock_conversion_items_conversion
  on public.stock_conversion_items (conversion_id);
create index idx_stock_conversion_items_variant
  on public.stock_conversion_items (variant_id);

-- ---------------------------------------------------------------------------
-- RLS and grants: read-only for staff; all writes happen through the RPCs.
-- ---------------------------------------------------------------------------

alter table public.stock_conversions enable row level security;
alter table public.stock_conversion_items enable row level security;

create policy stock_conversions_select on public.stock_conversions
  for select to authenticated
  using (
    (
      app.has_permission('inventory.convert')
      or app.has_permission('inventory.convert.approve')
    )
    and app.has_location_access(location_id)
  );

create policy stock_conversion_items_select on public.stock_conversion_items
  for select to authenticated
  using (
    exists (
      select 1 from public.stock_conversions c
      where c.id = conversion_id
        and (
          app.has_permission('inventory.convert')
          or app.has_permission('inventory.convert.approve')
        )
        and app.has_location_access(c.location_id)
    )
  );

revoke all on public.stock_conversions from public, anon, authenticated;
revoke all on public.stock_conversion_items from public, anon, authenticated;
grant select on public.stock_conversions to authenticated;
grant select on public.stock_conversion_items to authenticated;

-- ---------------------------------------------------------------------------
-- create_stock_conversion: record a submitted conversion; moves no stock.
-- ---------------------------------------------------------------------------

create or replace function public.create_stock_conversion(
  p_location_id uuid,
  p_lines jsonb,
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

  perform app.assert_stock_permission('inventory.convert', p_location_id);

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'create_stock_conversion',
    p_idempotency_key,
    jsonb_build_object('location_id', p_location_id, 'lines', p_lines, 'reason', p_reason)
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  -- Validate every line before writing the document, so a bad line leaves nothing.
  -- The source is checked as sellable: expired batches cannot become testers.
  for v_line in
    select *
    from jsonb_to_recordset(p_lines) as x(
      variant_id uuid, batch_id uuid, bin_id uuid, to_classification text, qty integer
    )
  loop
    if v_line.qty is null or v_line.qty <= 0 then
      raise exception 'VALIDATION_FAILED: qty must be positive' using errcode = 'P0001';
    end if;
    if v_line.to_classification not in ('tester', 'gwp', 'sample') then
      raise exception 'VALIDATION_FAILED: unknown target classification'
        using errcode = 'P0001';
    end if;
    perform app.assert_stock_line(
      v_line.variant_id, p_location_id, v_line.batch_id, v_line.bin_id, 'sellable'
    );
    perform app.assert_stock_line(
      v_line.variant_id, p_location_id, v_line.batch_id, v_line.bin_id,
      v_line.to_classification
    );
  end loop;

  v_no := app.next_doc_no('CNV');
  insert into public.stock_conversions (conversion_no, location_id, reason, requested_by)
  values (v_no, p_location_id, trim(p_reason), app.actor_id())
  returning id into v_id;

  for v_line in
    select *
    from jsonb_to_recordset(p_lines) as x(
      variant_id uuid, batch_id uuid, bin_id uuid, to_classification text, qty integer
    )
  loop
    insert into public.stock_conversion_items (
      conversion_id, variant_id, batch_id, bin_id, to_classification, qty
    )
    values (
      v_id, v_line.variant_id, v_line.batch_id, v_line.bin_id,
      v_line.to_classification, v_line.qty
    );
    v_count := v_count + 1;
  end loop;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after, reason)
  values (
    app.actor_id(), 'conversion.submitted', 'stock_conversion', v_id,
    jsonb_build_object(
      'conversion_no', v_no, 'location_id', p_location_id, 'line_count', v_count
    ),
    trim(p_reason)
  );

  v_existing := jsonb_build_object(
    'conversion_id', v_id,
    'conversion_no', v_no,
    'status', 'submitted',
    'line_count', v_count
  );
  perform app.complete_idempotent('create_stock_conversion', p_idempotency_key, v_existing);
  return v_existing;
end;
$$;

-- ---------------------------------------------------------------------------
-- transition_stock_conversion: approve (post stock) or reject.
-- Approval is the only path that writes balances and ledger rows.
-- ---------------------------------------------------------------------------

create or replace function public.transition_stock_conversion(
  p_conversion_id uuid,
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
  v_conv public.stock_conversions%rowtype;
  v_line record;
  v_group uuid;
  v_source public.inventory_balances%rowtype;
  v_target public.inventory_balances%rowtype;
  v_count integer := 0;
  v_total integer := 0;
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;
  if p_action not in ('approve', 'reject') then
    raise exception 'VALIDATION_FAILED: unknown action' using errcode = 'P0001';
  end if;

  select * into v_conv from public.stock_conversions
  where id = p_conversion_id for update;
  if not found then
    raise exception 'NOT_FOUND: conversion' using errcode = 'P0001';
  end if;

  perform app.assert_stock_permission('inventory.convert.approve', v_conv.location_id);

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'transition_stock_conversion',
    p_idempotency_key,
    jsonb_build_object('conversion_id', p_conversion_id, 'action', p_action)
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  if v_conv.status <> 'submitted' then
    raise exception 'INVALID_TRANSITION: % from %', p_action, v_conv.status
      using errcode = 'P0001';
  end if;

  if p_action = 'reject' then
    if p_reason is null or length(trim(p_reason)) < 3 then
      raise exception 'VALIDATION_FAILED: reason required' using errcode = 'P0001';
    end if;
    update public.stock_conversions
    set status = 'rejected', rejected_by = app.actor_id(), rejected_at = now(),
        rejected_reason = trim(p_reason)
    where id = p_conversion_id;

    insert into public.audit_logs (actor_id, action, entity_type, entity_id, after, reason)
    values (
      app.actor_id(), 'conversion.rejected', 'stock_conversion', p_conversion_id,
      jsonb_build_object('conversion_no', v_conv.conversion_no),
      trim(p_reason)
    );

    v_existing := jsonb_build_object(
      'conversion_id', p_conversion_id, 'status', 'rejected'
    );
    perform app.complete_idempotent('transition_stock_conversion', p_idempotency_key, v_existing);
    return v_existing;
  end if;

  v_group := gen_random_uuid();

  -- Deterministic order matches the shared balance lock order (invariant I13):
  -- balances are locked in classification sort order, then variant/batch/bin.
  for v_line in
    select *
    from public.stock_conversion_items
    where conversion_id = p_conversion_id
    order by variant_id, batch_id nulls first, bin_id nulls first, to_classification
  loop
    -- Re-check under the document lock: the batch may have expired since submit.
    perform app.assert_stock_line(
      v_line.variant_id, v_conv.location_id, v_line.batch_id, v_line.bin_id, 'sellable'
    );

    if v_line.to_classification < v_line.from_classification then
      v_target := app.ensure_balance(
        v_line.variant_id, v_conv.location_id, v_line.batch_id, v_line.bin_id,
        v_line.to_classification
      );
      v_source := app.ensure_balance(
        v_line.variant_id, v_conv.location_id, v_line.batch_id, v_line.bin_id,
        v_line.from_classification
      );
    else
      v_source := app.ensure_balance(
        v_line.variant_id, v_conv.location_id, v_line.batch_id, v_line.bin_id,
        v_line.from_classification
      );
      v_target := app.ensure_balance(
        v_line.variant_id, v_conv.location_id, v_line.batch_id, v_line.bin_id,
        v_line.to_classification
      );
    end if;

    if v_source.on_hand_qty - v_source.reserved_qty < v_line.qty then
      raise exception 'INSUFFICIENT_STOCK' using errcode = 'P0001';
    end if;

    perform app.apply_balance_delta(
      v_line.variant_id, v_conv.location_id, v_line.batch_id, v_line.bin_id,
      v_line.from_classification, -v_line.qty, v_source.avg_unit_cost, 'conversion',
      v_group, 'stock_conversion', p_conversion_id, v_conv.conversion_no, v_conv.reason
    );
    perform app.apply_balance_delta(
      v_line.variant_id, v_conv.location_id, v_line.batch_id, v_line.bin_id,
      v_line.to_classification, v_line.qty, v_source.avg_unit_cost, 'conversion',
      v_group, 'stock_conversion', p_conversion_id, v_conv.conversion_no, v_conv.reason
    );

    v_count := v_count + 1;
    v_total := v_total + v_line.qty;
  end loop;

  update public.stock_conversions
  set status = 'posted', approved_by = app.actor_id(), approved_at = now(),
      posted_at = now(), movement_group_id = v_group
  where id = p_conversion_id;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after, reason)
  values (
    app.actor_id(), 'conversion.posted', 'stock_conversion', p_conversion_id,
    jsonb_build_object(
      'conversion_no', v_conv.conversion_no,
      'location_id', v_conv.location_id,
      'movement_group_id', v_group,
      'line_count', v_count,
      'total_qty', v_total
    ),
    v_conv.reason
  );

  v_existing := jsonb_build_object(
    'conversion_id', p_conversion_id,
    'status', 'posted',
    'movement_group_id', v_group,
    'line_count', v_count,
    'total_qty', v_total
  );
  perform app.complete_idempotent('transition_stock_conversion', p_idempotency_key, v_existing);
  return v_existing;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants: revoke PUBLIC and direct table writes; RPCs enforce permission,
-- location access and the frozen-location guard inside the transaction.
-- ---------------------------------------------------------------------------

revoke all on function public.create_stock_conversion(uuid, jsonb, text, text)
  from public, anon, authenticated;
revoke all on function public.transition_stock_conversion(uuid, text, text, text)
  from public, anon, authenticated;

grant execute on function public.create_stock_conversion(uuid, jsonb, text, text)
  to authenticated;
grant execute on function public.transition_stock_conversion(uuid, text, text, text)
  to authenticated;
