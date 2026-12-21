-- Click & Collect (BOPIS):
-- 1. Admin-toggleable pickup_enabled flag per branch (Wangkhei enabled by default)
-- 2. online_pickup_fulfillments + atomic reserve / handover / release RPCs

alter table public.locations
  add column if not exists pickup_enabled boolean not null default false;

update public.locations
set pickup_enabled = true
where type = 'branch'
  and is_active = true
  and (lower(name) like '%wangkhei%' or lower(code) like '%wk%');

create table if not exists public.online_pickup_fulfillments (
  id uuid primary key default gen_random_uuid(),
  external_order_id text not null unique,
  location_id uuid not null references public.locations (id) on delete restrict,
  status text not null check (
    status in ('reserved', 'ready_for_pickup', 'picked_up', 'cancelled')
  ),
  payment_status text not null default 'pending',
  collected_amount numeric(14, 2) not null default 0 check (collected_amount >= 0),
  collected_method text,
  shift_id uuid references public.pos_shifts (id) on delete restrict,
  reserved_by uuid references public.profiles (id) on delete restrict,
  handed_over_by uuid references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists online_pickup_fulfillments_loc_status_idx
  on public.online_pickup_fulfillments (location_id, status);

drop trigger if exists online_pickup_fulfillments_set_updated_at on public.online_pickup_fulfillments;
create trigger online_pickup_fulfillments_set_updated_at
before update on public.online_pickup_fulfillments
for each row execute function app.set_updated_at();

alter table public.online_pickup_fulfillments enable row level security;

drop policy if exists online_pickup_fulfillments_select on public.online_pickup_fulfillments;
create policy online_pickup_fulfillments_select on public.online_pickup_fulfillments
for select to authenticated
using (
  app.is_active_user()
  and (app.has_permission('pos.read') or app.has_permission('pos.sell'))
  and app.has_location_access(location_id)
);

revoke all on table public.online_pickup_fulfillments from public, anon, authenticated;
grant select on table public.online_pickup_fulfillments to authenticated;

create or replace function public.admin_set_location_pickup(
  p_location_id uuid,
  p_pickup_enabled boolean
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not app.is_active_user()
     or not (app.has_permission('locations.write') or app.has_permission('admin.roles')) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  update public.locations
  set pickup_enabled = coalesce(p_pickup_enabled, false)
  where id = p_location_id;
end;
$$;

create or replace function public.reserve_online_pickup(
  p_external_order_id text,
  p_location_id uuid,
  p_lines jsonb,
  p_payment_status text default 'pending',
  p_idempotency_key text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_id text := nullif(btrim(coalesce(p_external_order_id, '')), '');
  v_idem text := coalesce(nullif(btrim(coalesce(p_idempotency_key, '')), ''), 'reserve:' || coalesce(v_order_id, ''));
  v_state text;
  v_existing jsonb;
  v_loc public.locations%rowtype;
  v_fulfillment_id uuid := gen_random_uuid();
  v_today_ist date := (now() at time zone 'Asia/Kolkata')::date;
  v_line record;
  v_variant_id uuid;
  v_remaining integer;
  v_take integer;
  v_bal record;
begin
  if not app.is_active_user() then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if not (app.has_permission('pos.sell') or app.has_permission('pos.read')) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_order_id is null or p_location_id is null then
    raise exception 'VALIDATION_FAILED: order and pickup branch required' using errcode = 'P0001';
  end if;
  if not app.has_location_access(p_location_id) then
    raise exception 'LOCATION_FORBIDDEN' using errcode = 'P0001';
  end if;

  select * into v_loc from public.locations where id = p_location_id;
  if not found or not v_loc.is_active or not v_loc.pickup_enabled then
    raise exception 'VALIDATION_FAILED: store pickup is not enabled at this branch' using errcode = 'P0001';
  end if;

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'reserve_online_pickup', v_idem,
    jsonb_build_object(
      'external_order_id', v_order_id,
      'location_id', p_location_id,
      'lines', p_lines
    )
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.online_pickup_fulfillments
    where external_order_id = v_order_id and status <> 'cancelled'
  ) then
    raise exception 'CONFLICT: pickup order already reserved' using errcode = 'P0001';
  end if;

  insert into public.online_pickup_fulfillments (
    id, external_order_id, location_id, status, payment_status, reserved_by
  )
  values (
    v_fulfillment_id, v_order_id, p_location_id, 'reserved',
    coalesce(nullif(btrim(p_payment_status), ''), 'pending'),
    app.actor_id()
  )
  on conflict (external_order_id) do update
    set location_id = excluded.location_id,
        status = 'reserved',
        payment_status = excluded.payment_status,
        reserved_by = excluded.reserved_by
  returning id into v_fulfillment_id;

  for v_line in
    select * from jsonb_to_recordset(coalesce(p_lines, '[]'::jsonb)) as x(
      barcode text, qty integer
    )
  loop
    if v_line.qty is null or v_line.qty <= 0 then
      raise exception 'VALIDATION_FAILED: invalid pickup qty' using errcode = 'P0001';
    end if;

    select pb.variant_id into v_variant_id
    from public.product_barcodes pb
    where upper(btrim(pb.barcode)) = upper(btrim(coalesce(v_line.barcode, '')))
    limit 1;

    if not found then
      raise exception 'NOT_FOUND: barcode % not found in TMS catalogue', coalesce(v_line.barcode, '')
        using errcode = 'P0001';
    end if;

    v_remaining := v_line.qty;

    for v_bal in
      select ib.id, ib.batch_id, (ib.on_hand - ib.reserved) as avail
      from public.inventory_balances ib
      left join public.product_batches pb on pb.id = ib.batch_id
      where ib.variant_id = v_variant_id
        and ib.location_id = p_location_id
        and ib.classification = 'sellable'
        and (ib.on_hand - ib.reserved) > 0
        and (pb.expiry_date is null or pb.expiry_date >= v_today_ist)
      order by pb.expiry_date asc nulls last, ib.created_at asc, ib.id asc
      for update of ib
    loop
      exit when v_remaining <= 0;
      v_take := least(v_remaining, v_bal.avail);

      update public.inventory_balances
      set reserved = reserved + v_take
      where id = v_bal.id;

      insert into public.stock_reservations (
        variant_id, location_id, batch_id, qty,
        reference_type, reference_id, status, created_by
      )
      values (
        v_variant_id, p_location_id, v_bal.batch_id, v_take,
        'online_pickup', v_fulfillment_id, 'active', app.actor_id()
      );

      v_remaining := v_remaining - v_take;
    end loop;

    if v_remaining > 0 then
      raise exception 'INSUFFICIENT_STOCK: not enough sellable stock for barcode % at %',
        v_line.barcode, v_loc.code
        using errcode = 'P0001';
    end if;
  end loop;

  v_existing := jsonb_build_object(
    'fulfillment_id', v_fulfillment_id,
    'external_order_id', v_order_id,
    'location_id', p_location_id,
    'status', 'reserved'
  );

  perform app.complete_idempotent('reserve_online_pickup', v_idem, v_existing);
  return v_existing;
end;
$$;

create or replace function public.handover_online_pickup(
  p_external_order_id text,
  p_location_id uuid,
  p_idempotency_key text,
  p_shift_id uuid default null,
  p_collected_amount numeric default 0,
  p_collected_method text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_id text := nullif(btrim(coalesce(p_external_order_id, '')), '');
  v_state text;
  v_existing jsonb;
  v_fulfillment public.online_pickup_fulfillments%rowtype;
  v_res record;
  v_bal public.inventory_balances%rowtype;
begin
  if not app.is_active_user() then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if not app.has_permission('pos.sell') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_order_id is null or p_location_id is null then
    raise exception 'VALIDATION_FAILED: order and location required' using errcode = 'P0001';
  end if;
  if not app.has_location_access(p_location_id) then
    raise exception 'LOCATION_FORBIDDEN' using errcode = 'P0001';
  end if;

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'handover_online_pickup', p_idempotency_key,
    jsonb_build_object(
      'external_order_id', v_order_id,
      'location_id', p_location_id,
      'collected_amount', coalesce(p_collected_amount, 0)
    )
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  select * into v_fulfillment
  from public.online_pickup_fulfillments
  where external_order_id = v_order_id
    and location_id = p_location_id
  for update;

  if not found then
    raise exception 'NOT_FOUND: pickup reservation not found at this branch' using errcode = 'P0001';
  end if;
  if v_fulfillment.status not in ('reserved', 'ready_for_pickup') then
    raise exception 'INVALID_STATE: pickup order is already %', v_fulfillment.status
      using errcode = 'P0001';
  end if;

  for v_res in
    select * from public.stock_reservations
    where reference_type = 'online_pickup'
      and reference_id = v_fulfillment.id
      and status = 'active'
    order by variant_id, batch_id nulls last
    for update
  loop
    select * into v_bal
    from public.inventory_balances
    where variant_id = v_res.variant_id
      and location_id = v_res.location_id
      and batch_id is not distinct from v_res.batch_id
      and classification = 'sellable'
    for update;

    if not found or v_bal.on_hand < v_res.qty or v_bal.reserved < v_res.qty then
      raise exception 'INSUFFICIENT_STOCK: reserved balance mismatch' using errcode = 'P0001';
    end if;

    update public.inventory_balances
    set on_hand = on_hand - v_res.qty,
        reserved = reserved - v_res.qty
    where id = v_bal.id;

    update public.stock_reservations
    set status = 'consumed'
    where id = v_res.id;

    insert into public.inventory_movements (
      movement_type, classification, signed_qty,
      variant_id, location_id, batch_id,
      reference_type, reference_id, reference_no, actor_id, reason
    )
    values (
      'sale', 'sellable', -v_res.qty,
      v_res.variant_id, v_res.location_id, v_res.batch_id,
      'online_pickup', v_fulfillment.id, v_order_id, app.actor_id(),
      'Online Click & Collect pickup handover'
    );
  end loop;

  update public.online_pickup_fulfillments
  set status = 'picked_up',
      payment_status = 'paid',
      collected_amount = coalesce(p_collected_amount, 0),
      collected_method = nullif(btrim(coalesce(p_collected_method, '')), ''),
      shift_id = p_shift_id,
      handed_over_by = app.actor_id()
  where id = v_fulfillment.id;

  v_existing := jsonb_build_object(
    'fulfillment_id', v_fulfillment.id,
    'external_order_id', v_order_id,
    'status', 'picked_up'
  );

  perform app.complete_idempotent('handover_online_pickup', p_idempotency_key, v_existing);
  return v_existing;
end;
$$;

create or replace function public.release_online_pickup(
  p_external_order_id text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_id text := nullif(btrim(coalesce(p_external_order_id, '')), '');
  v_state text;
  v_existing jsonb;
  v_fulfillment public.online_pickup_fulfillments%rowtype;
  v_res record;
begin
  if not app.is_active_user() then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if not (app.has_permission('pos.sell') or app.has_permission('pos.read')) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'release_online_pickup', p_idempotency_key,
    jsonb_build_object('external_order_id', v_order_id)
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  select * into v_fulfillment
  from public.online_pickup_fulfillments
  where external_order_id = v_order_id
  for update;

  if not found then
    raise exception 'NOT_FOUND: pickup reservation not found' using errcode = 'P0001';
  end if;
  if not app.has_location_access(v_fulfillment.location_id) then
    raise exception 'LOCATION_FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_fulfillment.status not in ('reserved', 'ready_for_pickup') then
    raise exception 'INVALID_STATE: cannot release % order', v_fulfillment.status
      using errcode = 'P0001';
  end if;

  for v_res in
    select * from public.stock_reservations
    where reference_type = 'online_pickup'
      and reference_id = v_fulfillment.id
      and status = 'active'
    for update
  loop
    update public.inventory_balances
    set reserved = greatest(0, reserved - v_res.qty)
    where variant_id = v_res.variant_id
      and location_id = v_res.location_id
      and batch_id is not distinct from v_res.batch_id
      and classification = 'sellable';

    update public.stock_reservations
    set status = 'released'
    where id = v_res.id;
  end loop;

  update public.online_pickup_fulfillments
  set status = 'cancelled'
  where id = v_fulfillment.id;

  v_existing := jsonb_build_object(
    'fulfillment_id', v_fulfillment.id,
    'external_order_id', v_order_id,
    'status', 'cancelled'
  );

  perform app.complete_idempotent('release_online_pickup', p_idempotency_key, v_existing);
  return v_existing;
end;
$$;

revoke all on function public.admin_set_location_pickup(uuid, boolean)
  from public, anon, authenticated;
grant execute on function public.admin_set_location_pickup(uuid, boolean)
  to authenticated;

revoke all on function public.reserve_online_pickup(text, uuid, jsonb, text, text)
  from public, anon, authenticated;
grant execute on function public.reserve_online_pickup(text, uuid, jsonb, text, text)
  to authenticated;

revoke all on function public.handover_online_pickup(text, uuid, text, uuid, numeric, text)
  from public, anon, authenticated;
grant execute on function public.handover_online_pickup(text, uuid, text, uuid, numeric, text)
  to authenticated;

revoke all on function public.release_online_pickup(text, text)
  from public, anon, authenticated;
grant execute on function public.release_online_pickup(text, text)
  to authenticated;
