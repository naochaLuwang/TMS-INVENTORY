-- Phase 4.2 — expiry control and quarantine.
--
-- Stock that is suspect or near expiry is moved from the sellable balance to
-- the quarantined classification at the same location in one atomic RPC. Quarantine
-- keeps total units unchanged (sellable -q, quarantined +q in one ledger group).
-- Resolving quarantined stock either releases it to sellable (only if the batch
-- has not expired in IST) or disposes of it (quarantined -q, total stock drops).
-- Expired batches are never released to sellable: app.assert_stock_line rejects it.
--
-- Both operations accept bounds lines and are idempotent, lock balances in the
-- shared deterministic order (quarantined before sellable, matching the
-- classification sort key), and write an audit row in the same transaction.

-- ---------------------------------------------------------------------------
-- Permission and role grants
-- ---------------------------------------------------------------------------

insert into public.permissions (code, description) values
  ('inventory.quarantine', 'Quarantine, release or dispose of stock')
on conflict (code) do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.code = 'inventory.quarantine'
where r.code in (
  'owner', 'super_admin', 'inventory_manager', 'warehouse_manager', 'branch_manager'
)
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- quarantine_stock: move sellable units to the quarantined classification.
-- Reserved units cannot be quarantined.
-- ---------------------------------------------------------------------------

create or replace function public.quarantine_stock(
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
  v_reason text;
  v_group uuid := gen_random_uuid();
  v_sellable public.inventory_balances%rowtype;
  v_quarantined public.inventory_balances%rowtype;
  v_count integer := 0;
  v_total integer := 0;
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;
  v_reason := nullif(trim(coalesce(p_reason, '')), '');
  if v_reason is null or length(v_reason) < 3 then
    raise exception 'VALIDATION_FAILED: reason required' using errcode = 'P0001';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array'
     or jsonb_array_length(p_lines) = 0 then
    raise exception 'VALIDATION_FAILED: lines required' using errcode = 'P0001';
  end if;

  perform app.assert_stock_permission('inventory.quarantine', p_location_id);

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'quarantine_stock', p_idempotency_key,
    jsonb_build_object('location_id', p_location_id, 'lines', p_lines, 'reason', v_reason)
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  for v_line in
    select * from jsonb_to_recordset(p_lines) as x(
      variant_id uuid, batch_id uuid, bin_id uuid, qty integer
    )
    order by variant_id, batch_id nulls first, bin_id nulls first
  loop
    if v_line.qty is null or v_line.qty <= 0 then
      raise exception 'VALIDATION_FAILED: qty must be positive' using errcode = 'P0001';
    end if;

    -- Validates the variant, batch ownership and expiry presence. Expired batches
    -- are allowed here: quarantine is how suspect/expired stock is isolated.
    perform app.assert_stock_line(
      v_line.variant_id, p_location_id, v_line.batch_id, v_line.bin_id, 'quarantined'
    );

    -- Shared deterministic lock order: quarantined before sellable (I13).
    v_quarantined := app.ensure_balance(
      v_line.variant_id, p_location_id, v_line.batch_id, v_line.bin_id, 'quarantined'
    );
    v_sellable := app.ensure_balance(
      v_line.variant_id, p_location_id, v_line.batch_id, v_line.bin_id, 'sellable'
    );

    if v_sellable.on_hand_qty - v_sellable.reserved_qty < v_line.qty then
      raise exception 'INSUFFICIENT_STOCK' using errcode = 'P0001';
    end if;

    perform app.apply_balance_delta(
      v_line.variant_id, p_location_id, v_line.batch_id, v_line.bin_id,
      'sellable', -v_line.qty, v_sellable.avg_unit_cost, 'conversion', v_group,
      'quarantine', null, null, v_reason
    );
    perform app.apply_balance_delta(
      v_line.variant_id, p_location_id, v_line.batch_id, v_line.bin_id,
      'quarantined', v_line.qty, v_sellable.avg_unit_cost, 'conversion', v_group,
      'quarantine', null, null, v_reason
    );

    v_count := v_count + 1;
    v_total := v_total + v_line.qty;
  end loop;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after, reason)
  values (
    app.actor_id(), 'stock.quarantined', 'inventory_movement', v_group,
    jsonb_build_object(
      'location_id', p_location_id, 'movement_group_id', v_group,
      'line_count', v_count, 'total_qty', v_total
    ),
    v_reason
  );

  v_existing := jsonb_build_object(
    'movement_group_id', v_group, 'line_count', v_count, 'total_qty', v_total
  );
  perform app.complete_idempotent('quarantine_stock', p_idempotency_key, v_existing);
  return v_existing;
end;
$$;

-- ---------------------------------------------------------------------------
-- resolve_quarantine: release quarantined units to sellable, or dispose of
-- them. Release rejects expired batches; disposal permanently reduces stock.
-- ---------------------------------------------------------------------------

create or replace function public.resolve_quarantine(
  p_location_id uuid,
  p_lines jsonb,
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
  v_line record;
  v_action text := lower(trim(coalesce(p_action, '')));
  v_reason text;
  v_group uuid := gen_random_uuid();
  v_quarantined public.inventory_balances%rowtype;
  v_sellable public.inventory_balances%rowtype;
  v_count integer := 0;
  v_total integer := 0;
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;
  if v_action not in ('release', 'dispose') then
    raise exception 'VALIDATION_FAILED: unknown quarantine action' using errcode = 'P0001';
  end if;
  v_reason := nullif(trim(coalesce(p_reason, '')), '');
  if v_reason is null or length(v_reason) < 3 then
    raise exception 'VALIDATION_FAILED: reason required' using errcode = 'P0001';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array'
     or jsonb_array_length(p_lines) = 0 then
    raise exception 'VALIDATION_FAILED: lines required' using errcode = 'P0001';
  end if;

  perform app.assert_stock_permission('inventory.quarantine', p_location_id);

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'resolve_quarantine', p_idempotency_key,
    jsonb_build_object(
      'location_id', p_location_id, 'lines', p_lines, 'action', v_action, 'reason', v_reason
    )
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  for v_line in
    select * from jsonb_to_recordset(p_lines) as x(
      variant_id uuid, batch_id uuid, bin_id uuid, qty integer
    )
    order by variant_id, batch_id nulls first, bin_id nulls first
  loop
    if v_line.qty is null or v_line.qty <= 0 then
      raise exception 'VALIDATION_FAILED: qty must be positive' using errcode = 'P0001';
    end if;

    perform app.assert_stock_line(
      v_line.variant_id, p_location_id, v_line.batch_id, v_line.bin_id, 'quarantined'
    );
    if v_action = 'release' then
      -- Rejects an expired batch with BATCH_EXPIRED using the IST date.
      perform app.assert_stock_line(
        v_line.variant_id, p_location_id, v_line.batch_id, v_line.bin_id, 'sellable'
      );
    end if;

    v_quarantined := app.ensure_balance(
      v_line.variant_id, p_location_id, v_line.batch_id, v_line.bin_id, 'quarantined'
    );
    if v_action = 'release' then
      v_sellable := app.ensure_balance(
        v_line.variant_id, p_location_id, v_line.batch_id, v_line.bin_id, 'sellable'
      );
    end if;

    if v_quarantined.on_hand_qty - v_quarantined.reserved_qty < v_line.qty then
      raise exception 'INSUFFICIENT_STOCK' using errcode = 'P0001';
    end if;

    if v_action = 'release' then
      perform app.apply_balance_delta(
        v_line.variant_id, p_location_id, v_line.batch_id, v_line.bin_id,
        'quarantined', -v_line.qty, v_quarantined.avg_unit_cost, 'conversion',
        v_group, 'quarantine', null, null, v_reason
      );
      perform app.apply_balance_delta(
        v_line.variant_id, p_location_id, v_line.batch_id, v_line.bin_id,
        'sellable', v_line.qty, v_quarantined.avg_unit_cost, 'conversion',
        v_group, 'quarantine', null, null, v_reason
      );
    else
      perform app.apply_balance_delta(
        v_line.variant_id, p_location_id, v_line.batch_id, v_line.bin_id,
        'quarantined', -v_line.qty, v_quarantined.avg_unit_cost, 'disposal',
        v_group, 'quarantine', null, null, v_reason
      );
    end if;

    v_count := v_count + 1;
    v_total := v_total + v_line.qty;
  end loop;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after, reason)
  values (
    app.actor_id(),
    case when v_action = 'release' then 'stock.quarantine_released' else 'stock.disposed' end,
    'inventory_movement', v_group,
    jsonb_build_object(
      'location_id', p_location_id, 'movement_group_id', v_group,
      'action', v_action, 'line_count', v_count, 'total_qty', v_total
    ),
    v_reason
  );

  v_existing := jsonb_build_object(
    'movement_group_id', v_group, 'line_count', v_count,
    'total_qty', v_total, 'action', v_action
  );
  perform app.complete_idempotent('resolve_quarantine', p_idempotency_key, v_existing);
  return v_existing;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants: revoke PUBLIC, allow authenticated only. RPCs enforce permission,
-- location access and the frozen-location guard inside the transaction.
-- ---------------------------------------------------------------------------

revoke all on function public.quarantine_stock(uuid, jsonb, text, text)
  from public, anon, authenticated;
revoke all on function public.resolve_quarantine(uuid, jsonb, text, text, text)
  from public, anon, authenticated;

grant execute on function public.quarantine_stock(uuid, jsonb, text, text)
  to authenticated;
grant execute on function public.resolve_quarantine(uuid, jsonb, text, text, text)
  to authenticated;
