-- Phase 2 procurement smoke test. Runs inside a transaction and rolls back.
--
--   set -a; source .env.local; set +a
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/phase2_smoke.sql
--
-- Asserts the procurement invariants: POs never move stock, only posted GRNs and
-- posted returns do, over-receipt/over-return are rejected, idempotent replay does
-- not double stock, and landed cost updates the moving average.

begin;

create temp table results (check_name text, passed boolean, detail text) on commit drop;
grant all on results to authenticated;

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at
) values (
  'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa',
  '00000000-0000-0000-0000-000000000000',
  'authenticated', 'authenticated', 'procurement@test.local', '',
  now(), now(), now()
);

insert into public.user_roles (user_id, role_id)
select 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', id
from public.roles where code = 'inventory_manager';

insert into public.locations (id, code, name, type)
values
  ('bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb', 'PROC-WH', 'Procurement WH', 'warehouse');

insert into public.user_locations (user_id, location_id)
values ('aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb');

insert into public.suppliers (id, code, name)
values ('cccccccc-cccc-4ccc-8ccc-cccccccccccc', 'SUP-SMOKE', 'Smoke Supplier');

insert into public.brands (id, name) values ('dddddddd-dddd-4ddd-8ddd-dddddddddddd', 'Smoke Brand');
insert into public.products (id, brand_id, name, track_batches, track_expiry)
values ('eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee', 'dddddddd-dddd-4ddd-8ddd-dddddddddddd',
        'Smoke Product', true, true);
insert into public.product_variants (id, product_id, sku, name, default_cost)
values ('ffffffff-ffff-4fff-8fff-ffffffffffff', 'eeeeeeee-eeee-4eee-8eee-eeeeeeeeeeee',
        'PROC-SKU-1', 'Proc Variant', 50.0000);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa","role":"authenticated"}',
  true
);

-- Requisition: create, submit, approve.
create temp table req on commit drop as
select public.create_purchase_requisition(
  '{"requested_for_location_id":"bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb","supplier_id":"cccccccc-cccc-4ccc-8ccc-cccccccccccc","items":[{"variant_id":"ffffffff-ffff-4fff-8fff-ffffffffffff","qty":10,"unit_cost":50}]}'::jsonb,
  'smoke2-req-1'
) as result;

select public.transition_purchase_requisition(
  (select (result ->> 'requisition_id')::uuid from req),
  'submit', null, 'smoke2-req-submit-1'
);

select public.transition_purchase_requisition(
  (select (result ->> 'requisition_id')::uuid from req),
  'approve', null, 'smoke2-req-approve-1'
);

insert into results
select 'requisition approved',
  (select status = 'approved' from public.purchase_requisitions
   where id = (select (result ->> 'requisition_id')::uuid from req)),
  (select status::text from public.purchase_requisitions
   where id = (select (result ->> 'requisition_id')::uuid from req));

-- Purchase order from the approved requisition; order it.
create temp table po on commit drop as
select public.create_purchase_order(
  jsonb_build_object(
    'supplier_id', 'cccccccc-cccc-4ccc-8ccc-cccccccccccc',
    'location_id', 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb',
    'requisition_id', (select result ->> 'requisition_id' from req),
    'items', jsonb_build_array(
      jsonb_build_object(
        'variant_id', 'ffffffff-ffff-4fff-8fff-ffffffffffff',
        'ordered_qty', 10,
        'unit_cost', 50
      )
    )
  ),
  'smoke2-po-1'
) as result;

select public.transition_purchase_order(
  (select (result ->> 'po_id')::uuid from po), 'submit', null, 'smoke2-po-submit-1'
);
select public.transition_purchase_order(
  (select (result ->> 'po_id')::uuid from po), 'approve', null, 'smoke2-po-approve-1'
);
select public.transition_purchase_order(
  (select (result ->> 'po_id')::uuid from po), 'order', null, 'smoke2-po-order-1'
);

insert into results
select 'requisition converted to PO',
  (select status = 'converted' from public.purchase_requisitions
   where id = (select (result ->> 'requisition_id')::uuid from req)),
  (select status::text from public.purchase_requisitions
   where id = (select (result ->> 'requisition_id')::uuid from req));

insert into results
select 'creating and ordering a PO moves no stock',
  (select count(*) = 0 from public.inventory_balances
   where variant_id = 'ffffffff-ffff-4fff-8fff-ffffffffffff')
  and (select count(*) = 0 from public.inventory_movements
       where variant_id = 'ffffffff-ffff-4fff-8fff-ffffffffffff'),
  'no balances or movements expected';

create temp table poitem on commit drop as
select id from public.purchase_order_items
where po_id = (select (result ->> 'po_id')::uuid from po);

-- GRN #1: receive 5 of 10 accepted, freight 50.
create temp table grn1 on commit drop as
select public.create_goods_receipt(
  jsonb_build_object(
    'po_id', (select result ->> 'po_id' from po),
    'freight_cost', 50,
    'landed_cost_method', 'by_value',
    'items', jsonb_build_array(
      jsonb_build_object(
        'po_item_id', (select id from poitem),
        'variant_id', 'ffffffff-ffff-4fff-8fff-ffffffffffff',
        'qty', 5,
        'accepted_qty', 5,
        'damaged_qty', 0,
        'rejected_qty', 0,
        'unit_cost', 50,
        'batch_no', 'PROC-B1',
        'expiry_date', (current_date + 365)::text
      )
    )
  ),
  'smoke2-grn1-1'
) as result;

select public.post_goods_receipt(
  (select (result ->> 'grn_id')::uuid from grn1), 'smoke2-grn1-post-1'
);

insert into results
select 'posting a GRN adds accepted units to sellable stock',
  (select on_hand_qty = 5 from public.inventory_balances
   where variant_id = 'ffffffff-ffff-4fff-8fff-ffffffffffff'
     and classification = 'sellable'),
  (select on_hand_qty::text from public.inventory_balances
   where variant_id = 'ffffffff-ffff-4fff-8fff-ffffffffffff'
     and classification = 'sellable');

insert into results
select 'landed cost updates moving average',
  (select avg_unit_cost = 60.0000 from public.inventory_balances
   where variant_id = 'ffffffff-ffff-4fff-8fff-ffffffffffff'
     and classification = 'sellable'),
  (select avg_unit_cost::text from public.inventory_balances
   where variant_id = 'ffffffff-ffff-4fff-8fff-ffffffffffff'
     and classification = 'sellable');

insert into results
select 'price history records landed cost',
  (select count(*) = 1 and max(landed_cost) = 60.0000
   from public.price_history
   where variant_id = 'ffffffff-ffff-4fff-8fff-ffffffffffff'),
  (select count(*)::text from public.price_history
   where variant_id = 'ffffffff-ffff-4fff-8fff-ffffffffffff');

insert into results
select 'partial receipt sets PO partially received',
  (select status = 'partially_received' from public.purchase_orders
   where id = (select (result ->> 'po_id')::uuid from po)),
  (select status::text from public.purchase_orders
   where id = (select (result ->> 'po_id')::uuid from po));

-- Idempotent replay of the GRN post must not double stock.
select public.post_goods_receipt(
  (select (result ->> 'grn_id')::uuid from grn1), 'smoke2-grn1-post-1'
);

insert into results
select 'idempotent GRN post does not double stock',
  (select on_hand_qty = 5 from public.inventory_balances
   where variant_id = 'ffffffff-ffff-4fff-8fff-ffffffffffff'
     and classification = 'sellable'),
  (select on_hand_qty::text from public.inventory_balances
   where variant_id = 'ffffffff-ffff-4fff-8fff-ffffffffffff'
     and classification = 'sellable');

-- Over-receipt: GRN #2 asks for 10 more than the 5 outstanding.
create temp table grn_over on commit drop as
select public.create_goods_receipt(
  jsonb_build_object(
    'po_id', (select result ->> 'po_id' from po),
    'items', jsonb_build_array(
      jsonb_build_object(
        'po_item_id', (select id from poitem),
        'variant_id', 'ffffffff-ffff-4fff-8fff-ffffffffffff',
        'qty', 10,
        'accepted_qty', 10,
        'damaged_qty', 0,
        'rejected_qty', 0,
        'unit_cost', 50,
        'batch_no', 'PROC-B1',
        'expiry_date', (current_date + 365)::text
      )
    )
  ),
  'smoke2-grn-over-1'
) as result;

do $$
begin
  perform public.post_goods_receipt(
    (select (result ->> 'grn_id')::uuid from grn_over), 'smoke2-grn-over-post-1'
  );
  insert into results values ('over-receipt rejected', false, 'no error raised');
exception when others then
  insert into results values ('over-receipt rejected', sqlerrm like 'OVERRECEIPT%', sqlerrm);
end $$;

insert into results
select 'failed over-receipt leaves stock unchanged',
  (select on_hand_qty = 5 from public.inventory_balances
   where variant_id = 'ffffffff-ffff-4fff-8fff-ffffffffffff'
     and classification = 'sellable'),
  (select on_hand_qty::text from public.inventory_balances
   where variant_id = 'ffffffff-ffff-4fff-8fff-ffffffffffff'
     and classification = 'sellable');

-- GRN #3: receive the remaining 5 (4 accepted, 1 damaged).
create temp table grn3 on commit drop as
select public.create_goods_receipt(
  jsonb_build_object(
    'po_id', (select result ->> 'po_id' from po),
    'items', jsonb_build_array(
      jsonb_build_object(
        'po_item_id', (select id from poitem),
        'variant_id', 'ffffffff-ffff-4fff-8fff-ffffffffffff',
        'qty', 5,
        'accepted_qty', 4,
        'damaged_qty', 1,
        'rejected_qty', 0,
        'unit_cost', 50,
        'batch_no', 'PROC-B1',
        'expiry_date', (current_date + 365)::text
      )
    )
  ),
  'smoke2-grn3-1'
) as result;

select public.post_goods_receipt(
  (select (result ->> 'grn_id')::uuid from grn3), 'smoke2-grn3-post-1'
);

insert into results
select 'damaged units go to damaged, not sellable',
  (select on_hand_qty = 9 from public.inventory_balances
   where variant_id = 'ffffffff-ffff-4fff-8fff-ffffffffffff'
     and classification = 'sellable')
  and (select on_hand_qty = 1 from public.inventory_balances
       where variant_id = 'ffffffff-ffff-4fff-8fff-ffffffffffff'
         and classification = 'damaged'),
  'sellable=9 damaged=1';

insert into results
select 'full receipt marks PO received',
  (select status = 'received' from public.purchase_orders
   where id = (select (result ->> 'po_id')::uuid from po)),
  (select status::text from public.purchase_orders
   where id = (select (result ->> 'po_id')::uuid from po));

-- Purchase return against GRN #1 (accepted 5): return 2.
create temp table grn1item on commit drop as
select id from public.goods_receipt_items
where grn_id = (select (result ->> 'grn_id')::uuid from grn1);

create temp table pret on commit drop as
select public.create_purchase_return(
  jsonb_build_object(
    'grn_id', (select result ->> 'grn_id' from grn1),
    'reason', 'Damaged in transit',
    'items', jsonb_build_array(
      jsonb_build_object(
        'grn_item_id', (select id from grn1item),
        'return_qty', 2
      )
    )
  ),
  'smoke2-pret-1'
) as result;

select public.post_purchase_return(
  (select (result ->> 'return_id')::uuid from pret), 'smoke2-pret-post-1'
);

insert into results
select 'posted purchase return reduces sellable stock',
  (select on_hand_qty = 7 from public.inventory_balances
   where variant_id = 'ffffffff-ffff-4fff-8fff-ffffffffffff'
     and classification = 'sellable'),
  (select on_hand_qty::text from public.inventory_balances
   where variant_id = 'ffffffff-ffff-4fff-8fff-ffffffffffff'
     and classification = 'sellable');

-- Over-return: return 10 when only 5 were accepted and 2 already returned.
create temp table pret_over on commit drop as
select public.create_purchase_return(
  jsonb_build_object(
    'grn_id', (select result ->> 'grn_id' from grn1),
    'reason', 'Too many',
    'items', jsonb_build_array(
      jsonb_build_object(
        'grn_item_id', (select id from grn1item),
        'return_qty', 10
      )
    )
  ),
  'smoke2-pret-over-1'
) as result;

do $$
begin
  perform public.post_purchase_return(
    (select (result ->> 'return_id')::uuid from pret_over), 'smoke2-pret-over-post-1'
  );
  insert into results values ('over-return rejected', false, 'no error raised');
exception when others then
  insert into results values ('over-return rejected', sqlerrm like 'OVERRETURN%', sqlerrm);
end $$;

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

reset role;
select check_name, passed, detail from results order by check_name;
rollback;