-- Direct purchase invoice smoke test. Runs inside a transaction and rolls back.
--
--   set -a; source .env.local; set +a
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/purchase_invoices_smoke.sql

begin;

create temp table results (check_name text, passed boolean, detail text) on commit drop;
grant all on results to authenticated;

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at
) values
  ('10000000-0000-4000-8000-000000000001', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'pi-manager@test.local', '', now(), now(), now()),
  ('10000000-0000-4000-8000-000000000002', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'pi-viewer@test.local', '', now(), now(), now());

insert into public.user_roles (user_id, role_id)
select u.id, r.id
from (values
  ('10000000-0000-4000-8000-000000000001'::uuid, 'inventory_manager'),
  ('10000000-0000-4000-8000-000000000002'::uuid, 'viewer')
) as u(id, role_code)
join public.roles r on r.code = u.role_code;

insert into public.locations (id, code, name, type)
values ('20000000-0000-4000-8000-000000000001', 'PI-WH', 'Invoice Warehouse', 'warehouse');

insert into public.user_locations (user_id, location_id) values
  ('10000000-0000-4000-8000-000000000001', '20000000-0000-4000-8000-000000000001'),
  ('10000000-0000-4000-8000-000000000002', '20000000-0000-4000-8000-000000000001');

insert into public.suppliers (id, code, name)
values ('30000000-0000-4000-8000-000000000001', 'PI-SUP', 'Invoice Supplier');

insert into public.brands (id, name)
values ('40000000-0000-4000-8000-000000000001', 'Invoice Brand');

insert into public.products (id, brand_id, name, track_batches, track_expiry) values
  ('50000000-0000-4000-8000-000000000001', '40000000-0000-4000-8000-000000000001', 'Batch Product', true, true),
  ('50000000-0000-4000-8000-000000000002', '40000000-0000-4000-8000-000000000001', 'Loose Product', false, false);

insert into public.product_variants (id, product_id, sku, name, default_cost) values
  ('51000000-0000-4000-8000-000000000001', '50000000-0000-4000-8000-000000000001', 'PI-SKU-BATCH', 'Batch Variant', 50),
  ('51000000-0000-4000-8000-000000000002', '50000000-0000-4000-8000-000000000002', 'PI-SKU-LOOSE', 'Loose Variant', 20);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}',
  true
);

-- Draft direct invoice: accepted 8 and damaged 2 with freight 80 by quantity.
create temp table pi_batch on commit drop as
select public.create_goods_receipt(
  jsonb_build_object(
    'source', 'direct_invoice',
    'location_id', '20000000-0000-4000-8000-000000000001',
    'supplier_id', '30000000-0000-4000-8000-000000000001',
    'receipt_date', '2026-12-20',
    'supplier_invoice_no', 'PI-INV-1',
    'supplier_invoice_date', '2026-12-19',
    'freight_cost', 80,
    'landed_cost_method', 'by_qty',
    'items', jsonb_build_array(
      jsonb_build_object(
        'variant_id', '51000000-0000-4000-8000-000000000001',
        'qty', 10,
        'accepted_qty', 8,
        'damaged_qty', 2,
        'rejected_qty', 0,
        'unit_cost', 50,
        'batch_no', 'PI-BATCH-1',
        'expiry_date', '2027-12-20'
      )
    )
  ),
  'pi-batch-create-1'
) as result;

insert into results
select 'draft direct invoice gets PINV number and moves no stock',
  (select (result ->> 'grn_no') like 'PINV-%' from pi_batch)
  and (select status = 'draft' and source = 'direct_invoice' and po_id is null
       from public.goods_receipts
       where id = (select (result ->> 'grn_id')::uuid from pi_batch))
  and not exists (
    select 1 from public.inventory_movements
    where variant_id = '51000000-0000-4000-8000-000000000001'
  )
  and not exists (
    select 1 from public.inventory_balances
    where variant_id = '51000000-0000-4000-8000-000000000001'
  ),
  (select (b.result ->> 'grn_no') || ' / ' || g.status::text
   from pi_batch b
   join public.goods_receipts g on g.id = (b.result ->> 'grn_id')::uuid);

-- Posting moves accepted units to sellable and damaged units to damaged.
select public.post_goods_receipt(
  (select (result ->> 'grn_id')::uuid from pi_batch), 'pi-batch-post-1'
);

insert into results
select 'posting direct invoice adds sellable and damaged stock at landed cost',
  (select on_hand_qty = 8 and avg_unit_cost = 60.0000
   from public.inventory_balances
   where variant_id = '51000000-0000-4000-8000-000000000001'
     and classification = 'sellable')
  and (select on_hand_qty = 2 and avg_unit_cost = 60.0000
       from public.inventory_balances
       where variant_id = '51000000-0000-4000-8000-000000000001'
         and classification = 'damaged')
  and (select count(*) = 1 and max(landed_cost) = 60.0000 and max(unit_cost) = 50.0000
       from public.price_history
       where variant_id = '51000000-0000-4000-8000-000000000001'),
  'sellable=8 damaged=2 landed=60';

insert into results
select 'posted direct invoice stores invoice fields and status',
  (select status = 'posted' and po_id is null and source = 'direct_invoice'
          and supplier_invoice_no = 'PI-INV-1'
          and supplier_invoice_date = '2026-12-19'
   from public.goods_receipts
   where id = (select (result ->> 'grn_id')::uuid from pi_batch)),
  (select status::text || ' / ' || coalesce(supplier_invoice_no, '')
   from public.goods_receipts
   where id = (select (result ->> 'grn_id')::uuid from pi_batch));

-- Idempotent replay must not double stock.
select public.post_goods_receipt(
  (select (result ->> 'grn_id')::uuid from pi_batch), 'pi-batch-post-1'
);

insert into results
select 'idempotent direct invoice post does not double stock',
  (select on_hand_qty = 8 from public.inventory_balances
   where variant_id = '51000000-0000-4000-8000-000000000001'
     and classification = 'sellable'),
  (select on_hand_qty::text from public.inventory_balances
   where variant_id = '51000000-0000-4000-8000-000000000001'
     and classification = 'sellable');

-- Same idempotency key with a different payload is rejected.
do $$
begin
  perform public.create_goods_receipt(
    jsonb_build_object(
      'source', 'direct_invoice',
      'location_id', '20000000-0000-4000-8000-000000000001',
      'supplier_id', '30000000-0000-4000-8000-000000000001',
      'supplier_invoice_no', 'PI-INV-DIFFERENT',
      'supplier_invoice_date', '2026-12-19',
      'items', jsonb_build_array(
        jsonb_build_object(
          'variant_id', '51000000-0000-4000-8000-000000000002',
          'qty', 1,
          'accepted_qty', 1,
          'damaged_qty', 0,
          'rejected_qty', 0,
          'unit_cost', 20
        )
      )
    ),
    'pi-batch-create-1'
  );
  insert into results values ('same idempotency key with different payload rejected', false, 'no error');
exception when others then
  insert into results values (
    'same idempotency key with different payload rejected',
    sqlerrm like 'IDEMPOTENCY_MISMATCH%', sqlerrm
  );
end $$;

-- Duplicate supplier invoice number for the same supplier is rejected.
do $$
begin
  perform public.create_goods_receipt(
    jsonb_build_object(
      'source', 'direct_invoice',
      'location_id', '20000000-0000-4000-8000-000000000001',
      'supplier_id', '30000000-0000-4000-8000-000000000001',
      'supplier_invoice_no', 'PI-INV-1',
      'supplier_invoice_date', '2026-12-19',
      'items', jsonb_build_array(
        jsonb_build_object(
          'variant_id', '51000000-0000-4000-8000-000000000002',
          'qty', 1,
          'accepted_qty', 1,
          'damaged_qty', 0,
          'rejected_qty', 0,
          'unit_cost', 20
        )
      )
    ),
    'pi-duplicate-invoice-1'
  );
  insert into results values ('duplicate supplier invoice rejected', false, 'no error');
exception when others then
  insert into results values (
    'duplicate supplier invoice rejected',
    sqlerrm like 'CONFLICT:%already recorded%', sqlerrm
  );
end $$;

-- Missing expiry on a batch-tracked product is rejected at creation.
do $$
begin
  perform public.create_goods_receipt(
    jsonb_build_object(
      'source', 'direct_invoice',
      'location_id', '20000000-0000-4000-8000-000000000001',
      'supplier_id', '30000000-0000-4000-8000-000000000001',
      'supplier_invoice_no', 'PI-NO-EXPIRY',
      'supplier_invoice_date', '2026-12-19',
      'items', jsonb_build_array(
        jsonb_build_object(
          'variant_id', '51000000-0000-4000-8000-000000000001',
          'qty', 1,
          'accepted_qty', 1,
          'damaged_qty', 0,
          'rejected_qty', 0,
          'unit_cost', 50,
          'batch_no', 'PI-NO-EXPIRY-BATCH'
        )
      )
    ),
    'pi-no-expiry-1'
  );
  insert into results values ('direct invoice requires expiry for expiring batches', false, 'no error');
exception when others then
  insert into results values (
    'direct invoice requires expiry for expiring batches',
    sqlerrm like 'INVALID_BATCH:%', sqlerrm
  );
end $$;

-- Direct invoice for a non-batch product, posted and returned.
create temp table pi_loose on commit drop as
select public.create_goods_receipt(
  jsonb_build_object(
    'source', 'direct_invoice',
    'location_id', '20000000-0000-4000-8000-000000000001',
    'supplier_id', '30000000-0000-4000-8000-000000000001',
    'supplier_invoice_no', 'PI-LOOSE-1',
    'supplier_invoice_date', '2026-12-20',
    'items', jsonb_build_array(
      jsonb_build_object(
        'variant_id', '51000000-0000-4000-8000-000000000002',
        'qty', 5,
        'accepted_qty', 5,
        'damaged_qty', 0,
        'rejected_qty', 0,
        'unit_cost', 20
      )
    )
  ),
  'pi-loose-create-1'
) as result;

select public.post_goods_receipt(
  (select (result ->> 'grn_id')::uuid from pi_loose), 'pi-loose-post-1'
);

create temp table pi_loose_item on commit drop as
select id from public.goods_receipt_items
where grn_id = (select (result ->> 'grn_id')::uuid from pi_loose);

create temp table pi_return on commit drop as
select public.create_purchase_return(
  jsonb_build_object(
    'grn_id', (select result ->> 'grn_id' from pi_loose),
    'reason', 'Supplier return',
    'items', jsonb_build_array(
      jsonb_build_object(
        'grn_item_id', (select id from pi_loose_item),
        'return_qty', 2
      )
    )
  ),
  'pi-return-create-1'
) as result;

select public.post_purchase_return(
  (select (result ->> 'return_id')::uuid from pi_return), 'pi-return-post-1'
);

insert into results
select 'direct invoice supports posted return for non-batch stock',
  (select on_hand_qty = 3 from public.inventory_balances
   where variant_id = '51000000-0000-4000-8000-000000000002'
     and classification = 'sellable'
     and batch_id is null)
  and (select status = 'posted' and po_id is null
       from public.purchase_returns
       where id = (select (result ->> 'return_id')::uuid from pi_return))
  and (select batch_id is null
       from public.purchase_return_items
       where return_id = (select (result ->> 'return_id')::uuid from pi_return)),
  'loose sellable=3, return has null PO and null batch';

-- Cancelling a draft frees its supplier invoice number and moves no stock.
create temp table pi_cancel on commit drop as
select public.create_goods_receipt(
  jsonb_build_object(
    'source', 'direct_invoice',
    'location_id', '20000000-0000-4000-8000-000000000001',
    'supplier_id', '30000000-0000-4000-8000-000000000001',
    'supplier_invoice_no', 'PI-CANCEL-1',
    'supplier_invoice_date', '2026-12-20',
    'items', jsonb_build_array(
      jsonb_build_object(
        'variant_id', '51000000-0000-4000-8000-000000000002',
        'qty', 2,
        'accepted_qty', 2,
        'damaged_qty', 0,
        'rejected_qty', 0,
        'unit_cost', 22
      )
    )
  ),
  'pi-cancel-create-1'
) as result;

select public.cancel_purchase_invoice(
  (select (result ->> 'grn_id')::uuid from pi_cancel), 'pi-cancel-draft-1'
);

create temp table pi_reuse on commit drop as
select public.create_goods_receipt(
  jsonb_build_object(
    'source', 'direct_invoice',
    'location_id', '20000000-0000-4000-8000-000000000001',
    'supplier_id', '30000000-0000-4000-8000-000000000001',
    'supplier_invoice_no', 'PI-CANCEL-1',
    'supplier_invoice_date', '2026-12-20',
    'items', jsonb_build_array(
      jsonb_build_object(
        'variant_id', '51000000-0000-4000-8000-000000000002',
        'qty', 2,
        'accepted_qty', 2,
        'damaged_qty', 0,
        'rejected_qty', 0,
        'unit_cost', 22
      )
    )
  ),
  'pi-cancel-reuse-1'
) as result;

insert into results
select 'cancelled draft frees supplier invoice number and moves no stock',
  (select status = 'cancelled'
   from public.goods_receipts
   where id = (select (result ->> 'grn_id')::uuid from pi_cancel))
  and (select (result ->> 'grn_no') like 'PINV-%' from pi_reuse)
  and (select on_hand_qty = 3 from public.inventory_balances
       where variant_id = '51000000-0000-4000-8000-000000000002'
         and classification = 'sellable'
         and batch_id is null),
  'replacement draft created; loose stock unchanged at 3';

-- Viewer without procurement.receive cannot create a direct invoice.
select set_config(
  'request.jwt.claims',
  '{"sub":"10000000-0000-4000-8000-000000000002","role":"authenticated"}',
  true
);

do $$
begin
  perform public.create_goods_receipt(
    jsonb_build_object(
      'source', 'direct_invoice',
      'location_id', '20000000-0000-4000-8000-000000000001',
      'supplier_id', '30000000-0000-4000-8000-000000000001',
      'supplier_invoice_no', 'PI-DENIED-1',
      'supplier_invoice_date', '2026-12-20',
      'items', jsonb_build_array(
        jsonb_build_object(
          'variant_id', '51000000-0000-4000-8000-000000000002',
          'qty', 1,
          'accepted_qty', 1,
          'damaged_qty', 0,
          'rejected_qty', 0,
          'unit_cost', 20
        )
      )
    ),
    'pi-denied-create-1'
  );
  insert into results values ('direct invoice create requires procurement.receive', false, 'no error');
exception when others then
  insert into results values (
    'direct invoice create requires procurement.receive',
    sqlerrm like 'FORBIDDEN%', sqlerrm
  );
end $$;

select set_config(
  'request.jwt.claims',
  '{"sub":"10000000-0000-4000-8000-000000000001","role":"authenticated"}',
  true
);

insert into results
select 'ledger reconciles with balances after direct invoices',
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
