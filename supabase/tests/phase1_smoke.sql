-- Phase 1 database smoke test. Runs inside a transaction and rolls back, so it
-- leaves no data. Use psql so the transaction is honoured:
--
--   set -a; source .env.local; set +a
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/phase1_smoke.sql
--
-- Not pgTAP: Docker/local pgTAP is unavailable on this machine. It asserts the
-- Phase 1 invariants that matter most.

begin;

create temp table results (check_name text, passed boolean, detail text) on commit drop;
grant all on results to authenticated;

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at
) values (
  '11111111-1111-1111-1111-111111111111',
  '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'smoke@test.local', '',
  now(), now(), now()
);

-- The on_auth_user_created trigger creates the profile.
insert into public.user_roles (user_id, role_id)
select '11111111-1111-1111-1111-111111111111', id
from public.roles where code = 'inventory_manager';

insert into public.locations (id, code, name, type)
values
  ('22222222-2222-2222-2222-222222222222', 'TEST-WH', 'Test Warehouse', 'warehouse'),
  ('22222222-2222-2222-2222-222222222223', 'TEST-OTHER', 'Other Warehouse', 'warehouse'),
  ('22222222-2222-2222-2222-222222222224', 'TEST-DEST', 'Destination Branch', 'branch');

insert into public.user_locations (user_id, location_id)
values
  ('11111111-1111-1111-1111-111111111111', '22222222-2222-2222-2222-222222222222');

-- A second owner runs the cross-location transfer: single-location accounts
-- cannot hold both ends of a transfer (Phase 3.7).
insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at
) values (
  '11111111-1111-1111-1111-111111111112',
  '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'smoke-owner@test.local', '',
  now(), now(), now()
);
insert into public.user_roles (user_id, role_id)
select '11111111-1111-1111-1111-111111111112', id
from public.roles where code = 'owner';

insert into public.brands (id, name) values ('33333333-3333-3333-3333-333333333333', 'Test Brand');

insert into public.products (id, brand_id, name, track_batches, track_expiry, default_cost)
values ('44444444-4444-4444-4444-444444444444', '33333333-3333-3333-3333-333333333333',
        'Test Product', true, true, 5.0000);

insert into public.product_variants (id, product_id, sku, name, default_cost)
values ('55555555-5555-5555-5555-555555555555', '44444444-4444-4444-4444-444444444444',
        'TEST-SKU-1', 'Test Variant', 5.0000);

insert into public.product_batches (id, variant_id, batch_no, expiry_date, received_at)
values
  ('66666666-6666-6666-6666-666666666666', '55555555-5555-5555-5555-555555555555',
   'BATCH-1', current_date + 365, now()),
  ('66666666-6666-6666-6666-666666666667', '55555555-5555-5555-5555-555555555555',
   'BATCH-EXPIRED', current_date - 1, now());

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}',
  true
);

select public.create_catalog_item(
  '{"product":{"name":"Smoke RPC Product","brand_name":"Smoke Brand","track_batches":true,"track_expiry":true,"gst_rate":18},"variant":{"sku":"SMOKE-RPC-1","name":"Smoke RPC Variant"},"barcode":{"barcode":"890000000001","kind":"manufacturer"},"batch":{"batch_no":"SMOKE-B1","expiry_date":"2027-12-31"}}'::jsonb,
  'smoke-catalog-1'
);

select public.create_catalog_item(
  '{"product":{"name":"Smoke RPC Product","brand_name":"Smoke Brand","track_batches":true,"track_expiry":true,"gst_rate":18},"variant":{"sku":"SMOKE-RPC-1","name":"Smoke RPC Variant"},"barcode":{"barcode":"890000000001","kind":"manufacturer"},"batch":{"batch_no":"SMOKE-B1","expiry_date":"2027-12-31"}}'::jsonb,
  'smoke-catalog-1'
);

insert into results
select 'catalogue RPC is idempotent',
  count(*) = 1,
  format('variant rows=%s', count(*))
from public.product_variants where sku = 'SMOKE-RPC-1';

select public.post_opening_balance(
  '22222222-2222-2222-2222-222222222222',
  '55555555-5555-5555-5555-555555555555',
  '66666666-6666-6666-6666-666666666666',
  null, 'sellable', 10, 5.0000, 'OPEN-1', 'smoke-open-1'
);

select public.post_opening_balance(
  '22222222-2222-2222-2222-222222222222',
  '55555555-5555-5555-5555-555555555555',
  '66666666-6666-6666-6666-666666666666',
  null, 'sellable', 10, 5.0000, 'OPEN-1', 'smoke-open-1'
);

select public.post_purchase_receipt(
  '22222222-2222-2222-2222-222222222222',
  '[{"variant_id":"55555555-5555-5555-5555-555555555555","batch_id":"66666666-6666-6666-6666-666666666666","qty":5,"unit_cost":6}]'::jsonb,
  'GRN-1', 'smoke-receipt-1'
);

select public.create_stock_adjustment(
  '22222222-2222-2222-2222-222222222222',
  '[{"variant_id":"55555555-5555-5555-5555-555555555555","batch_id":"66666666-6666-6666-6666-666666666666","qty_delta":-3}]'::jsonb,
  'Damaged units', 'ADJ-SMOKE-1', 'smoke-adj-create-1'
);
select public.transition_stock_adjustment(
  (select id from public.stock_adjustments where reference_no = 'ADJ-SMOKE-1'),
  'approve', null, 'smoke-adj-1'
);

select public.reserve_stock(
  '22222222-2222-2222-2222-222222222222',
  '55555555-5555-5555-5555-555555555555',
  '66666666-6666-6666-6666-666666666666',
  4, 'transfer', '77777777-7777-7777-7777-777777777777', null,
  'smoke-reserve-1'
);

insert into results
select 'reservation increases reserved only',
  on_hand_qty = 12 and reserved_qty = 4,
  format('on_hand=%s reserved=%s', on_hand_qty, reserved_qty)
from public.inventory_balances
where variant_id = '55555555-5555-5555-5555-555555555555';

select public.release_reservation(
  (select id from public.stock_reservations
   where reference_id = '77777777-7777-7777-7777-777777777777'),
  'smoke-release-1'
);

insert into results
select 'release restores reserved to zero',
  on_hand_qty = 12 and reserved_qty = 0,
  format('on_hand=%s reserved=%s', on_hand_qty, reserved_qty)
from public.inventory_balances
where variant_id = '55555555-5555-5555-5555-555555555555';

insert into results
select 'ledger reconciles with balance',
  sum(signed_qty) = 12 and count(*) = 3,
  format('sum=%s rows=%s', sum(signed_qty), count(*))
from public.inventory_movements
where variant_id = '55555555-5555-5555-5555-555555555555';

insert into results
select 'weighted average cost',
  avg_unit_cost = round((10 * 5.0 + 5 * 6.0) / 15, 4),
  avg_unit_cost::text
from public.inventory_balances
where variant_id = '55555555-5555-5555-5555-555555555555';

insert into results
select 'idempotent replay did not double stock',
  (select on_hand_qty = 12 from public.inventory_balances
   where variant_id = '55555555-5555-5555-5555-555555555555'),
  'expected 12';

do $$
begin
  perform public.post_opening_balance(
    '22222222-2222-2222-2222-222222222222',
    '55555555-5555-5555-5555-555555555555',
    '66666666-6666-6666-6666-666666666667',
    null, 'sellable', 1, 5.0, 'EXP', 'smoke-expired-1'
  );
  insert into results values ('expired batch rejected', false, 'no error raised');
exception when others then
  insert into results values ('expired batch rejected', sqlerrm like 'BATCH_EXPIRED%', sqlerrm);
end $$;

do $$
begin
  perform public.create_stock_adjustment(
    '22222222-2222-2222-2222-222222222222',
    '[{"variant_id":"55555555-5555-5555-5555-555555555555","batch_id":"66666666-6666-6666-6666-666666666666","qty_delta":-999}]'::jsonb,
    'oversell', 'ADJ-OVERSELL', 'smoke-oversell-create'
  );
  perform public.transition_stock_adjustment(
    (select id from public.stock_adjustments where reference_no = 'ADJ-OVERSELL'),
    'approve', null, 'smoke-oversell-1'
  );
  insert into results values ('oversell rejected', false, 'no error raised');
exception when others then
  insert into results values ('oversell rejected', sqlerrm like 'INSUFFICIENT_STOCK%', sqlerrm);
end $$;

do $$
begin
  perform public.post_opening_balance(
    '22222222-2222-2222-2222-222222222223',
    '55555555-5555-5555-5555-555555555555',
    '66666666-6666-6666-6666-666666666666',
    null, 'sellable', 1, 5.0, 'OTHER', 'smoke-other-1'
  );
  insert into results values ('other location denied', false, 'no error raised');
exception when others then
  insert into results values ('other location denied', sqlerrm like 'LOCATION_FORBIDDEN%', sqlerrm);
end $$;

do $$
begin
  insert into public.inventory_movements (
    movement_type, signed_qty, variant_id, location_id
  ) values (
    'adjustment', 1, '55555555-5555-5555-5555-555555555555',
    '22222222-2222-2222-2222-222222222222'
  );
  insert into results values ('direct ledger write denied', false, 'insert succeeded');
exception when others then
  insert into results values ('direct ledger write denied', true, sqlerrm);
end $$;

do $$
begin
  update public.inventory_balances set on_hand_qty = on_hand_qty;
  insert into results values ('direct balance write denied', false, 'update succeeded');
exception when others then
  insert into results values ('direct balance write denied', true, sqlerrm);
end $$;

do $$
begin
  perform app.apply_balance_delta(
    '55555555-5555-5555-5555-555555555555',
    '22222222-2222-2222-2222-222222222222',
    '66666666-6666-6666-6666-666666666666',
    null, 'sellable', 1, 5.0, 'adjustment', gen_random_uuid(),
    'adjustment', null, null, null
  );
  insert into results values ('direct helper call denied', false, 'call succeeded');
exception when insufficient_privilege then
  insert into results values ('direct helper call denied', true, sqlerrm);
when others then
  insert into results values ('direct helper call denied', false, sqlerrm);
end $$;

-- Cross-location transfer runs as the owner, who has every location.
select set_config(
  'request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111112","role":"authenticated"}', true
);

create temp table transfer_result on commit drop as
select public.post_transfer(
  '22222222-2222-2222-2222-222222222222',
  '22222222-2222-2222-2222-222222222224',
  '[{"variant_id":"55555555-5555-5555-5555-555555555555","batch_id":"66666666-6666-6666-6666-666666666666","qty":3}]'::jsonb,
  'TRF-1', 'Smoke transfer', 'smoke-transfer-1'
) as result;

insert into results
select 'transfer moves stock between locations',
  (select on_hand_qty = 9 from public.inventory_balances
   where variant_id = '55555555-5555-5555-5555-555555555555'
     and location_id = '22222222-2222-2222-2222-222222222222')
  and (select on_hand_qty = 3 from public.inventory_balances
       where variant_id = '55555555-5555-5555-5555-555555555555'
         and location_id = '22222222-2222-2222-2222-222222222224'),
  'source=9 destination=3';

insert into results
select 'transfer conserves total stock',
  sum(on_hand_qty) = 12,
  format('total=%s', sum(on_hand_qty))
from public.inventory_balances
where variant_id = '55555555-5555-5555-5555-555555555555';

insert into results
select 'transfer ledger records source and destination',
  count(*) = 2
  and bool_and(source_location_id = '22222222-2222-2222-2222-222222222222')
  and bool_and(destination_location_id = '22222222-2222-2222-2222-222222222224'),
  format('rows=%s', count(*))
from public.inventory_movements
where movement_group_id = (
  select (result ->> 'movement_group_id')::uuid from transfer_result
);

insert into results
select 'transfer log groups the transfer',
  count(*) = 1,
  format('groups=%s', count(*))
from public.transfer_log
where movement_group_id = (
  select (result ->> 'movement_group_id')::uuid from transfer_result
);

do $$
begin
  perform set_config(
    'request.jwt.claims',
    '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true
  );
  perform public.post_transfer(
    '22222222-2222-2222-2222-222222222222',
    '22222222-2222-2222-2222-222222222223',
    '[{"variant_id":"55555555-5555-5555-5555-555555555555","batch_id":"66666666-6666-6666-6666-666666666666","qty":1}]'::jsonb,
    null, null, 'smoke-transfer-denied-1'
  );
  insert into results values ('transfer to unassigned location denied', false, 'no error raised');
exception when others then
  insert into results values ('transfer to unassigned location denied', sqlerrm like 'LOCATION_FORBIDDEN%', sqlerrm);
end $$;

reset role;
select check_name, passed, detail from results order by check_name;
rollback;
