-- Phase 1.7 — product-centric catalogue, variant creation, immediate transfers
-- between locations, and product movement history.
--
-- A transfer posts the dispatch (source) and receipt (destination) ledger rows in
-- one transaction with the same movement_group_id. The two-phase in-transit flow
-- stays deferred.

-- Product movement history lookup.
create index inventory_movements_variant_created_idx
  on public.inventory_movements (variant_id, created_at desc);

-- Internal mutating helpers are security-definer and must not be callable by
-- authenticated clients directly. Public RPCs call them as their owner.
revoke execute on function app.assert_stock_permission(text, uuid)
  from public, anon, authenticated;
revoke execute on function app.assert_stock_line(uuid, uuid, uuid, uuid, text)
  from public, anon, authenticated;
revoke execute on function app.ensure_balance(uuid, uuid, uuid, uuid, text)
  from public, anon, authenticated;
revoke execute on function app.begin_idempotent(text, text, jsonb)
  from public, anon, authenticated;
revoke execute on function app.complete_idempotent(text, text, jsonb)
  from public, anon, authenticated;

-- Recreate the balance helper so transfers can record where stock came from and
-- went to. Existing calls pass 13 arguments and use the defaulted tail.
drop function app.apply_balance_delta(
  uuid, uuid, uuid, uuid, text, integer, numeric, text, uuid, text, uuid, text, text
);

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
  p_reason text,
  p_source_location_id uuid default null,
  p_destination_location_id uuid default null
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
    variant_id, location_id, source_location_id, destination_location_id,
    batch_id, bin_id, reference_type, reference_id, reference_no, actor_id,
    reason, unit_cost
  )
  values (
    p_group_id, p_movement_type, p_classification, p_delta,
    p_variant_id, p_location_id, p_source_location_id, p_destination_location_id,
    p_batch_id, p_bin_id, p_reference_type, p_reference_id, p_reference_no,
    app.actor_id(), p_reason, p_unit_cost
  )
  returning * into v_movement;

  return v_movement;
end;
$$;

revoke execute on function app.apply_balance_delta(
  uuid, uuid, uuid, uuid, text, integer, numeric, text, uuid, text, uuid, text, text,
  uuid, uuid
) from public, anon, authenticated;

create or replace function public.create_product(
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
  v_brand_id uuid;
  v_category_id uuid;
  v_product_id uuid;
  v_brand_name text;
  v_category_name text;
begin
  if not app.is_active_user() or not app.has_permission('catalog.write') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;
  if p_payload is null or nullif(trim(p_payload ->> 'name'), '') is null then
    raise exception 'VALIDATION_FAILED: product name required' using errcode = 'P0001';
  end if;

  select state, result into v_state, v_existing
  from app.begin_idempotent('create_product', p_idempotency_key, p_payload);

  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  v_brand_name := nullif(trim(p_payload ->> 'brand_name'), '');
  if v_brand_name is not null then
    insert into public.brands (name) values (v_brand_name)
    on conflict (name) do nothing;
    select id into v_brand_id from public.brands where name = v_brand_name;
  end if;

  v_category_name := nullif(trim(p_payload ->> 'category_name'), '');
  if v_category_name is not null then
    insert into public.categories (name) values (v_category_name)
    on conflict (parent_id, name) do nothing;
    select id into v_category_id
    from public.categories
    where name = v_category_name and parent_id is null;
  end if;

  insert into public.products (
    brand_id, category_id, name, description, hsn_code, gst_rate, mrp,
    default_cost, track_batches, track_expiry, min_shelf_life_days
  )
  values (
    v_brand_id,
    v_category_id,
    trim(p_payload ->> 'name'),
    nullif(trim(p_payload ->> 'description'), ''),
    nullif(trim(p_payload ->> 'hsn_code'), ''),
    coalesce((p_payload ->> 'gst_rate')::numeric, 0),
    nullif(p_payload ->> 'mrp', '')::numeric,
    nullif(p_payload ->> 'default_cost', '')::numeric,
    coalesce((p_payload ->> 'track_batches')::boolean, false),
    coalesce((p_payload ->> 'track_expiry')::boolean, false),
    nullif(p_payload ->> 'min_shelf_life_days', '')::integer
  )
  returning id into v_product_id;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after)
  values (
    app.actor_id(), 'product.created', 'product', v_product_id,
    jsonb_build_object('product_id', v_product_id)
  );

  v_existing := jsonb_build_object('product_id', v_product_id);
  perform app.complete_idempotent('create_product', p_idempotency_key, v_existing);
  return v_existing;

exception
  when unique_violation then
    raise exception 'CONFLICT: product already exists' using errcode = 'P0001';
end;
$$;

create or replace function public.create_product_variant(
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
  v_product public.products%rowtype;
  v_variant jsonb := p_payload -> 'variant';
  v_barcode jsonb := p_payload -> 'barcode';
  v_batch jsonb := p_payload -> 'batch';
  v_variant_id uuid;
  v_barcode_id uuid;
  v_batch_id uuid;
begin
  if not app.is_active_user() or not app.has_permission('catalog.write') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;
  if p_payload is null or nullif(trim(p_payload ->> 'product_id'), '') is null then
    raise exception 'VALIDATION_FAILED: product required' using errcode = 'P0001';
  end if;
  if v_variant is null
     or nullif(trim(v_variant ->> 'sku'), '') is null
     or nullif(trim(v_variant ->> 'name'), '') is null then
    raise exception 'VALIDATION_FAILED: variant sku and name required' using errcode = 'P0001';
  end if;

  select * into v_product
  from public.products
  where id = (p_payload ->> 'product_id')::uuid and status = 'active';

  if not found then
    raise exception 'NOT_FOUND: product' using errcode = 'P0001';
  end if;

  select state, result into v_state, v_existing
  from app.begin_idempotent('create_product_variant', p_idempotency_key, p_payload);

  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  if v_product.track_batches
     and (v_batch is null or nullif(v_batch ->> 'batch_no', '') is null) then
    raise exception 'VALIDATION_FAILED: batch required' using errcode = 'P0001';
  end if;
  if v_product.track_expiry
     and (v_batch is null or nullif(v_batch ->> 'expiry_date', '') is null) then
    raise exception 'VALIDATION_FAILED: expiry required' using errcode = 'P0001';
  end if;

  insert into public.product_variants (
    product_id, sku, name, shade, size, mrp, default_cost
  )
  values (
    v_product.id,
    trim(v_variant ->> 'sku'),
    trim(v_variant ->> 'name'),
    nullif(trim(v_variant ->> 'shade'), ''),
    nullif(trim(v_variant ->> 'size'), ''),
    nullif(v_variant ->> 'mrp', '')::numeric,
    nullif(v_variant ->> 'default_cost', '')::numeric
  )
  returning id into v_variant_id;

  if v_barcode is not null
     and nullif(trim(v_barcode ->> 'barcode'), '') is not null then
    insert into public.product_barcodes (variant_id, barcode, kind)
    values (
      v_variant_id,
      trim(v_barcode ->> 'barcode'),
      coalesce(nullif(v_barcode ->> 'kind', ''), 'manufacturer')
    )
    returning id into v_barcode_id;
  end if;

  if v_batch is not null then
    insert into public.product_batches (
      variant_id, batch_no, internal_no, manufactured_on, expiry_date, received_at
    )
    values (
      v_variant_id,
      nullif(trim(v_batch ->> 'batch_no'), ''),
      nullif(trim(v_batch ->> 'internal_no'), ''),
      nullif(v_batch ->> 'manufactured_on', '')::date,
      nullif(v_batch ->> 'expiry_date', '')::date,
      now()
    )
    returning id into v_batch_id;
  end if;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after)
  values (
    app.actor_id(), 'product_variant.created', 'product_variant', v_variant_id,
    jsonb_build_object(
      'product_id', v_product.id,
      'variant_id', v_variant_id,
      'barcode_id', v_barcode_id,
      'batch_id', v_batch_id
    )
  );

  v_existing := jsonb_build_object(
    'variant_id', v_variant_id,
    'barcode_id', v_barcode_id,
    'batch_id', v_batch_id
  );
  perform app.complete_idempotent(
    'create_product_variant', p_idempotency_key, v_existing
  );
  return v_existing;

exception
  when unique_violation then
    raise exception 'CONFLICT: sku or barcode already exists' using errcode = 'P0001';
end;
$$;

create or replace function public.post_transfer(
  p_source_location_id uuid,
  p_destination_location_id uuid,
  p_lines jsonb,
  p_reference_no text,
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
  v_group uuid := gen_random_uuid();
  v_line record;
  v_lock record;
  v_balance public.inventory_balances%rowtype;
  v_count integer := 0;
  v_result jsonb;
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;
  if p_source_location_id is null or p_destination_location_id is null then
    raise exception 'VALIDATION_FAILED: source and destination required' using errcode = 'P0001';
  end if;
  if p_source_location_id = p_destination_location_id then
    raise exception 'VALIDATION_FAILED: source and destination must differ' using errcode = 'P0001';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array'
     or jsonb_array_length(p_lines) = 0 then
    raise exception 'VALIDATION_FAILED: lines required' using errcode = 'P0001';
  end if;

  perform app.assert_stock_permission('inventory.transfer', p_source_location_id);
  perform app.assert_stock_permission('inventory.transfer', p_destination_location_id);

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'transfer',
    p_idempotency_key,
    jsonb_build_object(
      'source_location_id', p_source_location_id,
      'destination_location_id', p_destination_location_id,
      'lines', p_lines,
      'reference_no', p_reference_no,
      'reason', p_reason
    )
  );

  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  for v_lock in
    select location_id, variant_id, batch_id
    from (
      select p_source_location_id as location_id, x.variant_id, x.batch_id
      from jsonb_to_recordset(p_lines) as x(
        variant_id uuid, batch_id uuid, qty integer
      )
      union
      select p_destination_location_id as location_id, x.variant_id, x.batch_id
      from jsonb_to_recordset(p_lines) as x(
        variant_id uuid, batch_id uuid, qty integer
      )
    ) rows_to_lock
    order by location_id, variant_id, batch_id nulls first
  loop
    perform app.ensure_balance(
      v_lock.variant_id, v_lock.location_id, v_lock.batch_id, null, 'sellable'
    );
  end loop;

  for v_line in
    select *
    from jsonb_to_recordset(p_lines) as x(
      variant_id uuid, batch_id uuid, qty integer
    )
    order by variant_id, batch_id nulls first
  loop
    if v_line.qty is null or v_line.qty <= 0 then
      raise exception 'VALIDATION_FAILED: qty must be positive' using errcode = 'P0001';
    end if;

    perform app.assert_stock_line(
      v_line.variant_id, p_source_location_id, v_line.batch_id, null, 'sellable'
    );
    perform app.assert_stock_line(
      v_line.variant_id, p_destination_location_id, v_line.batch_id, null, 'sellable'
    );

    select * into v_balance
    from public.inventory_balances
    where variant_id = v_line.variant_id
      and location_id = p_source_location_id
      and batch_id is not distinct from v_line.batch_id
      and bin_id is null
      and classification = 'sellable'
    for update;

    if not found or v_balance.on_hand_qty - v_balance.reserved_qty < v_line.qty then
      raise exception 'INSUFFICIENT_STOCK' using errcode = 'P0001';
    end if;

    perform app.apply_balance_delta(
      v_line.variant_id, p_source_location_id, v_line.batch_id, null,
      'sellable', -v_line.qty, v_balance.avg_unit_cost, 'transfer_dispatch',
      v_group, 'transfer', null, p_reference_no, p_reason,
      p_source_location_id, p_destination_location_id
    );
    perform app.apply_balance_delta(
      v_line.variant_id, p_destination_location_id, v_line.batch_id, null,
      'sellable', v_line.qty, v_balance.avg_unit_cost, 'transfer_receipt',
      v_group, 'transfer', null, p_reference_no, p_reason,
      p_source_location_id, p_destination_location_id
    );
    v_count := v_count + 1;
  end loop;

  insert into public.audit_logs (
    actor_id, action, entity_type, entity_id, after, reason
  )
  values (
    app.actor_id(), 'transfer.posted', 'inventory_movement', v_group,
    jsonb_build_object(
      'movement_group_id', v_group,
      'source_location_id', p_source_location_id,
      'destination_location_id', p_destination_location_id,
      'line_count', v_count,
      'reference_no', p_reference_no
    ),
    p_reason
  );

  v_result := jsonb_build_object(
    'movement_group_id', v_group,
    'line_count', v_count
  );
  perform app.complete_idempotent('transfer', p_idempotency_key, v_result);
  return v_result;
end;
$$;

create or replace view public.transfer_log
with (security_invoker = true)
as
select
  m.movement_group_id,
  min(m.created_at) as created_at,
  m.source_location_id,
  src.name as source_location_name,
  m.destination_location_id,
  dst.name as destination_location_name,
  max(m.reference_no) as reference_no,
  max(m.reason) as reason,
  count(*) filter (where m.movement_type = 'transfer_dispatch') as line_count,
  coalesce(
    -sum(m.signed_qty) filter (where m.movement_type = 'transfer_dispatch'),
    0
  ) as total_qty
from public.inventory_movements m
join public.locations src on src.id = m.source_location_id
join public.locations dst on dst.id = m.destination_location_id
where m.movement_type in ('transfer_dispatch', 'transfer_receipt')
group by
  m.movement_group_id,
  m.source_location_id,
  src.name,
  m.destination_location_id,
  dst.name;

revoke all on function public.create_product(jsonb, text) from public;
revoke all on function public.create_product_variant(jsonb, text) from public;
revoke all on function public.post_transfer(uuid, uuid, jsonb, text, text, text) from public;

grant execute on function public.create_product(jsonb, text) to authenticated;
grant execute on function public.create_product_variant(jsonb, text) to authenticated;
grant execute on function public.post_transfer(uuid, uuid, jsonb, text, text, text) to authenticated;

revoke all on public.transfer_log from public, anon;
grant select on public.transfer_log to authenticated;
