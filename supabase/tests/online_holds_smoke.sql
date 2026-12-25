-- Real-PostgreSQL smoke test for the online hold lifecycle. Safe to run:
-- everything is rolled back. Usage: psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/online_holds_smoke.sql

begin;

do $$
declare
  v_loc uuid;
  v_variant uuid;
  v_batch uuid;
  v_hold jsonb;
  v_result jsonb;
  v_on_hand integer;
  v_reserved integer;
  v_count integer;
begin
  select id into v_loc
  from public.locations
  where is_active and not is_system and online_fulfillment_enabled
  order by (type = 'warehouse') desc, created_at
  limit 1;
  if v_loc is null then
    raise exception 'No online fulfillment location configured';
  end if;

  insert into public.products (name)
  values ('ZZ Online Hold Smoke') returning id into v_variant;
  insert into public.product_variants (product_id, sku, name)
  values (v_variant, 'ZZ-HOLD-SMOKE', 'ZZ Hold Smoke') returning id into v_variant;
  insert into public.external_product_mappings (external_product_id, external_variant_id, variant_id)
  values ('zz-smoke-prod', 'zz-smoke-ext', v_variant);
  insert into public.product_batches (variant_id, batch_no, expiry_date, received_at)
  values (v_variant, 'ZZB1', (now() at time zone 'Asia/Kolkata')::date + 30, now())
  returning id into v_batch;
  insert into public.inventory_balances (
    variant_id, location_id, batch_id, classification, on_hand_qty, reserved_qty, avg_unit_cost
  ) values (v_variant, v_loc, v_batch, 'sellable', 5, 0, 100);

  v_hold := public.online_reserve_hold(
    'zz-smoke-order-1',
    jsonb_build_array(jsonb_build_object('external_variant_id', 'zz-smoke-ext', 'qty', 2)),
    v_loc, 20, 'zz-smoke-reserve-1'
  );
  if v_hold ->> 'status' <> 'held' then
    raise exception 'Reserve did not hold: %', v_hold;
  end if;

  select reserved_qty into v_reserved from public.inventory_balances
  where variant_id = v_variant and location_id = v_loc;
  if v_reserved <> 2 then
    raise exception 'Reserved quantity expected 2, got %', v_reserved;
  end if;

  v_result := public.online_reserve_hold(
    'zz-smoke-order-1',
    jsonb_build_array(jsonb_build_object('external_variant_id', 'zz-smoke-ext', 'qty', 2)),
    v_loc, 20, 'zz-smoke-reserve-1'
  );
  if (v_result ->> 'status') <> 'held' then
    raise exception 'Reserve replay expected held';
  end if;

  v_result := public.online_commit_hold('zz-smoke-order-1', 'pay_zz_1', 'zz-smoke-commit-1');
  if v_result ->> 'status' <> 'committed' then
    raise exception 'Commit failed: %', v_result;
  end if;

  v_result := public.online_consume_hold('zz-smoke-order-1', 'dispatch', 'zz-smoke-consume-1');
  if v_result ->> 'status' <> 'consumed' then
    raise exception 'Consume failed: %', v_result;
  end if;

  select on_hand_qty, reserved_qty into v_on_hand, v_reserved
  from public.inventory_balances
  where variant_id = v_variant and location_id = v_loc;
  if v_on_hand <> 3 or v_reserved <> 0 then
    raise exception 'Consume balances wrong: on_hand %, reserved %', v_on_hand, v_reserved;
  end if;

  v_result := public.online_reserve_hold(
    'zz-smoke-order-2',
    jsonb_build_array(jsonb_build_object('external_variant_id', 'zz-smoke-ext', 'qty', 1)),
    v_loc, 20, 'zz-smoke-reserve-2'
  );
  v_result := public.online_release_hold('zz-smoke-order-2', 'zz-smoke-release-2');
  if v_result ->> 'status' <> 'released' then
    raise exception 'Release failed: %', v_result;
  end if;

  v_result := public.online_reserve_hold(
    'zz-smoke-order-3',
    jsonb_build_array(jsonb_build_object('external_variant_id', 'zz-smoke-ext', 'qty', 1)),
    v_loc, 20, 'zz-smoke-reserve-3'
  );
  update public.online_stock_holds
  set expires_at = now() - interval '1 minute'
  where external_order_id = 'zz-smoke-order-3';
  perform public.expire_online_holds(200);

  select on_hand_qty, reserved_qty into v_on_hand, v_reserved
  from public.inventory_balances
  where variant_id = v_variant and location_id = v_loc;
  if v_on_hand <> 3 or v_reserved <> 0 then
    raise exception 'Expiry balances wrong: on_hand %, reserved %', v_on_hand, v_reserved;
  end if;

  begin
    perform public.online_reserve_hold(
      'zz-smoke-order-4',
      jsonb_build_array(jsonb_build_object('external_variant_id', 'zz-smoke-ext', 'qty', 99)),
      v_loc, 20, 'zz-smoke-reserve-4'
    );
    raise exception 'Expected insufficient stock';
  exception when others then
    if sqlerrm not like 'INSUFFICIENT_STOCK%' then raise; end if;
  end;

  select count(*) into v_count from public.integration_outbox
  where aggregate_id like 'zz-smoke-order-%';
  if v_count < 4 then
    raise exception 'Expected outbox rows, got %', v_count;
  end if;
end $$;

rollback;
