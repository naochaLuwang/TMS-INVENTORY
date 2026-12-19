-- Phase 3.9 transfer receiving smoke test. Runs inside a transaction and rolls
-- back.
--
--   set -a; source .env.local; set +a
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/phase38_transfer_receive.sql
--
-- Asserts a destination branch_manager can receive and close short without
-- inventory.transfer or access to the source, while a branch_associate cannot.

begin;

create temp table results (check_name text, passed boolean, detail text) on commit drop;
grant all on results to authenticated;

create temp table transit on commit drop as
select app.transit_location_id() as id;

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at
) values
  ('81111111-1111-4111-8111-111111111111', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'p38-owner@test.local', '', now(), now(), now()),
  ('82121212-1212-4212-8212-121212121212', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'p38-receiver@test.local', '', now(), now(), now()),
  ('83131313-1313-4313-8313-131313131313', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'p38-associate@test.local', '', now(), now(), now());

insert into public.user_roles (user_id, role_id)
select u.id, r.id
from (values
  ('81111111-1111-4111-8111-111111111111'::uuid, 'owner'),
  ('82121212-1212-4212-8212-121212121212'::uuid, 'branch_manager'),
  ('83131313-1313-4313-8313-131313131313'::uuid, 'branch_associate')
) as u(id, role_code)
join public.roles r on r.code = u.role_code;

insert into public.locations (id, code, name, type)
values
  ('82222222-2222-4222-8222-222222222222', 'P38-SRC', 'P38 Source', 'warehouse'),
  ('83333333-3333-4333-8333-333333333333', 'P38-DST', 'P38 Destination', 'branch');

insert into public.user_locations (user_id, location_id) values
  ('82121212-1212-4212-8212-121212121212', '83333333-3333-4333-8333-333333333333'),
  ('83131313-1313-4313-8313-131313131313', '83333333-3333-4333-8333-333333333333');

insert into public.brands (id, name) values ('84444444-4444-4444-8444-444444444444', 'P38 Brand');
insert into public.products (id, brand_id, name, track_batches, track_expiry)
values ('85555555-5555-4555-8555-555555555555', '84444444-4444-4444-8444-444444444444',
        'P38 Product', true, true);
insert into public.product_variants (id, product_id, sku, name, default_cost)
values ('86666666-6666-4666-8666-666666666666', '85555555-5555-4555-8555-555555555555',
        'P38-SKU', 'P38 Variant', 10.0000);
insert into public.product_batches (id, variant_id, batch_no, expiry_date)
values ('87777777-7777-4777-8777-777777777777', '86666666-6666-4666-8666-666666666666',
        'P38-B1', (current_date + 365));

create temp table t1 (result jsonb) on commit drop;
grant all on t1 to authenticated;

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"81111111-1111-4111-8111-111111111111","role":"authenticated"}', true);

select public.post_opening_balance(
  '82222222-2222-4222-8222-222222222222', '86666666-6666-4666-8666-666666666666',
  '87777777-7777-4777-8777-777777777777', null, 'sellable', 4, 10,
  'P38-OPEN', 'p38-open');

insert into t1
select public.create_transfer(
  jsonb_build_object(
    'source_location_id', '82222222-2222-4222-8222-222222222222',
    'destination_location_id', '83333333-3333-4333-8333-333333333333',
    'lines', jsonb_build_array(
      jsonb_build_object(
        'variant_id', '86666666-6666-4666-8666-666666666666',
        'batch_id', '87777777-7777-4777-8777-777777777777',
        'qty', 4
      )
    )
  ),
  'p38-create'
);

select public.transition_transfer(
  (select (result ->> 'transfer_id')::uuid from t1), 'submit', null, 'p38-submit');
select public.transition_transfer(
  (select (result ->> 'transfer_id')::uuid from t1), 'approve', null, 'p38-approve');
select public.reserve_transfer(
  (select (result ->> 'transfer_id')::uuid from t1), 'p38-reserve');
select public.transition_transfer(
  (select (result ->> 'transfer_id')::uuid from t1), 'pack', null, 'p38-pack');
select public.dispatch_transfer(
  (select (result ->> 'transfer_id')::uuid from t1), 'p38-dispatch');

-- A request-only associate cannot receive.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"83131313-1313-4313-8313-131313131313","role":"authenticated"}', true);
do $$
begin
  perform public.receive_transfer(
    jsonb_build_object(
      'transfer_id', (select (result ->> 'transfer_id')::uuid from t1),
      'lines', (
        select jsonb_agg(jsonb_build_object(
          'item_id', i.id, 'received_qty', i.dispatched_qty, 'damaged_qty', 0
        ))
        from public.stock_transfer_items i
        where i.transfer_id = (select (result ->> 'transfer_id')::uuid from t1)
      )
    ),
    'p38-associate-receive'
  );
  insert into results values ('associate cannot receive', false, 'no error raised');
exception when others then
  insert into results values ('associate cannot receive', sqlerrm like 'FORBIDDEN%', sqlerrm);
end $$;

reset role;
insert into results
select 'denied receive moves no stock',
  (select coalesce(sum(on_hand_qty), 0) = 4 from public.inventory_balances
   where variant_id = '86666666-6666-4666-8666-666666666666'
     and location_id = (select id from transit))
  and (select coalesce(sum(on_hand_qty), 0) = 0 from public.inventory_balances
       where variant_id = '86666666-6666-4666-8666-666666666666'
         and location_id = '83333333-3333-4333-8333-333333333333'),
  'transit=4, destination=0';

-- The destination branch manager receives 2 of 4.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"82121212-1212-4212-8212-121212121212","role":"authenticated"}', true);
select public.receive_transfer(
  jsonb_build_object(
    'transfer_id', (select (result ->> 'transfer_id')::uuid from t1),
    'lines', (
      select jsonb_agg(jsonb_build_object(
        'item_id', i.id, 'received_qty', 2, 'damaged_qty', 0
      ))
      from public.stock_transfer_items i
      where i.transfer_id = (select (result ->> 'transfer_id')::uuid from t1)
    )
  ),
  'p38-receive-partial'
);

-- The associate cannot close short either.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"83131313-1313-4313-8313-131313131313","role":"authenticated"}', true);
do $$
begin
  perform public.close_transfer(
    jsonb_build_object(
      'transfer_id', (select (result ->> 'transfer_id')::uuid from t1),
      'reason', 'Associate attempt'
    ),
    'p38-associate-close'
  );
  insert into results values ('associate cannot close', false, 'no error raised');
exception when others then
  insert into results values ('associate cannot close', sqlerrm like 'FORBIDDEN%', sqlerrm);
end $$;

-- The branch manager closes the 2-unit residual.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"82121212-1212-4212-8212-121212121212","role":"authenticated"}', true);
select public.close_transfer(
  jsonb_build_object(
    'transfer_id', (select (result ->> 'transfer_id')::uuid from t1),
    'reason', 'Short shipment at branch'
  ),
  'p38-close'
);

select public.resolve_transfer_discrepancy(
  (select d.id from public.transfer_discrepancies d
   where d.transfer_id = (select (result ->> 'transfer_id')::uuid from t1)
     and d.status = 'open'),
  'Supplier shortage accepted', 'p38-resolve'
);

reset role;
insert into results
select 'destination receiver closes and resolves short shipment',
  (select status = 'closed' from public.stock_transfers
   where id = (select (result ->> 'transfer_id')::uuid from t1))
  and (select count(*) = 1 from public.transfer_discrepancies
       where transfer_id = (select (result ->> 'transfer_id')::uuid from t1)
         and qty = 2 and status = 'resolved')
  and (select on_hand_qty = 2 from public.inventory_balances
       where variant_id = '86666666-6666-4666-8666-666666666666'
         and location_id = '83333333-3333-4333-8333-333333333333'
         and classification = 'sellable')
  and (select on_hand_qty = 2 from public.inventory_balances
       where variant_id = '86666666-6666-4666-8666-666666666666'
         and location_id = '82222222-2222-4222-8222-222222222222'
         and classification = 'sellable')
  and not exists (
    select 1 from public.inventory_balances
    where variant_id = '86666666-6666-4666-8666-666666666666'
      and location_id = (select id from transit)
      and on_hand_qty <> 0
  ),
  'closed, dest=2, source=2, discrepancy resolved';

insert into results
select 'receipt and close are audited under the branch manager',
  exists (
    select 1 from public.audit_logs
    where action = 'transfer.received'
      and entity_id = (select (result ->> 'transfer_id')::uuid from t1)
      and actor_id = '82121212-1212-4212-8212-121212121212'
  )
  and exists (
    select 1 from public.audit_logs
    where action = 'transfer.closed'
      and entity_id = (select (result ->> 'transfer_id')::uuid from t1)
      and actor_id = '82121212-1212-4212-8212-121212121212'
  ),
  'received + closed by destination receiver';

insert into results
select 'transfer ledger groups net to zero',
  not exists (
    select 1 from public.inventory_movements m
    where m.reference_type = 'stock_transfer'
    group by m.movement_group_id
    having sum(m.signed_qty) <> 0
  ),
  'each movement group sums to zero';

select check_name, passed, detail from results order by check_name;
rollback;
