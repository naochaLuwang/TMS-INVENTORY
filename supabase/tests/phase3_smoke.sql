-- Phase 3 two-phase transfer smoke test. Runs inside a transaction and rolls back.
--
--   set -a; source .env.local; set +a
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/phase3_smoke.sql
--
-- Asserts reserve → dispatch → receive conservation, partial + damaged receipt,
-- over-receipt rejection, idempotent replay, discrepancy close, cancellation, and
-- that every transfer ledger group sums to zero.

begin;

create temp table results (check_name text, passed boolean, detail text) on commit drop;
grant all on results to authenticated;

create temp table transit on commit drop as
select app.transit_location_id() as id;

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at
) values (
  '11111111-1111-4111-8111-111111111111',
  '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'transfers@test.local', '',
  now(), now(), now()
);

insert into public.user_roles (user_id, role_id)
select '11111111-1111-4111-8111-111111111111', id
from public.roles where code = 'owner';

insert into public.locations (id, code, name, type)
values
  ('22222222-2222-4222-8222-222222222222', 'T-SRC', 'Transfer Source', 'warehouse'),
  ('33333333-3333-4333-8333-333333333333', 'T-DST', 'Transfer Destination', 'branch');

insert into public.brands (id, name)
values ('44444444-4444-4444-8444-444444444444', 'Transfer Brand');
insert into public.products (id, brand_id, name, track_batches, track_expiry)
values (
  '55555555-5555-4555-8555-555555555555',
  '44444444-4444-4444-8444-444444444444',
  'Transfer Product', true, true
);
insert into public.product_variants (id, product_id, sku, name, default_cost)
values (
  '66666666-6666-4666-8666-666666666666',
  '55555555-5555-4555-8555-555555555555',
  'T-SKU-1', 'Transfer Variant', 10.0000
);
insert into public.product_batches (id, variant_id, batch_no, expiry_date)
values (
  '77777777-7777-4777-8777-777777777777',
  '66666666-6666-4666-8666-666666666666',
  'T-B1', (current_date + 365)
);

create temp table t1 (result jsonb) on commit drop;
create temp table t2 (result jsonb) on commit drop;
create temp table t3 (result jsonb) on commit drop;
grant all on t1, t2, t3 to authenticated;

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"11111111-1111-4111-8111-111111111111","role":"authenticated"}',
  true
);

-- Seed 20 units at the source.
select public.post_opening_balance(
  '22222222-2222-4222-8222-222222222222',
  '66666666-6666-4666-8666-666666666666',
  '77777777-7777-4777-8777-777777777777',
  null, 'sellable', 20, 10,
  'T-OPEN-1', 'smoke3-open-1'
);

-- Transfer 1: 5 units, full receive with one damaged unit.
insert into t1
select public.create_transfer(
  jsonb_build_object(
    'source_location_id', '22222222-2222-4222-8222-222222222222',
    'destination_location_id', '33333333-3333-4333-8333-333333333333',
    'reference_no', 'T-REF-1',
    'lines', jsonb_build_array(
      jsonb_build_object(
        'variant_id', '66666666-6666-4666-8666-666666666666',
        'batch_id', '77777777-7777-4777-8777-777777777777',
        'qty', 5
      )
    )
  ),
  'smoke3-t1-create-1'
);

select public.transition_transfer(
  (select (result ->> 'transfer_id')::uuid from t1), 'submit', null, 'smoke3-t1-submit-1'
);
select public.transition_transfer(
  (select (result ->> 'transfer_id')::uuid from t1), 'approve', null, 'smoke3-t1-approve-1'
);
select public.reserve_transfer(
  (select (result ->> 'transfer_id')::uuid from t1), 'smoke3-t1-reserve-1'
);
select public.transition_transfer(
  (select (result ->> 'transfer_id')::uuid from t1), 'pack', null, 'smoke3-t1-pack-1'
);
select public.dispatch_transfer(
  (select (result ->> 'transfer_id')::uuid from t1), 'smoke3-t1-dispatch-1'
);
-- Replay dispatch with the same key after the state advanced: must return the stored
-- result, not raise, and must not move stock twice.
select public.dispatch_transfer(
  (select (result ->> 'transfer_id')::uuid from t1), 'smoke3-t1-dispatch-1'
);
select public.receive_transfer(
  jsonb_build_object(
    'transfer_id', (select (result ->> 'transfer_id')::uuid from t1),
    'lines', jsonb_build_array(
      jsonb_build_object(
        'item_id', (select i.id from public.stock_transfer_items i
                    where i.transfer_id = (select (result ->> 'transfer_id')::uuid from t1)),
        'received_qty', 3, 'damaged_qty', 0
      )
    )
  ),
  'smoke3-t1-receive-1'
);

do $$
declare
  v_transfer uuid;
  v_item uuid;
begin
  select (result ->> 'transfer_id')::uuid into v_transfer from t1;
  select id into v_item from public.stock_transfer_items where transfer_id = v_transfer;
  begin
    perform public.receive_transfer(
      jsonb_build_object(
        'transfer_id', v_transfer,
        'lines', jsonb_build_array(
          jsonb_build_object('item_id', v_item, 'received_qty', 5, 'damaged_qty', 0)
        )
      ),
      'smoke3-t1-over-1'
    );
    insert into results values ('over-receipt rejected', false, 'no error raised');
  exception when others then
    insert into results values ('over-receipt rejected', sqlerrm like 'OVERRECEIPT%', sqlerrm);
  end;
end $$;

-- Now receive the remaining 2 (1 sellable, 1 damaged).
select public.receive_transfer(
  jsonb_build_object(
    'transfer_id', (select (result ->> 'transfer_id')::uuid from t1),
    'lines', jsonb_build_array(
      jsonb_build_object(
        'item_id', (select i.id from public.stock_transfer_items i
                    where i.transfer_id = (select (result ->> 'transfer_id')::uuid from t1)),
        'received_qty', 1, 'damaged_qty', 1
      )
    )
  ),
  'smoke3-t1-receive-2'
);

insert into results
select 'transfer rows are readable by an authorised member',
  (select count(*) = 1 from public.stock_transfers
   where id = (select (result ->> 'transfer_id')::uuid from t1))
  and (select count(*) >= 1 from public.stock_transfer_items
       where transfer_id = (select (result ->> 'transfer_id')::uuid from t1)),
  'select policies allow location-scoped reads';

reset role;

insert into results
select 'dispatch consumes the reservation and moves one line',
  (select on_hand_qty = 15 and reserved_qty = 0 from public.inventory_balances
   where variant_id = '66666666-6666-4666-8666-666666666666'
     and location_id = '22222222-2222-4222-8222-222222222222'
     and classification = 'sellable')
  and (select count(*) = 1 from public.stock_reservations
       where reference_type = 'stock_transfer'
         and reference_id = (select (result ->> 'transfer_id')::uuid from t1)
         and status = 'consumed')
  and (select dispatched_qty = 5 from public.stock_transfer_items
       where transfer_id = (select (result ->> 'transfer_id')::uuid from t1)),
  'source on_hand=15 reserved=0, reservation consumed';

insert into results
select 'approval workflow advances draft → requested → approved → picking → packed → in transit',
  (select count(distinct action) = 5 from public.audit_logs
   where entity_type = 'stock_transfer'
     and entity_id = (select (result ->> 'transfer_id')::uuid from t1)
     and action in (
       'transfer.submit', 'transfer.approve', 'transfer.reserved',
       'transfer.pack', 'transfer.dispatched'
     )),
  'submit, approve, reserve, pack, dispatch audited';

insert into results
select 'idempotent dispatch replay does not double stock',
  (select on_hand_qty = 4 from public.inventory_balances
   where variant_id = '66666666-6666-4666-8666-666666666666'
     and location_id = '33333333-3333-4333-8333-333333333333'
     and classification = 'sellable')
  and (select on_hand_qty = 1 from public.inventory_balances
       where variant_id = '66666666-6666-4666-8666-666666666666'
         and location_id = '33333333-3333-4333-8333-333333333333'
         and classification = 'damaged')
  and (select coalesce(sum(on_hand_qty), 0) = 0 from public.inventory_balances
       where variant_id = '66666666-6666-4666-8666-666666666666'
         and location_id = (select id from transit)),
  'dest sellable=4 damaged=1 transit=0';

insert into results
select 'full receipt marks transfer received',
  (select status = 'received' from public.stock_transfers
   where id = (select (result ->> 'transfer_id')::uuid from t1)),
  (select status::text from public.stock_transfers
   where id = (select (result ->> 'transfer_id')::uuid from t1));

insert into results
select 'failed over-receipt leaves transit unchanged',
  (select coalesce(sum(on_hand_qty), 0) = 0 from public.inventory_balances
   where variant_id = '66666666-6666-4666-8666-666666666666'
     and location_id = (select id from transit)),
  'transit drained after valid final receipt';

insert into results
select 'transfer conserves total stock',
  (select sum(on_hand_qty) = 20 from public.inventory_balances
   where variant_id = '66666666-6666-4666-8666-666666666666'),
  (select sum(on_hand_qty)::text from public.inventory_balances
   where variant_id = '66666666-6666-4666-8666-666666666666');

-- Transfer 2: dispatch 4, receive 1, then close with a short-shipment discrepancy.
set local role authenticated;
insert into t2
select public.create_transfer(
  jsonb_build_object(
    'source_location_id', '22222222-2222-4222-8222-222222222222',
    'destination_location_id', '33333333-3333-4333-8333-333333333333',
    'lines', jsonb_build_array(
      jsonb_build_object(
        'variant_id', '66666666-6666-4666-8666-666666666666',
        'batch_id', '77777777-7777-4777-8777-777777777777',
        'qty', 4
      )
    )
  ),
  'smoke3-t2-create-1'
);
select public.transition_transfer(
  (select (result ->> 'transfer_id')::uuid from t2), 'submit', null, 'smoke3-t2-submit-1'
);
select public.transition_transfer(
  (select (result ->> 'transfer_id')::uuid from t2), 'approve', null, 'smoke3-t2-approve-1'
);
select public.reserve_transfer(
  (select (result ->> 'transfer_id')::uuid from t2), 'smoke3-t2-reserve-1'
);
select public.transition_transfer(
  (select (result ->> 'transfer_id')::uuid from t2), 'pack', null, 'smoke3-t2-pack-1'
);
select public.dispatch_transfer(
  (select (result ->> 'transfer_id')::uuid from t2), 'smoke3-t2-dispatch-1'
);
select public.receive_transfer(
  jsonb_build_object(
    'transfer_id', (select (result ->> 'transfer_id')::uuid from t2),
    'lines', jsonb_build_array(
      jsonb_build_object(
        'item_id', (select i.id from public.stock_transfer_items i
                    where i.transfer_id = (select (result ->> 'transfer_id')::uuid from t2)),
        'received_qty', 1, 'damaged_qty', 0
      )
    )
  ),
  'smoke3-t2-receive-1'
);

reset role;
insert into results
select 'partial receipt marks transfer partially received',
  (select status = 'partially_received' from public.stock_transfers
   where id = (select (result ->> 'transfer_id')::uuid from t2))
  and (select on_hand_qty = 3 from public.inventory_balances
       where variant_id = '66666666-6666-4666-8666-666666666666'
         and location_id = (select id from transit)),
  'transit residual=3';

set local role authenticated;
select public.close_transfer(
  jsonb_build_object(
    'transfer_id', (select (result ->> 'transfer_id')::uuid from t2),
    'reason', 'Short shipment'
  ),
  'smoke3-t2-close-1'
);

reset role;
insert into results
select 'close returns residual to source and records discrepancy',
  (select status = 'closed' from public.stock_transfers
   where id = (select (result ->> 'transfer_id')::uuid from t2))
  and (select coalesce(sum(on_hand_qty), 0) = 0 from public.inventory_balances
       where variant_id = '66666666-6666-4666-8666-666666666666'
         and location_id = (select id from transit))
  and (select count(*) = 1 from public.transfer_discrepancies
       where transfer_id = (select (result ->> 'transfer_id')::uuid from t2)
         and qty = 3 and status = 'open'),
  'closed, transit=0, open discrepancy qty=3';

set local role authenticated;
select public.resolve_transfer_discrepancy(
  (select d.id from public.transfer_discrepancies d
   where d.transfer_id = (select (result ->> 'transfer_id')::uuid from t2)
     and d.status = 'open'),
  'Returned to source', 'smoke3-t2-resolve-1'
);
reset role;
insert into results
select 'discrepancy resolves with a reason',
  (select status = 'resolved' and resolved_at is not null from public.transfer_discrepancies
   where transfer_id = (select (result ->> 'transfer_id')::uuid from t2)),
  'open → resolved';

-- Transfer 3: reserve then cancel releases the reservation.
set local role authenticated;
insert into t3
select public.create_transfer(
  jsonb_build_object(
    'source_location_id', '22222222-2222-4222-8222-222222222222',
    'destination_location_id', '33333333-3333-4333-8333-333333333333',
    'lines', jsonb_build_array(
      jsonb_build_object(
        'variant_id', '66666666-6666-4666-8666-666666666666',
        'batch_id', '77777777-7777-4777-8777-777777777777',
        'qty', 2
      )
    )
  ),
  'smoke3-t3-create-1'
);
select public.transition_transfer(
  (select (result ->> 'transfer_id')::uuid from t3), 'submit', null, 'smoke3-t3-submit-1'
);
select public.transition_transfer(
  (select (result ->> 'transfer_id')::uuid from t3), 'approve', null, 'smoke3-t3-approve-1'
);
select public.reserve_transfer(
  (select (result ->> 'transfer_id')::uuid from t3), 'smoke3-t3-reserve-1'
);
select public.cancel_transfer(
  (select (result ->> 'transfer_id')::uuid from t3), 'smoke3-t3-cancel-1'
);

reset role;
insert into results
select 'cancel releases reservations without moving stock',
  (select status = 'cancelled' from public.stock_transfers
   where id = (select (result ->> 'transfer_id')::uuid from t3))
  and (select reserved_qty = 0 from public.inventory_balances
       where variant_id = '66666666-6666-4666-8666-666666666666'
         and location_id = '22222222-2222-4222-8222-222222222222'
         and classification = 'sellable')
  and (select count(*) = 0 from public.stock_reservations
       where reference_type = 'stock_transfer'
         and reference_id = (select (result ->> 'transfer_id')::uuid from t3)
         and status = 'active'),
  'cancelled, reserved=0, no active reservations';

insert into results
select 'transfer ledger groups sum to zero',
  not exists (
    select 1
    from public.inventory_movements m
    where m.reference_type = 'stock_transfer'
      and m.movement_type in ('transfer_dispatch', 'transfer_receipt', 'transfer_reject')
    group by m.movement_group_id
    having sum(m.signed_qty) <> 0
  ),
  'each internal movement group nets to zero';

insert into results
select 'ledger reconciles with balances',
  not exists (
    select 1
    from public.inventory_balances b
    left join public.inventory_movements m
      on m.variant_id = b.variant_id
     and m.location_id = b.location_id
     and m.batch_id is not distinct from b.batch_id
     and m.bin_id is not distinct from b.bin_id
     and m.classification = b.classification
    group by b.id, b.on_hand_qty
    having b.on_hand_qty <> coalesce(sum(m.signed_qty), 0)
  ),
  'balance = ledger for all rows';

select check_name, passed, detail from results order by check_name;
rollback;
