-- Phase 3.5 inter-branch transfer request smoke test. Runs inside a transaction
-- and rolls back.
--
--   set -a; source .env.local; set +a
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/phase35_smoke.sql
--
-- Asserts: a destination employee can request from a source they do not control;
-- request + approval move no stock; FEFO batch allocation; the requester cannot
-- approve; an approver can approve/reject at the source; source-side execution and
-- destination receipt complete the flow; network availability excludes in-transit
-- and expired stock; idempotent replay.

begin;

create temp table results (check_name text, passed boolean, detail text) on commit drop;
grant all on results to authenticated;

create temp table transit on commit drop as
select app.transit_location_id() as id;

-- Users: source executor, source approver, destination requester, destination receiver
-- (branch_manager: receiver has inventory.receive but no inventory.transfer).
insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at
) values
  ('11111111-1111-4111-8111-111111111111', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'p35-src@test.local', '', now(), now(), now()),
  ('12121212-1212-4212-8212-121212121212', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'p35-approver@test.local', '', now(), now(), now()),
  ('13131313-1313-4313-8313-131313131313', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'p35-requester@test.local', '', now(), now(), now()),
  ('14141414-1414-4414-8414-141414141414', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'p35-dest@test.local', '', now(), now(), now());

insert into public.user_roles (user_id, role_id)
select u.id, r.id
from (values
  ('11111111-1111-4111-8111-111111111111'::uuid, 'inventory_manager'),
  ('12121212-1212-4212-8212-121212121212'::uuid, 'branch_manager'),
  ('13131313-1313-4313-8313-131313131313'::uuid, 'branch_associate'),
  ('14141414-1414-4414-8414-141414141414'::uuid, 'branch_manager')
) as u(id, role_code)
join public.roles r on r.code = u.role_code;

insert into public.locations (id, code, name, type)
values
  ('22222222-2222-4222-8222-222222222222', 'P35-SRC', 'Request Source', 'warehouse'),
  ('33333333-3333-4333-8333-333333333333', 'P35-DST', 'Request Destination', 'branch');

insert into public.user_locations (user_id, location_id) values
  ('11111111-1111-4111-8111-111111111111', '22222222-2222-4222-8222-222222222222'),
  ('12121212-1212-4212-8212-121212121212', '22222222-2222-4222-8222-222222222222'),
  ('13131313-1313-4313-8313-131313131313', '33333333-3333-4333-8333-333333333333'),
  ('14141414-1414-4414-8414-141414141414', '33333333-3333-4333-8333-333333333333');

insert into public.brands (id, name) values ('44444444-4444-4444-8444-444444444444', 'P35 Brand');
insert into public.products (id, brand_id, name, track_batches, track_expiry)
values ('55555555-5555-4555-8555-555555555555', '44444444-4444-4444-8444-444444444444',
        'P35 Product', true, true);
insert into public.product_variants (id, product_id, sku, name, default_cost)
values ('66666666-6666-4666-8666-666666666666', '55555555-5555-4555-8555-555555555555',
        'P35-SKU-1', 'P35 Variant', 10.0000);

-- Two valid batches: earliest expiry 4 units, later expiry 6 units.
insert into public.product_batches (id, variant_id, batch_no, expiry_date)
values
  ('77777777-7777-4777-8777-777777777777', '66666666-6666-4666-8666-666666666666',
   'P35-EARLY', (current_date + 30)),
  ('78787878-7878-4878-8878-787878787878', '66666666-6666-4666-8666-666666666666',
   'P35-LATE', (current_date + 365));

create temp table req1 (result jsonb) on commit drop;
create temp table req2 (result jsonb) on commit drop;
grant all on req1, req2 to authenticated;

-- Seed 10 sellable units at the source (4 early batch, 6 late batch).
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);
select public.post_opening_balance(
  '22222222-2222-4222-8222-222222222222', '66666666-6666-4666-8666-666666666666',
  '77777777-7777-4777-8777-777777777777', null, 'sellable', 4, 10,
  'P35-OPEN-1', 'p35-open-1');
select public.post_opening_balance(
  '22222222-2222-4222-8222-222222222222', '66666666-6666-4666-8666-666666666666',
  '78787878-7878-4878-8878-787878787878', null, 'sellable', 6, 10,
  'P35-OPEN-2', 'p35-open-2');

-- Requester at the destination: can see the network, not the source balances.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"13131313-1313-4313-8313-131313131313","role":"authenticated"}', true);

insert into results
select 'requester sees active network locations',
  exists (select 1 from public.list_network_locations() where location_id = '22222222-2222-4222-8222-222222222222')
  and exists (select 1 from public.list_network_locations() where location_id = '33333333-3333-4333-8333-333333333333'),
  'source and destination listed';

insert into results
select 'network availability shows source stock without cost',
  (select available = 10 from public.list_network_availability('P35-SKU', '22222222-2222-4222-8222-222222222222')),
  'available=10 at source';

insert into results
select 'requester cannot read source balances directly',
  (select count(*) = 0 from public.inventory_balances
   where location_id = '22222222-2222-4222-8222-222222222222'),
  'RLS hides other branches';

-- Request 7 units: FEFO should split 4 early + 3 late.
insert into req1
select public.request_transfer(
  jsonb_build_object(
    'source_location_id', '22222222-2222-4222-8222-222222222222',
    'destination_location_id', '33333333-3333-4333-8333-333333333333',
    'reason', 'Branch top-up',
    'lines', jsonb_build_array(
      jsonb_build_object('variant_id', '66666666-6666-4666-8666-666666666666', 'qty', 7)
    )
  ),
  'p35-req-1'
);

-- Replay with the same key must return the same document without new lines.
select public.request_transfer(
  jsonb_build_object(
    'source_location_id', '22222222-2222-4222-8222-222222222222',
    'destination_location_id', '33333333-3333-4333-8333-333333333333',
    'reason', 'Branch top-up',
    'lines', jsonb_build_array(
      jsonb_build_object('variant_id', '66666666-6666-4666-8666-666666666666', 'qty', 7)
    )
  ),
  'p35-req-1'
);

-- The requester must not be able to approve their own request.
do $$
declare
  v_transfer uuid;
begin
  select (result ->> 'transfer_id')::uuid into v_transfer from req1;
  begin
    perform public.transition_transfer(v_transfer, 'approve', null, 'p35-req1-approve-self');
    insert into results values ('requester cannot approve', false, 'no error raised');
  exception when others then
    insert into results values ('requester cannot approve', sqlerrm like 'FORBIDDEN%', sqlerrm);
  end;
end $$;

-- Same-location request is rejected.
do $$
begin
  perform public.request_transfer(
    jsonb_build_object(
      'source_location_id', '33333333-3333-4333-8333-333333333333',
      'destination_location_id', '33333333-3333-4333-8333-333333333333',
      'reason', 'Same place',
      'lines', jsonb_build_array(
        jsonb_build_object('variant_id', '66666666-6666-4666-8666-666666666666', 'qty', 1)
      )
    ),
    'p35-req-same-location'
  );
  insert into results values ('same-location request rejected', false, 'no error raised');
exception when others then
  insert into results values ('same-location request rejected', sqlerrm like 'VALIDATION_FAILED%', sqlerrm);
end $$;

reset role;
insert into results
select 'request creates a requested document with FEFO lines',
  (select status = 'requested' from public.stock_transfers
   where id = (select (result ->> 'transfer_id')::uuid from req1))
  and (select count(*) = 2 from public.stock_transfer_items
       where transfer_id = (select (result ->> 'transfer_id')::uuid from req1))
  and (select requested_qty = 4 from public.stock_transfer_items
       where transfer_id = (select (result ->> 'transfer_id')::uuid from req1)
         and batch_id = '77777777-7777-4777-8777-777777777777')
  and (select requested_qty = 3 from public.stock_transfer_items
       where transfer_id = (select (result ->> 'transfer_id')::uuid from req1)
         and batch_id = '78787878-7878-4878-8878-787878787878'),
  'status=requested, 4 early + 3 late';

insert into results
select 'idempotent replay does not duplicate the request',
  (select count(*) = 1 from public.stock_transfers
   where id = (select (result ->> 'transfer_id')::uuid from req1))
  and (select count(*) = 2 from public.stock_transfer_items
       where transfer_id = (select (result ->> 'transfer_id')::uuid from req1)),
  'one document, two lines';

insert into results
select 'request and approval move no stock',
  (select sum(on_hand_qty) = 10 and sum(reserved_qty) = 0 from public.inventory_balances
   where variant_id = '66666666-6666-4666-8666-666666666666'
     and location_id = '22222222-2222-4222-8222-222222222222'),
  'source on_hand=10 reserved=0';

insert into results
select 'request is audited with actor and reason',
  exists (
    select 1 from public.audit_logs
    where action = 'transfer.requested'
      and entity_id = (select (result ->> 'transfer_id')::uuid from req1)
      and actor_id = '13131313-1313-4313-8313-131313131313'
  )
  and (select reason = 'Branch top-up' from public.stock_transfers
       where id = (select (result ->> 'transfer_id')::uuid from req1)),
  'transfer.requested audit row + document reason';

-- The source approver (branch_manager) approves.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"12121212-1212-4212-8212-121212121212","role":"authenticated"}', true);
select public.transition_transfer(
  (select (result ->> 'transfer_id')::uuid from req1), 'approve', null, 'p35-req1-approve');

-- The destination branch manager cannot approve a source they lack access to.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"14141414-1414-4414-8414-141414141414","role":"authenticated"}', true);
do $$
begin
  perform public.transition_transfer(
    (select (result ->> 'transfer_id')::uuid from req1), 'approve', null, 'p35-req1-approve-dest');
  insert into results values ('non-source approver denied', false, 'no error raised');
exception when others then
  insert into results values ('non-source approver denied', sqlerrm like 'LOCATION_FORBIDDEN%', sqlerrm);
end $$;

reset role;
insert into results
select 'approval advances requested → approved without stock',
  (select status = 'approved' from public.stock_transfers
   where id = (select (result ->> 'transfer_id')::uuid from req1))
  and (select sum(on_hand_qty) = 10 and sum(reserved_qty) = 0 from public.inventory_balances
       where variant_id = '66666666-6666-4666-8666-666666666666'
         and location_id = '22222222-2222-4222-8222-222222222222'),
  'approved, source stock unchanged';

-- Source executor reserves, packs and dispatches.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}', true);
select public.reserve_transfer(
  (select (result ->> 'transfer_id')::uuid from req1), 'p35-req1-reserve');
select public.transition_transfer(
  (select (result ->> 'transfer_id')::uuid from req1), 'pack', null, 'p35-req1-pack');
select public.dispatch_transfer(
  (select (result ->> 'transfer_id')::uuid from req1), 'p35-req1-dispatch');

-- Destination receiver receives all 7.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"14141414-1414-4414-8414-141414141414","role":"authenticated"}', true);
select public.receive_transfer(
  jsonb_build_object(
    'transfer_id', (select (result ->> 'transfer_id')::uuid from req1),
    'lines', (
      select jsonb_agg(jsonb_build_object(
        'item_id', i.id, 'received_qty', i.dispatched_qty, 'damaged_qty', 0
      ))
      from public.stock_transfer_items i
      where i.transfer_id = (select (result ->> 'transfer_id')::uuid from req1)
    )
  ),
  'p35-req1-receive'
);

reset role;
insert into results
select 'cross-location flow completes and conserves stock',
  (select status = 'received' from public.stock_transfers
   where id = (select (result ->> 'transfer_id')::uuid from req1))
  and (select sum(on_hand_qty) = 10 from public.inventory_balances
       where variant_id = '66666666-6666-4666-8666-666666666666')
  and (select sum(on_hand_qty) = 7 from public.inventory_balances
       where variant_id = '66666666-6666-4666-8666-666666666666'
         and location_id = '33333333-3333-4333-8333-333333333333')
  and (select coalesce(sum(on_hand_qty), 0) = 0 from public.inventory_balances
       where variant_id = '66666666-6666-4666-8666-666666666666'
         and location_id = (select id from transit)),
  'dest=7, total=10, transit=0';

insert into results
select 'transfer ledger groups still net to zero',
  not exists (
    select 1 from public.inventory_movements m
    where m.reference_type = 'stock_transfer'
    group by m.movement_group_id
    having sum(m.signed_qty) <> 0
  ),
  'each internal movement group nets to zero';

-- Second request: approver rejects with a reason.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"13131313-1313-4313-8313-131313131313","role":"authenticated"}', true);
insert into req2
select public.request_transfer(
  jsonb_build_object(
    'source_location_id', '22222222-2222-4222-8222-222222222222',
    'destination_location_id', '33333333-3333-4333-8333-333333333333',
    'reason', 'Extra request',
    'lines', jsonb_build_array(
      jsonb_build_object('variant_id', '66666666-6666-4666-8666-666666666666', 'qty', 1)
    )
  ),
  'p35-req-2'
);

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"12121212-1212-4212-8212-121212121212","role":"authenticated"}', true);
select public.transition_transfer(
  (select (result ->> 'transfer_id')::uuid from req2), 'reject', 'Not enough margin', 'p35-req2-reject');

reset role;
insert into results
select 'approver rejection cancels without moving stock',
  (select status = 'cancelled' from public.stock_transfers
   where id = (select (result ->> 'transfer_id')::uuid from req2))
  and (select sum(on_hand_qty) = 10 from public.inventory_balances
       where variant_id = '66666666-6666-4666-8666-666666666666')
  and exists (
    select 1 from public.audit_logs
    where action = 'transfer.reject'
      and entity_id = (select (result ->> 'transfer_id')::uuid from req2)
      and reason = 'Not enough margin'
  ),
  'cancelled, stock unchanged, reason audited';

-- Availability excludes in-transit stock and expired batches.
insert into public.product_batches (id, variant_id, batch_no, expiry_date)
values ('79797979-7979-4979-8979-797979797979', '66666666-6666-4666-8666-666666666666',
        'P35-EXPIRED', (current_date - 10));
insert into public.inventory_balances (
  variant_id, location_id, batch_id, classification, on_hand_qty, avg_unit_cost
) values (
  '66666666-6666-4666-8666-666666666666', '22222222-2222-4222-8222-222222222222',
  '79797979-7979-4979-8979-797979797979', 'sellable', 5, 10
);
insert into public.inventory_balances (
  variant_id, location_id, batch_id, classification, on_hand_qty, avg_unit_cost
) values (
  '66666666-6666-4666-8666-666666666666', (select id from transit),
  null, 'sellable', 9, 10
);

set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"13131313-1313-4313-8313-131313131313","role":"authenticated"}', true);
insert into results
select 'availability excludes expired and in-transit stock',
  (select available = 3 from public.list_network_availability(
     'P35-SKU', '22222222-2222-4222-8222-222222222222'))
  and not exists (
    select 1 from public.list_network_availability('P35-SKU', null)
    where location_type = 'in_transit'
  ),
  'source sellable=3 (late batch), no transit rows';

select check_name, passed, detail from results order by check_name;
rollback;
