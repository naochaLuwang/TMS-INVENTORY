-- Online home-delivery reservation, release, and dispatch deduction against Main Warehouse.

create table if not exists public.online_delivery_fulfillments (
  id uuid primary key default gen_random_uuid(),
  external_order_id text not null unique,
  location_id uuid not null references public.locations (id) on delete restrict,
  status text not null check (status in ('reserved', 'dispatched', 'cancelled')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

drop trigger if exists online_delivery_fulfillments_set_updated_at on public.online_delivery_fulfillments;
create trigger online_delivery_fulfillments_set_updated_at
before update on public.online_delivery_fulfillments
for each row execute function app.set_updated_at();

alter table public.online_delivery_fulfillments enable row level security;

drop policy if exists online_delivery_fulfillments_select on public.online_delivery_fulfillments;
create policy online_delivery_fulfillments_select on public.online_delivery_fulfillments
for select to authenticated
using (
  app.is_active_user()
  and (app.has_permission('pos.read') or app.has_permission('pos.sell'))
);

revoke all on table public.online_delivery_fulfillments from public, anon, authenticated;
grant select on table public.online_delivery_fulfillments to authenticated;

create or replace function public.system_reserve_online_delivery(
  p_external_order_id text,
  p_lines jsonb,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_id text := nullif(btrim(coalesce(p_external_order_id, '')), '');
  v_idem text := coalesce(nullif(btrim(coalesce(p_idempotency_key, '')), ''), 'delivery-reserve:' || coalesce(v_order_id, ''));
  v_loc public.locations%rowtype;
  v_fulfillment_id uuid := gen_random_uuid();
  v_today_ist date := (now() at time zone 'Asia/Kolkata')::date;
  v_line record;
  v_variant_id uuid;
  v_remaining integer;
  v_take integer;
  v_bal record;
begin
  if v_order_id is null then
    raise exception 'VALIDATION_FAILED: external_order_id required' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.online_delivery_fulfillments
    where external_order_id = v_order_id and status <> 'cancelled'
  ) then
    return jsonb_build_object(
      'external_order_id', v_order_id,
      'status', 'already_reserved'
    );
  end if;

  select * into v_loc
  from public.locations
  where is_active = true
    and is_system = false
    and online_fulfillment_enabled = true
  order by (type = 'warehouse') desc, created_at asc
  limit 1;

  if not found then
    raise exception 'NOT_FOUND: no active online fulfillment location' using errcode = 'P0001';
  end if;

  insert into public.online_delivery_fulfillments (
    id, external_order_id, location_id, status
  )
  values (v_fulfillment_id, v_order_id, v_loc.id, 'reserved')
  on conflict (external_order_id) do update
    set location_id = excluded.location_id,
        status = 'reserved'
  returning id into v_fulfillment_id;

  for v_line in
    select * from jsonb_to_recordset(coalesce(p_lines, '[]'::jsonb)) as x(
      external_variant_id text, barcode text, qty integer
    )
  loop
    if v_line.qty is null or v_line.qty <= 0 then
      continue;
    end if;

    v_variant_id := null;
    if nullif(btrim(coalesce(v_line.external_variant_id, '')), '') is not null then
      select m.variant_id into v_variant_id
      from public.external_product_mappings m
      where m.external_variant_id = btrim(v_line.external_variant_id)
      limit 1;
    end if;

    if v_variant_id is null and nullif(btrim(coalesce(v_line.barcode, '')), '') is not null then
      select pb.variant_id into v_variant_id
      from public.product_barcodes pb
      where upper(btrim(pb.barcode)) = upper(btrim(v_line.barcode))
      limit 1;
    end if;

    if v_variant_id is null then
      continue;
    end if;

    v_remaining := v_line.qty;

    for v_bal in
      select ib.id, ib.batch_id, (ib.on_hand - ib.reserved) as avail
      from public.inventory_balances ib
      left join public.product_batches pb on pb.id = ib.batch_id
      where ib.variant_id = v_variant_id
        and ib.location_id = v_loc.id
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
        reference_type, reference_id, status
      )
      values (
        v_variant_id, v_loc.id, v_bal.batch_id, v_take,
        'online_delivery', v_fulfillment_id, 'active'
      );

      v_remaining := v_remaining - v_take;
    end loop;
  end loop;

  return jsonb_build_object(
    'fulfillment_id', v_fulfillment_id,
    'external_order_id', v_order_id,
    'location_id', v_loc.id,
    'status', 'reserved'
  );
end;
$$;

create or replace function public.system_release_online_delivery(
  p_external_order_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_id text := nullif(btrim(coalesce(p_external_order_id, '')), '');
  v_fulfillment public.online_delivery_fulfillments%rowtype;
  v_res record;
begin
  if v_order_id is null then
    raise exception 'VALIDATION_FAILED: external_order_id required' using errcode = 'P0001';
  end if;

  select * into v_fulfillment
  from public.online_delivery_fulfillments
  where external_order_id = v_order_id
  for update;

  if not found or v_fulfillment.status <> 'reserved' then
    return jsonb_build_object(
      'external_order_id', v_order_id,
      'status', coalesce(v_fulfillment.status, 'not_found')
    );
  end if;

  for v_res in
    select * from public.stock_reservations
    where reference_type = 'online_delivery'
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

  update public.online_delivery_fulfillments
  set status = 'cancelled'
  where id = v_fulfillment.id;

  return jsonb_build_object(
    'fulfillment_id', v_fulfillment.id,
    'external_order_id', v_order_id,
    'status', 'cancelled'
  );
end;
$$;

create or replace function public.dispatch_online_delivery(
  p_external_order_id text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_order_id text := nullif(btrim(coalesce(p_external_order_id, '')), '');
  v_fulfillment public.online_delivery_fulfillments%rowtype;
  v_res record;
  v_bal public.inventory_balances%rowtype;
begin
  if not app.is_active_user() or not app.has_permission('pos.sell') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select * into v_fulfillment
  from public.online_delivery_fulfillments
  where external_order_id = v_order_id
  for update;

  if not found then
    raise exception 'NOT_FOUND: delivery reservation not found' using errcode = 'P0001';
  end if;
  if v_fulfillment.status <> 'reserved' then
    raise exception 'INVALID_STATE: delivery is already %', v_fulfillment.status
      using errcode = 'P0001';
  end if;

  for v_res in
    select * from public.stock_reservations
    where reference_type = 'online_delivery'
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

    if found and v_bal.on_hand >= v_res.qty and v_bal.reserved >= v_res.qty then
      update public.inventory_balances
      set on_hand = on_hand - v_res.qty,
          reserved = reserved - v_res.qty
      where id = v_bal.id;

      insert into public.inventory_movements (
        movement_type, classification, signed_qty,
        variant_id, location_id, batch_id,
        reference_type, reference_id, reference_no, actor_id, reason
      )
      values (
        'sale', 'sellable', -v_res.qty,
        v_res.variant_id, v_res.location_id, v_res.batch_id,
        'online_delivery', v_fulfillment.id, v_order_id, app.actor_id(),
        'Online delivery dispatch'
      );
    end if;

    update public.stock_reservations
    set status = 'consumed'
    where id = v_res.id;
  end loop;

  update public.online_delivery_fulfillments
  set status = 'dispatched'
  where id = v_fulfillment.id;

  return jsonb_build_object(
    'fulfillment_id', v_fulfillment.id,
    'external_order_id', v_order_id,
    'status', 'dispatched'
  );
end;
$$;

revoke all on function public.system_reserve_online_delivery(text, jsonb, text)
  from public, anon, authenticated;
grant execute on function public.system_reserve_online_delivery(text, jsonb, text)
  to service_role;

revoke all on function public.system_release_online_delivery(text)
  from public, anon, authenticated;
grant execute on function public.system_release_online_delivery(text)
  to service_role;

revoke all on function public.dispatch_online_delivery(text)
  from public, anon, authenticated;
grant execute on function public.dispatch_online_delivery(text)
  to authenticated;
