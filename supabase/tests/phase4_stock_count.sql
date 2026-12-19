-- Phase 4.1 — stock count smoke test. Runs in a transaction and rolls back.
--
--   set -a; source .env.local; set +a
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/phase4_stock_count.sql

begin;

create temp table results (check_name text, passed boolean, detail text) on commit drop;
create temp table cnt (label text primary key, id uuid) on commit drop;
grant all on results to authenticated;
grant all on cnt to authenticated;

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at
) values
  ('11111111-1111-1111-1111-111111111111',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'counter@test.local', '', now(), now(), now()),
  ('22222222-2222-2222-2222-222222222221',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'count-approver@test.local', '', now(), now(), now()),
  ('33333333-3333-3333-3333-333333333331',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'count-outsider@test.local', '', now(), now(), now()),
  ('44444444-4444-4444-4444-444444444441',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'count-setup@test.local', '', now(), now(), now());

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
  ('44444444-0000-0000-0000-000000000001', 'CNT-WH', 'Count Warehouse', 'warehouse'),
  ('44444444-0000-0000-0000-000000000002', 'CNT-OTHER', 'Other Branch', 'branch');

insert into public.user_locations (user_id, location_id)
values
  ('11111111-1111-1111-1111-111111111111', '44444444-0000-0000-0000-000000000001'),
  ('22222222-2222-2222-2222-222222222221', '44444444-0000-0000-0000-000000000001'),
  ('33333333-3333-3333-3333-333333333331', '44444444-0000-0000-0000-000000000002'),
  ('44444444-4444-4444-4444-444444444441', '44444444-0000-0000-0000-000000000001');

insert into public.brands (id, name)
values ('55555555-0000-0000-0000-000000000001', 'Count Brand');

insert into public.products (id, brand_id, name, track_batches, track_expiry, default_cost)
values ('55555555-0000-0000-0000-000000000002', '55555555-0000-0000-0000-000000000001',
        'Count Product', true, true, 5);

insert into public.product_variants (id, product_id, sku, name, default_cost)
values ('55555555-0000-0000-0000-000000000003', '55555555-0000-0000-0000-000000000002',
        'CNT-SKU-1', 'Count Variant', 5);

insert into public.product_batches (id, variant_id, batch_no, expiry_date, received_at)
values ('55555555-0000-0000-0000-000000000004', '55555555-0000-0000-0000-000000000003',
        'CNT-B1', current_date + 365, now());

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"44444444-4444-4444-4444-444444444441","role":"authenticated"}', true
);
select public.post_opening_balance(
  '44444444-0000-0000-0000-000000000001',
  '55555555-0000-0000-0000-000000000003',
  '55555555-0000-0000-0000-000000000004',
  null, 'sellable', 10, 5.0000, 'OPEN-CNT', 'cnt-open-1'
);

-- Counter starts a count; expected snapshots the balance and stock does not move.
select set_config(
  'request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true
);
insert into cnt (label, id)
select 'first', (public.start_stock_count(
  '44444444-0000-0000-0000-000000000001', 'Monthly count', 'cnt-start-1'
)->>'session_id')::uuid;

insert into results
select 'start snapshots expected quantity',
  expected_qty = 10 and counted_qty is null,
  format('expected=%s counted=%s', expected_qty, counted_qty)
from public.stock_count_items where session_id = (select id from cnt where label = 'first');

insert into results
select 'count start moves no stock', on_hand_qty = 10,
       format('on_hand=%s', on_hand_qty)
from public.inventory_balances
where variant_id = '55555555-0000-0000-0000-000000000003';

-- An overlapping count at the same location is rejected.
do $$
begin
  perform public.start_stock_count(
    '44444444-0000-0000-0000-000000000001', null, 'cnt-start-overlap'
  );
  insert into results values ('overlapping count rejected', false, 'no error raised');
exception when others then
  insert into results values (
    'overlapping count rejected', sqlerrm like 'VALIDATION_FAILED%', sqlerrm
  );
end $$;

-- Submitting before every line is counted is rejected.
do $$
begin
  perform public.submit_stock_count(
    (select id from cnt where label = 'first'), 'cnt-submit-early'
  );
  insert into results values ('uncounted lines block submit', false, 'no error raised');
exception when others then
  insert into results values (
    'uncounted lines block submit', sqlerrm like 'VALIDATION_FAILED%', sqlerrm
  );
end $$;

select public.save_stock_count_lines(
  (select id from cnt where label = 'first'),
  jsonb_build_array(jsonb_build_object(
    'item_id', (
      select id from public.stock_count_items
      where session_id = (select id from cnt where label = 'first')
    ),
    'counted_qty', 7
  ))
);

select public.submit_stock_count(
  (select id from cnt where label = 'first'), 'cnt-submit-1'
);

insert into results
select 'submitted count awaits approval', status = 'submitted', status::text
from public.stock_count_sessions where id = (select id from cnt where label = 'first');

-- The counter cannot approve; an approver at another location cannot either.
do $$
begin
  perform public.approve_stock_count(
    (select id from cnt where label = 'first'), false, 'ok', 'cnt-approve-counter'
  );
  insert into results values ('counter cannot approve count', false, 'no error raised');
exception when others then
  insert into results values (
    'counter cannot approve count', sqlerrm like 'FORBIDDEN%', sqlerrm
  );
end $$;

do $$
begin
  perform set_config(
    'request.jwt.claims',
    '{"sub":"33333333-3333-3333-3333-333333333331","role":"authenticated"}', true
  );
  perform public.approve_stock_count(
    (select id from cnt where label = 'first'), false, 'ok', 'cnt-approve-outsider'
  );
  insert into results values ('other-location approver denied', false, 'no error raised');
exception when others then
  insert into results values (
    'other-location approver denied', sqlerrm like 'LOCATION_FORBIDDEN%', sqlerrm
  );
end $$;

-- The whole smoke test shares one transaction, so its movements share now().
-- Move the count start into the future to model "no movement since start".
reset role;
update public.stock_count_sessions
set started_at = now() + interval '1 hour'
where id = (select id from cnt where label = 'first');
set local role authenticated;

select set_config(
  'request.jwt.claims',
  '{"sub":"22222222-2222-2222-2222-222222222221","role":"authenticated"}', true
);
select public.approve_stock_count(
  (select id from cnt where label = 'first'), false, 'Counted shelf', 'cnt-approve-1'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true
);
insert into results
select 'approval posts the variance', on_hand_qty = 7,
       format('on_hand=%s', on_hand_qty)
from public.inventory_balances
where variant_id = '55555555-0000-0000-0000-000000000003';

insert into results
select 'count creates a posted adjustment',
  s.status = 'approved' and a.status = 'posted' and a.movement_group_id is not null,
  format('session=%s adjustment=%s', s.status, a.status)
from public.stock_count_sessions s
join public.stock_adjustments a on a.id = s.adjustment_id
where s.id = (select id from cnt where label = 'first');

insert into results
select 'count ledger group nets to the variance',
  count(*) = 1 and sum(signed_qty) = -3,
  format('rows=%s sum=%s', count(*), sum(signed_qty))
from public.inventory_movements
where reference_type = 'stock_count'
  and reference_id = (select id from cnt where label = 'first');

-- Replaying the approval does not reapply stock.
select set_config(
  'request.jwt.claims',
  '{"sub":"22222222-2222-2222-2222-222222222221","role":"authenticated"}', true
);
select public.approve_stock_count(
  (select id from cnt where label = 'first'), false, 'Counted shelf', 'cnt-approve-1'
);
select set_config(
  'request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true
);
insert into results
select 'idempotent approval does not reapply', on_hand_qty = 7,
       format('on_hand=%s', on_hand_qty)
from public.inventory_balances
where variant_id = '55555555-0000-0000-0000-000000000003';

-- Second count: a movement after start must be acknowledged, and the variance
-- is recomputed against the balance at approval.
insert into cnt (label, id)
select 'second', (public.start_stock_count(
  '44444444-0000-0000-0000-000000000001', null, 'cnt-start-2'
)->>'session_id')::uuid;

select public.save_stock_count_lines(
  (select id from cnt where label = 'second'),
  jsonb_build_array(jsonb_build_object(
    'item_id', (
      select id from public.stock_count_items
      where session_id = (select id from cnt where label = 'second')
    ),
    'counted_qty', 6
  ))
);
select public.submit_stock_count(
  (select id from cnt where label = 'second'), 'cnt-submit-2'
);

-- Backdate the start so the receipt below is "after" it in this one transaction.
reset role;
update public.stock_count_sessions
set started_at = now() - interval '1 second'
where id = (select id from cnt where label = 'second');
set local role authenticated;

select set_config(
  'request.jwt.claims',
  '{"sub":"44444444-4444-4444-4444-444444444441","role":"authenticated"}', true
);
select public.post_purchase_receipt(
  '44444444-0000-0000-0000-000000000001',
  '[{"variant_id":"55555555-0000-0000-0000-000000000003","batch_id":"55555555-0000-0000-0000-000000000004","qty":1,"unit_cost":5}]'::jsonb,
  'CNT-GRN', 'cnt-receipt-1'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"22222222-2222-2222-2222-222222222221","role":"authenticated"}', true
);
do $$
begin
  perform public.approve_stock_count(
    (select id from cnt where label = 'second'), false, null, 'cnt-approve-unacked'
  );
  insert into results values ('movement after start blocked', false, 'no error raised');
exception when others then
  insert into results values (
    'movement after start blocked', sqlerrm like 'MOVEMENTS_SINCE_COUNT%', sqlerrm
  );
end $$;

select public.approve_stock_count(
  (select id from cnt where label = 'second'), true, null, 'cnt-approve-acked'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"11111111-1111-1111-1111-111111111111","role":"authenticated"}', true
);
-- Expected at approval was 8 (7 + received 1); counted 6 means variance -2.
insert into results
select 'acknowledged variance is recomputed', on_hand_qty = 6,
       format('on_hand=%s', on_hand_qty)
from public.inventory_balances
where variant_id = '55555555-0000-0000-0000-000000000003';

-- Cancel: reason required, no stock change.
insert into cnt (label, id)
select 'cancel', (public.start_stock_count(
  '44444444-0000-0000-0000-000000000001', null, 'cnt-start-3'
)->>'session_id')::uuid;

do $$
begin
  perform public.cancel_stock_count(
    (select id from cnt where label = 'cancel'), null, 'cnt-cancel-noreason'
  );
  insert into results values ('cancel without reason denied', false, 'no error raised');
exception when others then
  insert into results values (
    'cancel without reason denied', sqlerrm like 'VALIDATION_FAILED%', sqlerrm
  );
end $$;

select public.cancel_stock_count(
  (select id from cnt where label = 'cancel'), 'Stock recount', 'cnt-cancel-1'
);

insert into results
select 'cancelled count moves no stock', on_hand_qty = 6 and s.status = 'cancelled',
       format('on_hand=%s status=%s', on_hand_qty, s.status)
from public.inventory_balances b
join public.stock_count_sessions s on s.location_id = b.location_id
where b.variant_id = '55555555-0000-0000-0000-000000000003'
  and s.id = (select id from cnt where label = 'cancel');

-- Direct writes to the count tables are denied for clients.
do $$
begin
  insert into public.stock_count_sessions (count_no, location_id, started_by)
  values ('HACK', '44444444-0000-0000-0000-000000000001',
          '11111111-1111-1111-1111-111111111111');
  insert into results values ('direct count write denied', false, 'insert succeeded');
exception when others then
  insert into results values ('direct count write denied', true, sqlerrm);
end $$;

reset role;

insert into results
select 'audit rows written', count(*) >= 4, format('rows=%s', count(*))
from public.audit_logs where entity_type = 'stock_count_session';

select check_name, case when passed then 'PASS' else 'FAIL' end as result, detail
from results;

select count(*) filter (where not passed) as failures from results;

rollback;
