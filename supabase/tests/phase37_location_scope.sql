-- Phase 3.7 location isolation smoke test. Runs inside a transaction and rolls
-- back.
--
--   set -a; source .env.local; set +a
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/phase37_location_scope.sql

begin;

create temp table results (check_name text, passed boolean, detail text) on commit drop;
grant all on results to authenticated;

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at
) values
  ('c1111111-1111-4111-8111-111111111111', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'p37-a@test.local', '', now(), now(), now()),
  ('c2222222-2222-4222-8222-222222222222', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'p37-b@test.local', '', now(), now(), now());

insert into public.user_roles (user_id, role_id)
select u.id, r.id
from (values
  ('c1111111-1111-4111-8111-111111111111'::uuid, 'procurement_officer'),
  ('c2222222-2222-4222-8222-222222222222'::uuid, 'auditor')
) as u(id, role_code)
join public.roles r on r.code = u.role_code;

insert into public.locations (id, code, name, type) values
  ('d1111111-1111-4111-8111-111111111111', 'P37-A', 'Scope Branch A', 'branch'),
  ('d2222222-2222-4222-8222-222222222222', 'P37-B', 'Scope Branch B', 'branch');

insert into public.user_locations (user_id, location_id) values
  ('c1111111-1111-4111-8111-111111111111', 'd1111111-1111-4111-8111-111111111111'),
  ('c2222222-2222-4222-8222-222222222222', 'd2222222-2222-4222-8222-222222222222');

-- A second location for the same account is rejected.
do $$
begin
  insert into public.user_locations (user_id, location_id)
  values ('c1111111-1111-4111-8111-111111111111', 'd2222222-2222-4222-8222-222222222222');
  insert into results values ('one location per account enforced', false, 'no error');
exception when unique_violation then
  insert into results values ('one location per account enforced', true, 'unique violation');
end $$;

insert into public.suppliers (id, code, name)
values ('e1111111-1111-4111-8111-111111111111', 'P37-SUP', 'Scope Supplier');
insert into public.brands (id, name) values ('e2222222-2222-4222-8222-222222222222', 'Scope Brand');
insert into public.products (id, brand_id, name, track_batches)
values ('e3333333-3333-4333-8333-333333333333', 'e2222222-2222-4222-8222-222222222222', 'Scope Product', true);
insert into public.product_variants (id, product_id, sku, name, default_cost)
values ('e4444444-4444-4444-8444-444444444444', 'e3333333-3333-4333-8333-333333333333', 'P37-SKU', 'Scope Variant', 10);
insert into public.product_batches (id, variant_id, batch_no, expiry_date)
values ('e5555555-5555-4555-8555-555555555555', 'e4444444-4444-4444-8444-444444444444', 'P37-BATCH', current_date + 90);

-- Branch B documents with child rows.
insert into public.purchase_requisitions (
  id, requisition_no, requested_by, requested_for_location_id, status
) values (
  'f1111111-1111-4111-8111-111111111111', 'P37-REQ', 'c2222222-2222-4222-8222-222222222222',
  'd2222222-2222-4222-8222-222222222222', 'draft'
);
insert into public.purchase_requisition_items (id, requisition_id, variant_id, qty, unit_cost)
values ('f1212121-1212-4212-8212-121212121212',
  'f1111111-1111-4111-8111-111111111111',
  'e4444444-4444-4444-8444-444444444444', 5, 10);

insert into public.purchase_orders (id, po_no, supplier_id, location_id)
values ('f2222222-2222-4222-8222-222222222222', 'P37-PO',
  'e1111111-1111-4111-8111-111111111111', 'd2222222-2222-4222-8222-222222222222');
insert into public.purchase_order_items (id, po_id, variant_id, ordered_qty, unit_cost)
values ('f2323232-2323-4232-8232-232323232323',
  'f2222222-2222-4222-8222-222222222222',
  'e4444444-4444-4444-8444-444444444444', 5, 10);
insert into public.purchase_order_events (id, po_id, event_type)
values ('f2424242-2424-4242-8242-242424242424',
  'f2222222-2222-4222-8222-222222222222', 'created');

insert into public.goods_receipts (
  id, grn_no, po_id, location_id, supplier_id
) values (
  'f3333333-3333-4333-8333-333333333333', 'P37-GRN',
  'f2222222-2222-4222-8222-222222222222',
  'd2222222-2222-4222-8222-222222222222',
  'e1111111-1111-4111-8111-111111111111'
);
insert into public.goods_receipt_items (
  id, grn_id, po_item_id, variant_id, batch_id, ordered_qty, accepted_qty, unit_cost
) values (
  'f3434343-3434-4343-8343-343434343434',
  'f3333333-3333-4333-8333-333333333333',
  'f2323232-2323-4232-8232-232323232323',
  'e4444444-4444-4444-8444-444444444444',
  'e5555555-5555-4555-8555-555555555555', 5, 3, 10
);

insert into public.purchase_returns (
  id, return_no, grn_id, po_id, supplier_id, location_id, reason
) values (
  'f4444444-4444-4444-8444-444444444444', 'P37-RET',
  'f3333333-3333-4333-8333-333333333333',
  'f2222222-2222-4222-8222-222222222222',
  'e1111111-1111-4111-8111-111111111111',
  'd2222222-2222-4222-8222-222222222222', 'Quality'
);
insert into public.purchase_return_items (
  id, return_id, grn_item_id, variant_id, batch_id, return_qty, unit_cost
) values (
  'f4545454-4545-4545-8545-454545454545',
  'f4444444-4444-4444-8444-444444444444',
  'f3434343-3434-4343-8343-343434343434',
  'e4444444-4444-4444-8444-444444444444',
  'e5555555-5555-4555-8555-555555555555', 2, 10
);

-- Branch A user cannot see any Branch B document or child row.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"c1111111-1111-4111-8111-111111111111","role":"authenticated"}', true);

insert into results
select 'other-location documents and child rows are hidden',
  (select count(*) = 0 from public.purchase_requisitions)
  and (select count(*) = 0 from public.purchase_requisition_items)
  and (select count(*) = 0 from public.purchase_orders)
  and (select count(*) = 0 from public.purchase_order_items)
  and (select count(*) = 0 from public.goods_receipts)
  and (select count(*) = 0 from public.goods_receipt_items)
  and (select count(*) = 0 from public.purchase_returns)
  and (select count(*) = 0 from public.purchase_return_items)
  and (select count(*) = 0 from public.purchase_order_events),
  'requisition, PO, GRN, return and event children hidden';

-- A direct child insert against another location's PO is rejected.
do $$
begin
  insert into public.purchase_order_items (po_id, variant_id, ordered_qty, unit_cost)
  values ('f2222222-2222-4222-8222-222222222222',
    'e4444444-4444-4444-8444-444444444444', 1, 10);
  insert into results values ('cross-location child write blocked', false, 'no error');
exception when insufficient_privilege then
  insert into results values ('cross-location child write blocked', true, 'RLS rejected');
end $$;

-- Branch B staff can see their own rows.
select set_config('request.jwt.claims',
  '{"sub":"c2222222-2222-4222-8222-222222222222","role":"authenticated"}', true);

insert into results
select 'own-location child rows are visible',
  (select count(*) = 1 from public.purchase_requisition_items)
  and (select count(*) = 1 from public.purchase_order_items)
  and (select count(*) = 1 from public.goods_receipt_items)
  and (select count(*) = 1 from public.purchase_return_items)
  and (select count(*) = 1 from public.purchase_order_events),
  'all five child sets visible at Branch B';

select check_name, passed, detail from results order by check_name;
rollback;
