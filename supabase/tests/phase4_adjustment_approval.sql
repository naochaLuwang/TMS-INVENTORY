-- Phase 4 — stock adjustment approval smoke test. Runs in a transaction and
-- rolls back. Use psql:
--
--   set -a; source .env.local; set +a
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/phase4_adjustment_approval.sql

begin;

create temp table results (check_name text, passed boolean, detail text) on commit drop;
create temp table adj (label text primary key, id uuid) on commit drop;
grant all on results to authenticated;
grant all on adj to authenticated;

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at
) values
  ('11111111-1111-1111-1111-111111111111',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'requester@test.local', '', now(), now(), now()),
  ('22222222-2222-2222-2222-222222222221',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'approver@test.local', '', now(), now(), now()),
  ('33333333-3333-3333-3333-333333333331',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'outsider@test.local', '', now(), now(), now()),
  ('44444444-4444-4444-4444-444444444441',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'setup@test.local', '', now(), now(), now());

insert into public.user_roles (user_id, role_id)
select '11111111-1111-1111-1111-111111111111', id from public.roles
where code = 'warehouse_associate';
insert into public.user_roles (user_id, role_id)
select '22222222-2222-2222-2222-222222222221', id from public.roles
where code = 'warehouse_manager';
insert into public.user_roles (user_id, role_id)
select '33333333-3333-3333-3333-333333333331', id from public.roles
where code = 'branch_manager';
insert into public.user_roles (user_id, role_id)
select '44444444-4444-4444-4444-444444444441', id from public.roles
where code = 'inventory_manager';

insert into public.locations (id, code, name, type)
values
  ('44444444-0000-0000-0000-000000000001', 'ADJ-WH', 'Adjustment Warehouse', 'warehouse'),
  ('44444444-0000-0000-0000-000000000002', 'ADJ-OTHER', 'Other Branch', 'branch');

insert into public.user_locations (user_id, location_id)
values
  ('11111111-1111-1111-1111-111111111111', '44444444-0000-0000-0000-000000000001'),
  ('22222222-2222-2222-2222-222222222221', '44444444-0000-0000-0000-000000000001'),
  ('33333333-3333-3333-3333-333333333331', '44444444-0000-0000-0000-000000000002'),
  ('44444444-4444-4444-4444-444444444441', '44444444-0000-0000-0000-000000000001');

insert into public.brands (id, name)
values ('55555555-0000-0000-0000-000000000001', 'Adj Brand');

insert into public.products (id, brand_id, name, track_batches, track_expiry, default_cost)
values ('55555555-0000-0000-0000-000000000002', '55555555-0000-0000-0000-000000000001',
        'Adj Product', true, true, 5);

insert into public.product_variants (id, product_id, sku, name, default_cost)
values ('55555555-0000-0000-0000-000000000003', '55555555-0000-0000-0000-000000000002',
        'ADJ-SKU-1', 'Adj Variant', 5);

insert into public.product_batches (id, variant_id, batch_no, expiry_date, received_at)
values ('55555555-0000-0000-0000-000000000004', '55555555-0000-0000-0000-000000000003',
        'ADJ-B1', current_date + 365, now());

-- Opening stock as inventory_manager (has inventory.opening_balance).
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"44444444-4444-4444-4444-444444444441","role":"authenticated"}', true
);
select public.post_opening_balance(
  '44444444-0000-0000-0000-000000000001',
  '55555555-0000-0000-0000-000000000003',
  '55555555-0000-0000-0000-000000000004',
  null, 'sellable', 10, 5.0000, 'OPEN-ADJ', 'adj-open-1'
);

-- Requester raises an adjustment; no stock moves yet.
select set_config(
  'request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true
);
insert into adj (label, id)
select 'first', (public.create_stock_adjustment(
  '44444444-0000-0000-0000-000000000001',
  '[{"variant_id":"55555555-0000-0000-0000-000000000003","batch_id":"55555555-0000-0000-0000-000000000004","qty_delta":-2}]'::jsonb,
  'Damaged packaging', null, 'adj-create-1'
)->>'adjustment_id')::uuid;

insert into results
select 'submitted adjustment moves no stock', on_hand_qty = 10,
       format('on_hand=%s', on_hand_qty)
from public.inventory_balances
where variant_id = '55555555-0000-0000-0000-000000000003';

insert into results
select 'adjustment is submitted', status = 'submitted', status::text
from public.stock_adjustments where id = (select id from adj where label = 'first');

insert into results
select 'requester sees adjustment lines', count(*) = 1, format('rows=%s', count(*))
from public.stock_adjustment_items
where adjustment_id = (select id from adj where label = 'first');

-- The requester lacks inventory.adjust.approve.
do $$
begin
  perform public.transition_stock_adjustment(
    (select id from adj where label = 'first'), 'approve', null, 'adj-approve-requester'
  );
  insert into results values ('requester cannot approve', false, 'no error raised');
exception when others then
  insert into results values ('requester cannot approve', sqlerrm like 'FORBIDDEN%', sqlerrm);
end $$;

-- The approver controls another location only.
do $$
begin
  perform set_config(
    'request.jwt.claims',
    '{"sub":"33333333-3333-3333-3333-333333333331","role":"authenticated"}', true
  );
  perform public.transition_stock_adjustment(
    (select id from adj where label = 'first'), 'approve', null, 'adj-approve-outsider'
  );
  insert into results values ('other-location approver denied', false, 'no error raised');
exception when others then
  insert into results values (
    'other-location approver denied', sqlerrm like 'LOCATION_FORBIDDEN%', sqlerrm
  );
end $$;

-- Approver at the location posts the adjustment atomically.
select set_config(
  'request.jwt.claims',
  '{"sub":"22222222-2222-2222-2222-222222222221","role":"authenticated"}', true
);
select public.transition_stock_adjustment(
  (select id from adj where label = 'first'), 'approve', null, 'adj-approve-1'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true
);
insert into results
select 'approval applied the delta', on_hand_qty = 8,
       format('on_hand=%s', on_hand_qty)
from public.inventory_balances
where variant_id = '55555555-0000-0000-0000-000000000003';

insert into results
select 'adjustment is posted', status = 'posted' and movement_group_id is not null,
       status::text
from public.stock_adjustments where id = (select id from adj where label = 'first');

insert into results
select 'posted ledger row is linked', count(*) = 1 and sum(signed_qty) = -2,
       format('rows=%s sum=%s', count(*), sum(signed_qty))
from public.inventory_movements
where movement_group_id = (
  select movement_group_id from public.stock_adjustments
  where id = (select id from adj where label = 'first')
);

-- Replaying the same approval returns the stored result and moves no stock again.
select set_config(
  'request.jwt.claims',
  '{"sub":"22222222-2222-2222-2222-222222222221","role":"authenticated"}', true
);
select public.transition_stock_adjustment(
  (select id from adj where label = 'first'), 'approve', null, 'adj-approve-1'
);
select set_config(
  'request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true
);
insert into results
select 'idempotent approval does not reapply', on_hand_qty = 8,
       format('on_hand=%s', on_hand_qty)
from public.inventory_balances
where variant_id = '55555555-0000-0000-0000-000000000003';

-- Reject requires a reason and leaves stock untouched.
insert into adj (label, id)
select 'reject', (public.create_stock_adjustment(
  '44444444-0000-0000-0000-000000000001',
  '[{"variant_id":"55555555-0000-0000-0000-000000000003","batch_id":"55555555-0000-0000-0000-000000000004","qty_delta":1}]'::jsonb,
  'Recount', null, 'adj-create-2'
)->>'adjustment_id')::uuid;

select set_config(
  'request.jwt.claims',
  '{"sub":"22222222-2222-2222-2222-222222222221","role":"authenticated"}', true
);
do $$
begin
  perform public.transition_stock_adjustment(
    (select id from adj where label = 'reject'), 'reject', null, 'adj-reject-noreason'
  );
  insert into results values ('reject without reason denied', false, 'no error raised');
exception when others then
  insert into results values (
    'reject without reason denied', sqlerrm like 'VALIDATION_FAILED%', sqlerrm
  );
end $$;

select public.transition_stock_adjustment(
  (select id from adj where label = 'reject'), 'reject', 'Count was wrong', 'adj-reject-1'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true
);
insert into results
select 'rejection leaves stock unchanged', on_hand_qty = 8,
       format('on_hand=%s', on_hand_qty)
from public.inventory_balances
where variant_id = '55555555-0000-0000-0000-000000000003';

insert into results
select 'adjustment is rejected with reason',
  status = 'rejected' and rejected_reason is not null, status::text
from public.stock_adjustments where id = (select id from adj where label = 'reject');

-- Over-removal is rejected at approval and the document stays submitted.
insert into adj (label, id)
select 'over', (public.create_stock_adjustment(
  '44444444-0000-0000-0000-000000000001',
  '[{"variant_id":"55555555-0000-0000-0000-000000000003","batch_id":"55555555-0000-0000-0000-000000000004","qty_delta":-999}]'::jsonb,
  'Over removal', null, 'adj-create-3'
)->>'adjustment_id')::uuid;

select set_config(
  'request.jwt.claims',
  '{"sub":"22222222-2222-2222-2222-222222222221","role":"authenticated"}', true
);
do $$
begin
  perform public.transition_stock_adjustment(
    (select id from adj where label = 'over'), 'approve', null, 'adj-approve-over'
  );
  insert into results values ('over-removal rejected', false, 'no error raised');
exception when others then
  insert into results values (
    'over-removal rejected', sqlerrm like 'INSUFFICIENT_STOCK%', sqlerrm
  );
end $$;

select set_config(
  'request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true
);
insert into results
select 'over-removal leaves stock unchanged', on_hand_qty = 8,
       format('on_hand=%s', on_hand_qty)
from public.inventory_balances
where variant_id = '55555555-0000-0000-0000-000000000003';

insert into results
select 'over-removal document stays submitted', status = 'submitted', status::text
from public.stock_adjustments where id = (select id from adj where label = 'over');

-- The direct posting RPC is no longer callable by clients.
do $$
begin
  perform public.post_adjustment(
    '44444444-0000-0000-0000-000000000001',
    '[{"variant_id":"55555555-0000-0000-0000-000000000003","batch_id":"55555555-0000-0000-0000-000000000004","qty_delta":1}]'::jsonb,
    'bypass', null, 'adj-direct-1'
  );
  insert into results values ('direct adjustment RPC denied', false, 'call succeeded');
exception when others then
  insert into results values ('direct adjustment RPC denied', true, sqlerrm);
end $$;

-- Read audit rows as the session owner; staff RLS hides them from the requester.
reset role;

insert into results
select 'audit rows written', count(*) >= 3, format('rows=%s', count(*))
from public.audit_logs where entity_type = 'stock_adjustment';

select check_name, case when passed then 'PASS' else 'FAIL' end as result, detail
from results;

select count(*) filter (where not passed) as failures from results;

rollback;
