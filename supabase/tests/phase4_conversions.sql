-- Phase 4.3 — tester/GWP conversion approval smoke test. Runs in a transaction and
-- rolls back. Use psql:
--
--   set -a; source .env.local; set +a
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/phase4_conversions.sql

begin;

create temp table results (check_name text, passed boolean, detail text) on commit drop;
create temp table conv (label text primary key, id uuid) on commit drop;
grant all on results to authenticated;
grant all on conv to authenticated;

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at
) values
  ('dddddddd-dddd-dddd-dddd-ddddddddddd1',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'conv-requester@test.local', '', now(), now(), now()),
  ('dddddddd-dddd-dddd-dddd-ddddddddddd2',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'conv-approver@test.local', '', now(), now(), now()),
  ('dddddddd-dddd-dddd-dddd-ddddddddddd3',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'conv-outsider@test.local', '', now(), now(), now()),
  ('dddddddd-dddd-dddd-dddd-ddddddddddd4',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'conv-setup@test.local', '', now(), now(), now());

insert into public.user_roles (user_id, role_id)
select 'dddddddd-dddd-dddd-dddd-ddddddddddd1', id from public.roles
where code = 'warehouse_associate';
insert into public.user_roles (user_id, role_id)
select 'dddddddd-dddd-dddd-dddd-ddddddddddd2', id from public.roles
where code = 'warehouse_manager';
insert into public.user_roles (user_id, role_id)
select 'dddddddd-dddd-dddd-dddd-ddddddddddd3', id from public.roles
where code = 'branch_manager';
insert into public.user_roles (user_id, role_id)
select 'dddddddd-dddd-dddd-dddd-ddddddddddd4', id from public.roles
where code = 'inventory_manager';

insert into public.locations (id, code, name, type)
values
  ('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeee1', 'CNV-WH', 'Conversion Warehouse', 'warehouse'),
  ('eeeeeeee-eeee-eeee-eeee-eeeeeeeeeee2', 'CNV-OTHER', 'Other Branch', 'branch');

insert into public.user_locations (user_id, location_id)
values
  ('dddddddd-dddd-dddd-dddd-ddddddddddd1', 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeee1'),
  ('dddddddd-dddd-dddd-dddd-ddddddddddd2', 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeee1'),
  ('dddddddd-dddd-dddd-dddd-ddddddddddd3', 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeee2'),
  ('dddddddd-dddd-dddd-dddd-ddddddddddd4', 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeee1');

insert into public.brands (id, name)
values ('ffffffff-ffff-ffff-ffff-fffffffffff1', 'Conv Brand');

insert into public.products (id, brand_id, name, track_batches, track_expiry, default_cost)
values ('ffffffff-ffff-ffff-ffff-fffffffffff2', 'ffffffff-ffff-ffff-ffff-fffffffffff1',
        'Conv Product', true, true, 5);

insert into public.product_variants (id, product_id, sku, name, default_cost)
values ('ffffffff-ffff-ffff-ffff-fffffffffff3', 'ffffffff-ffff-ffff-ffff-fffffffffff2',
        'CNV-SKU-1', 'Conv Variant', 5);

insert into public.product_batches (id, variant_id, batch_no, expiry_date, received_at)
values
  ('ffffffff-ffff-ffff-ffff-fffffffffff4', 'ffffffff-ffff-ffff-ffff-fffffffffff3',
   'CNV-VALID', current_date + 365, now()),
  ('ffffffff-ffff-ffff-ffff-fffffffffff5', 'ffffffff-ffff-ffff-ffff-fffffffffff3',
   'CNV-EXPIRED', current_date - 10, now());

-- Setup: 10 sellable units at cost 5.
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"dddddddd-dddd-dddd-dddd-ddddddddddd4","role":"authenticated"}', true
);
select public.post_opening_balance(
  'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeee1',
  'ffffffff-ffff-ffff-ffff-fffffffffff3',
  'ffffffff-ffff-ffff-ffff-fffffffffff4',
  null, 'sellable', 10, 5.0000, 'OPEN-CNV', 'cnv-open-1'
);

-- Requester raises a conversion; no stock moves yet.
select set_config(
  'request.jwt.claims',
  '{"sub":"dddddddd-dddd-dddd-dddd-ddddddddddd1","role":"authenticated"}', true
);
insert into conv (label, id)
select 'first', (public.create_stock_conversion(
  'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeee1',
  '[{"variant_id":"ffffffff-ffff-ffff-ffff-fffffffffff3","batch_id":"ffffffff-ffff-ffff-ffff-fffffffffff4","to_classification":"tester","qty":2}]'::jsonb,
  'Tester for display', 'cnv-create-1'
)->>'conversion_id')::uuid;

insert into results
select 'submitted conversion moves no stock',
  (select on_hand_qty = 10 from public.inventory_balances
   where variant_id = 'ffffffff-ffff-ffff-ffff-fffffffffff3' and classification = 'sellable')
  and not exists (
    select 1 from public.inventory_balances
    where variant_id = 'ffffffff-ffff-ffff-ffff-fffffffffff3' and classification = 'tester'
  ),
  'checked after submit';

insert into results
select 'conversion is submitted', status = 'submitted', status::text
from public.stock_conversions where id = (select id from conv where label = 'first');

insert into results
select 'requester sees conversion lines', count(*) = 1, format('rows=%s', count(*))
from public.stock_conversion_items
where conversion_id = (select id from conv where label = 'first');

-- The requester lacks inventory.convert.approve.
do $$
begin
  perform public.transition_stock_conversion(
    (select id from conv where label = 'first'), 'approve', null, 'cnv-approve-requester'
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
    '{"sub":"dddddddd-dddd-dddd-dddd-ddddddddddd3","role":"authenticated"}', true
  );
  perform public.transition_stock_conversion(
    (select id from conv where label = 'first'), 'approve', null, 'cnv-approve-outsider'
  );
  insert into results values ('other-location approver denied', false, 'no error raised');
exception when others then
  insert into results values (
    'other-location approver denied', sqlerrm like 'LOCATION_FORBIDDEN%', sqlerrm
  );
end $$;

-- Approver at the location posts the conversion atomically.
select set_config(
  'request.jwt.claims',
  '{"sub":"dddddddd-dddd-dddd-dddd-ddddddddddd2","role":"authenticated"}', true
);
select public.transition_stock_conversion(
  (select id from conv where label = 'first'), 'approve', null, 'cnv-approve-1'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"dddddddd-dddd-dddd-dddd-ddddddddddd1","role":"authenticated"}', true
);
insert into results
select 'approval splits sellable and tester balances',
  s.on_hand_qty = 8 and t.on_hand_qty = 2 and t.avg_unit_cost = 5.0000,
  format('sellable=%s tester=%s cost=%s', s.on_hand_qty, t.on_hand_qty, t.avg_unit_cost)
from public.inventory_balances s
join public.inventory_balances t
  on t.variant_id = s.variant_id and t.location_id = s.location_id
 and t.batch_id = s.batch_id and t.classification = 'tester'
where s.variant_id = 'ffffffff-ffff-ffff-ffff-fffffffffff3'
  and s.classification = 'sellable';

insert into results
select 'conversion is posted', status = 'posted' and movement_group_id is not null,
       status::text
from public.stock_conversions where id = (select id from conv where label = 'first');

insert into results
select 'conversion ledger group conserves units',
  count(*) = 2 and sum(signed_qty) = 0
  and bool_and(movement_type = 'conversion')
  and sum(case when classification = 'sellable' then signed_qty else 0 end) = -2
  and sum(case when classification = 'tester' then signed_qty else 0 end) = 2,
  format('rows=%s sum=%s', count(*), sum(signed_qty))
from public.inventory_movements
where movement_group_id = (
  select movement_group_id from public.stock_conversions
  where id = (select id from conv where label = 'first')
);

-- Replaying the same approval returns the stored result and moves no stock again.
select set_config(
  'request.jwt.claims',
  '{"sub":"dddddddd-dddd-dddd-dddd-ddddddddddd2","role":"authenticated"}', true
);
select public.transition_stock_conversion(
  (select id from conv where label = 'first'), 'approve', null, 'cnv-approve-1'
);
select set_config(
  'request.jwt.claims',
  '{"sub":"dddddddd-dddd-dddd-dddd-ddddddddddd1","role":"authenticated"}', true
);
insert into results
select 'idempotent approval does not reapply', on_hand_qty = 8,
       format('on_hand=%s', on_hand_qty)
from public.inventory_balances
where variant_id = 'ffffffff-ffff-ffff-ffff-fffffffffff3' and classification = 'sellable';

-- Reject requires a reason and leaves stock untouched.
insert into conv (label, id)
select 'reject', (public.create_stock_conversion(
  'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeee1',
  '[{"variant_id":"ffffffff-ffff-ffff-ffff-fffffffffff3","batch_id":"ffffffff-ffff-ffff-ffff-fffffffffff4","to_classification":"gwp","qty":1}]'::jsonb,
  'Gift with purchase', 'cnv-create-2'
)->>'conversion_id')::uuid;

select set_config(
  'request.jwt.claims',
  '{"sub":"dddddddd-dddd-dddd-dddd-ddddddddddd2","role":"authenticated"}', true
);
do $$
begin
  perform public.transition_stock_conversion(
    (select id from conv where label = 'reject'), 'reject', null, 'cnv-reject-noreason'
  );
  insert into results values ('reject without reason denied', false, 'no error raised');
exception when others then
  insert into results values (
    'reject without reason denied', sqlerrm like 'VALIDATION_FAILED%', sqlerrm
  );
end $$;

select public.transition_stock_conversion(
  (select id from conv where label = 'reject'), 'reject', 'Not needed', 'cnv-reject-1'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"dddddddd-dddd-dddd-dddd-ddddddddddd1","role":"authenticated"}', true
);
insert into results
select 'rejection leaves stock unchanged', on_hand_qty = 8,
       format('on_hand=%s', on_hand_qty)
from public.inventory_balances
where variant_id = 'ffffffff-ffff-ffff-ffff-fffffffffff3' and classification = 'sellable';

insert into results
select 'conversion is rejected with reason',
  status = 'rejected' and rejected_reason is not null, status::text
from public.stock_conversions where id = (select id from conv where label = 'reject');

-- Over-conversion is rejected at approval and the document stays submitted.
insert into conv (label, id)
select 'over', (public.create_stock_conversion(
  'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeee1',
  '[{"variant_id":"ffffffff-ffff-ffff-ffff-fffffffffff3","batch_id":"ffffffff-ffff-ffff-ffff-fffffffffff4","to_classification":"sample","qty":999}]'::jsonb,
  'Too many samples', 'cnv-create-3'
)->>'conversion_id')::uuid;

select set_config(
  'request.jwt.claims',
  '{"sub":"dddddddd-dddd-dddd-dddd-ddddddddddd2","role":"authenticated"}', true
);
do $$
begin
  perform public.transition_stock_conversion(
    (select id from conv where label = 'over'), 'approve', null, 'cnv-approve-over'
  );
  insert into results values ('over-conversion rejected', false, 'no error raised');
exception when others then
  insert into results values (
    'over-conversion rejected', sqlerrm like 'INSUFFICIENT_STOCK%', sqlerrm
  );
end $$;

select set_config(
  'request.jwt.claims',
  '{"sub":"dddddddd-dddd-dddd-dddd-ddddddddddd1","role":"authenticated"}', true
);
insert into results
select 'over-conversion leaves stock unchanged', on_hand_qty = 8,
       format('on_hand=%s', on_hand_qty)
from public.inventory_balances
where variant_id = 'ffffffff-ffff-ffff-ffff-fffffffffff3' and classification = 'sellable';

insert into results
select 'over-conversion document stays submitted', status = 'submitted', status::text
from public.stock_conversions where id = (select id from conv where label = 'over');

-- Expired batches cannot be converted into testers.
do $$
begin
  perform public.create_stock_conversion(
    'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeee1',
    '[{"variant_id":"ffffffff-ffff-ffff-ffff-fffffffffff3","batch_id":"ffffffff-ffff-ffff-ffff-fffffffffff5","to_classification":"tester","qty":1}]'::jsonb,
    'Expired to tester', 'cnv-create-expired'
  );
  insert into results values ('expired batch cannot be converted', false, 'no error raised');
exception when others then
  insert into results values (
    'expired batch cannot be converted', sqlerrm like 'BATCH_EXPIRED%', sqlerrm
  );
end $$;

-- Direct client writes to the document tables stay denied.
do $$
begin
  insert into public.stock_conversions (conversion_no, location_id, reason, requested_by)
  values (
    'CNV-DIRECT', 'eeeeeeee-eeee-eeee-eeee-eeeeeeeeeee1', 'bypass',
    'dddddddd-dddd-dddd-dddd-ddddddddddd1'
  );
  insert into results values ('direct conversion insert denied', false, 'insert succeeded');
exception when others then
  insert into results values ('direct conversion insert denied', true, sqlerrm);
end $$;

-- Reconciliation: every balance for this variant equals its ledger sum.
reset role;
insert into results
select 'balances match ledger after conversion flow',
  count(*) = 0,
  format('mismatches=%s', count(*))
from (
  select b.id
  from public.inventory_balances b
  left join public.inventory_movements m
    on m.variant_id = b.variant_id
   and m.location_id = b.location_id
   and m.batch_id is not distinct from b.batch_id
   and m.bin_id is not distinct from b.bin_id
   and m.classification = b.classification
  where b.variant_id = 'ffffffff-ffff-ffff-ffff-fffffffffff3'
  group by b.id, b.on_hand_qty
  having b.on_hand_qty <> coalesce(sum(m.signed_qty), 0)
) mismatches;

insert into results
select 'audit rows written for conversion actions',
  count(*) >= 3,
  format('rows=%s', count(*))
from public.audit_logs
where entity_type = 'stock_conversion'
  and action in ('conversion.submitted', 'conversion.posted', 'conversion.rejected');

select check_name, case when passed then 'PASS' else 'FAIL' end as result, detail
from results;

select count(*) filter (where not passed) as failures from results;

rollback;
