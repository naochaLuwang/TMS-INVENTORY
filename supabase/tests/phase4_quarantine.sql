-- Phase 4.2 — expiry/quarantine smoke test. Runs in a transaction and rolls back.
--
--   set -a; source .env.local; set +a
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/phase4_quarantine.sql

begin;

create temp table results (check_name text, passed boolean, detail text) on commit drop;
create temp table q (label text primary key, id uuid) on commit drop;
grant all on results to authenticated;
grant all on q to authenticated;

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at
) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'quarantine-manager@test.local', '', now(), now(), now()),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'quarantine-associate@test.local', '', now(), now(), now()),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'quarantine-other@test.local', '', now(), now(), now()),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa4',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'quarantine-setup@test.local', '', now(), now(), now());

insert into public.user_roles (user_id, role_id)
select 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', id from public.roles
where code = 'warehouse_manager';
insert into public.user_roles (user_id, role_id)
select 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2', id from public.roles
where code = 'warehouse_associate';
insert into public.user_roles (user_id, role_id)
select 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3', id from public.roles
where code = 'branch_manager';
insert into public.user_roles (user_id, role_id)
select 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa4', id from public.roles
where code = 'inventory_manager';

insert into public.locations (id, code, name, type)
values
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1', 'QUAR-WH', 'Quarantine Warehouse', 'warehouse'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb2', 'QUAR-OTHER', 'Other Branch', 'branch');

insert into public.user_locations (user_id, location_id)
values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb2'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa4', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1');

insert into public.brands (id, name)
values ('cccccccc-cccc-cccc-cccc-ccccccccccc1', 'Quarantine Brand');

insert into public.products (id, brand_id, name, track_batches, track_expiry, default_cost)
values ('cccccccc-cccc-cccc-cccc-ccccccccccc2', 'cccccccc-cccc-cccc-cccc-ccccccccccc1',
        'Quarantine Product', true, true, 5);

insert into public.product_variants (id, product_id, sku, name, default_cost)
values ('cccccccc-cccc-cccc-cccc-ccccccccccc3', 'cccccccc-cccc-cccc-cccc-ccccccccccc2',
        'QUAR-SKU-1', 'Quarantine Variant', 5);

insert into public.product_batches (id, variant_id, batch_no, expiry_date, received_at)
values
  ('cccccccc-cccc-cccc-cccc-ccccccccccc4', 'cccccccc-cccc-cccc-cccc-ccccccccccc3',
   'QUAR-VALID', current_date + 365, now()),
  ('cccccccc-cccc-cccc-cccc-ccccccccccc5', 'cccccccc-cccc-cccc-cccc-ccccccccccc3',
   'QUAR-EXPIRED', current_date - 10, now());

-- Setup: 10 sellable units of the valid batch.
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa4","role":"authenticated"}', true
);
select public.post_opening_balance(
  'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1',
  'cccccccc-cccc-cccc-cccc-ccccccccccc3',
  'cccccccc-cccc-cccc-cccc-ccccccccccc4',
  null, 'sellable', 10, 5.0000, 'OPEN-QUAR', 'quar-open-1'
);

-- Reserve 2 units so only 8 are available to quarantine.
select public.reserve_stock(
  'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1',
  'cccccccc-cccc-cccc-cccc-ccccccccccc3',
  'cccccccc-cccc-cccc-cccc-ccccccccccc4',
  2, 'quarantine_test', gen_random_uuid(), null, 'quar-reserve-1'
);

-- Associate without inventory.quarantine is denied.
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2","role":"authenticated"}', true
);
do $$
begin
  perform public.quarantine_stock(
    'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1',
    '[{"variant_id":"cccccccc-cccc-cccc-cccc-ccccccccccc3","batch_id":"cccccccc-cccc-cccc-cccc-ccccccccccc4","qty":1}]'::jsonb,
    'Suspect', 'quar-assoc'
  );
  insert into results values ('associate cannot quarantine', false, 'no error raised');
exception when others then
  insert into results values (
    'associate cannot quarantine', sqlerrm like 'FORBIDDEN%', sqlerrm
  );
end $$;

select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1","role":"authenticated"}', true
);

-- Reason is required.
do $$
begin
  perform public.quarantine_stock(
    'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1',
    '[{"variant_id":"cccccccc-cccc-cccc-cccc-ccccccccccc3","batch_id":"cccccccc-cccc-cccc-cccc-ccccccccccc4","qty":1}]'::jsonb,
    '  ', 'quar-noreason'
  );
  insert into results values ('quarantine needs a reason', false, 'no error raised');
exception when others then
  insert into results values (
    'quarantine needs a reason', sqlerrm like 'VALIDATION_FAILED%', sqlerrm
  );
end $$;

-- Another location's manager cannot quarantine here.
do $$
begin
  perform set_config(
    'request.jwt.claims',
    '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3","role":"authenticated"}', true
  );
  perform public.quarantine_stock(
    'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1',
    '[{"variant_id":"cccccccc-cccc-cccc-cccc-ccccccccccc3","batch_id":"cccccccc-cccc-cccc-cccc-ccccccccccc4","qty":1}]'::jsonb,
    'Suspect', 'quar-other'
  );
  insert into results values ('other-location quarantine denied', false, 'no error raised');
exception when others then
  insert into results values (
    'other-location quarantine denied', sqlerrm like 'LOCATION_FORBIDDEN%', sqlerrm
  );
end $$;

select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1","role":"authenticated"}', true
);

-- Reserved units cannot be quarantined.
do $$
begin
  perform public.quarantine_stock(
    'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1',
    '[{"variant_id":"cccccccc-cccc-cccc-cccc-ccccccccccc3","batch_id":"cccccccc-cccc-cccc-cccc-ccccccccccc4","qty":9}]'::jsonb,
    'Damaged carton', 'quar-over'
  );
  insert into results values ('reserved units blocked from quarantine', false, 'no error raised');
exception when others then
  insert into results values (
    'reserved units blocked from quarantine', sqlerrm like 'INSUFFICIENT_STOCK%', sqlerrm
  );
end $$;

insert into results
select 'failed quarantine leaves balances intact',
  (select on_hand_qty = 10 from public.inventory_balances
   where variant_id = 'cccccccc-cccc-cccc-cccc-ccccccccccc3' and classification = 'sellable')
  and not exists (
    select 1 from public.inventory_balances
    where variant_id = 'cccccccc-cccc-cccc-cccc-ccccccccccc3' and classification = 'quarantined'
  ),
  'checked after over-quarantine';

-- Quarantine all 8 available units.
insert into q (label, id)
select 'group', (
  public.quarantine_stock(
    'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1',
    '[{"variant_id":"cccccccc-cccc-cccc-cccc-ccccccccccc3","batch_id":"cccccccc-cccc-cccc-cccc-ccccccccccc4","qty":8}]'::jsonb,
    'Damaged carton', 'quar-1'
  )->>'movement_group_id'
)::uuid;

insert into results
select 'quarantine splits sellable and quarantined balances',
  s.on_hand_qty = 2 and s.reserved_qty = 2 and qb.on_hand_qty = 8 and qb.reserved_qty = 0,
  format('sellable=%s reserved=%s quarantined=%s', s.on_hand_qty, s.reserved_qty, qb.on_hand_qty)
from public.inventory_balances s
join public.inventory_balances qb
  on qb.variant_id = s.variant_id and qb.location_id = s.location_id
 and qb.batch_id = s.batch_id and qb.classification = 'quarantined'
where s.variant_id = 'cccccccc-cccc-cccc-cccc-ccccccccccc3'
  and s.classification = 'sellable';

insert into results
select 'quarantine ledger group conserves units',
  count(*) = 2 and sum(signed_qty) = 0
  and bool_and(movement_type = 'conversion')
  and sum(case when classification = 'sellable' then signed_qty else 0 end) = -8
  and sum(case when classification = 'quarantined' then signed_qty else 0 end) = 8,
  format('rows=%s sum=%s', count(*), sum(signed_qty))
from public.inventory_movements
where movement_group_id = (select id from q where label = 'group');

insert into results
select 'quarantine records the reason',
  bool_and(reason = 'Damaged carton'),
  coalesce(max(reason), 'null')
from public.inventory_movements
where movement_group_id = (select id from q where label = 'group');

-- Replay with the same key returns the stored result and moves nothing.
insert into results
select 'idempotent quarantine replay',
  (public.quarantine_stock(
    'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1',
    '[{"variant_id":"cccccccc-cccc-cccc-cccc-ccccccccccc3","batch_id":"cccccccc-cccc-cccc-cccc-ccccccccccc4","qty":8}]'::jsonb,
    'Damaged carton', 'quar-1'
  )->>'movement_group_id')::uuid = (select id from q where label = 'group')
  and (select on_hand_qty from public.inventory_balances
       where variant_id = 'cccccccc-cccc-cccc-cccc-ccccccccccc3'
         and classification = 'quarantined') = 8
  and (select count(*) from public.inventory_movements
       where reference_type = 'quarantine') = 2,
  'replay checked';

-- Same key, different payload is rejected.
do $$
begin
  perform public.quarantine_stock(
    'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1',
    '[{"variant_id":"cccccccc-cccc-cccc-cccc-ccccccccccc3","batch_id":"cccccccc-cccc-cccc-cccc-ccccccccccc4","qty":1}]'::jsonb,
    'Damaged carton', 'quar-1'
  );
  insert into results values ('idempotency key reuse rejected', false, 'no error raised');
exception when others then
  insert into results values (
    'idempotency key reuse rejected', sqlerrm like 'IDEMPOTENCY_MISMATCH%', sqlerrm
  );
end $$;

-- Release 1 unit back to sellable (valid batch).
insert into q (label, id)
select 'release', (
  public.resolve_quarantine(
    'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1',
    '[{"variant_id":"cccccccc-cccc-cccc-cccc-ccccccccccc3","batch_id":"cccccccc-cccc-cccc-cccc-ccccccccccc4","qty":1}]'::jsonb,
    'release', 'Shelf check passed', 'quar-release-1'
  )->>'movement_group_id'
)::uuid;

insert into results
select 'release moves one unit back to sellable',
  s.on_hand_qty = 3 and qb.on_hand_qty = 7,
  format('sellable=%s quarantined=%s', s.on_hand_qty, qb.on_hand_qty)
from public.inventory_balances s
join public.inventory_balances qb
  on qb.variant_id = s.variant_id and qb.location_id = s.location_id
 and qb.batch_id = s.batch_id and qb.classification = 'quarantined'
where s.variant_id = 'cccccccc-cccc-cccc-cccc-ccccccccccc3'
  and s.classification = 'sellable';

insert into results
select 'release ledger group conserves units',
  count(*) = 2 and sum(signed_qty) = 0,
  format('rows=%s sum=%s', count(*), sum(signed_qty))
from public.inventory_movements
where movement_group_id = (select id from q where label = 'release');

-- Dispose 2 units: quarantined stock drops and total stock drops.
select public.resolve_quarantine(
  'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1',
  '[{"variant_id":"cccccccc-cccc-cccc-cccc-ccccccccccc3","batch_id":"cccccccc-cccc-cccc-cccc-ccccccccccc4","qty":2}]'::jsonb,
  'dispose', 'Write-off approved by store manager', 'quar-dispose-1'
);

insert into results
select 'disposal removes quarantined stock',
  qb.on_hand_qty = 5,
  format('quarantined=%s', qb.on_hand_qty)
from public.inventory_balances qb
where qb.variant_id = 'cccccccc-cccc-cccc-cccc-ccccccccccc3'
  and qb.classification = 'quarantined';

insert into results
select 'disposal posts an external disposal movement',
  count(*) = 1 and sum(signed_qty) = -2 and bool_and(movement_type = 'disposal'),
  format('rows=%s sum=%s', count(*), sum(signed_qty))
from public.inventory_movements
where reference_type = 'quarantine' and movement_type = 'disposal';

-- Expired batches can be quarantined but never released to sellable.
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa4","role":"authenticated"}', true
);
select public.post_opening_balance(
  'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1',
  'cccccccc-cccc-cccc-cccc-ccccccccccc3',
  'cccccccc-cccc-cccc-cccc-ccccccccccc5',
  null, 'quarantined', 3, 5.0000, 'OPEN-QUAR-EXP', 'quar-open-expired'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1","role":"authenticated"}', true
);
do $$
begin
  perform public.resolve_quarantine(
    'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1',
    '[{"variant_id":"cccccccc-cccc-cccc-cccc-ccccccccccc3","batch_id":"cccccccc-cccc-cccc-cccc-ccccccccccc5","qty":1}]'::jsonb,
    'release', 'Trying to sell expired', 'quar-release-expired'
  );
  insert into results values ('expired batch cannot be released', false, 'no error raised');
exception when others then
  insert into results values (
    'expired batch cannot be released', sqlerrm like 'BATCH_EXPIRED%', sqlerrm
  );
end $$;

insert into results
select 'expired batch stays quarantined after failed release',
  on_hand_qty = 3,
  format('on_hand=%s', on_hand_qty)
from public.inventory_balances
where variant_id = 'cccccccc-cccc-cccc-cccc-ccccccccccc3'
  and batch_id = 'cccccccc-cccc-cccc-cccc-ccccccccccc5'
  and classification = 'quarantined';

-- Unknown action and missing reason are rejected.
do $$
begin
  perform public.resolve_quarantine(
    'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1',
    '[{"variant_id":"cccccccc-cccc-cccc-cccc-ccccccccccc3","batch_id":"cccccccc-cccc-cccc-cccc-ccccccccccc4","qty":1}]'::jsonb,
    'destroy', 'Nope', 'quar-bad-action'
  );
  insert into results values ('unknown action rejected', false, 'no error raised');
exception when others then
  insert into results values (
    'unknown action rejected', sqlerrm like 'VALIDATION_FAILED%', sqlerrm
  );
end $$;

do $$
begin
  perform public.resolve_quarantine(
    'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1',
    '[{"variant_id":"cccccccc-cccc-cccc-cccc-ccccccccccc3","batch_id":"cccccccc-cccc-cccc-cccc-ccccccccccc4","qty":1}]'::jsonb,
    'dispose', '', 'quar-resolve-noreason'
  );
  insert into results values ('resolve needs a reason', false, 'no error raised');
exception when others then
  insert into results values (
    'resolve needs a reason', sqlerrm like 'VALIDATION_FAILED%', sqlerrm
  );
end $$;

-- Associate cannot resolve quarantined stock.
do $$
begin
  perform set_config(
    'request.jwt.claims',
    '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2","role":"authenticated"}', true
  );
  perform public.resolve_quarantine(
    'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1',
    '[{"variant_id":"cccccccc-cccc-cccc-cccc-ccccccccccc3","batch_id":"cccccccc-cccc-cccc-cccc-ccccccccccc4","qty":1}]'::jsonb,
    'dispose', 'Not allowed', 'quar-resolve-assoc'
  );
  insert into results values ('associate cannot resolve quarantine', false, 'no error raised');
exception when others then
  insert into results values (
    'associate cannot resolve quarantine', sqlerrm like 'FORBIDDEN%', sqlerrm
  );
end $$;

-- Direct client writes to balances stay denied.
do $$
begin
  update public.inventory_balances set on_hand_qty = 999
  where variant_id = 'cccccccc-cccc-cccc-cccc-ccccccccccc3';
  insert into results values ('direct balance write denied', false, 'update succeeded');
exception when others then
  insert into results values ('direct balance write denied', true, sqlerrm);
end $$;

-- Reconciliation: every balance for this variant equals its ledger sum.
reset role;
insert into results
select 'balances match ledger after quarantine flow',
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
  where b.variant_id = 'cccccccc-cccc-cccc-cccc-ccccccccccc3'
  group by b.id, b.on_hand_qty
  having b.on_hand_qty <> coalesce(sum(m.signed_qty), 0)
) mismatches;

insert into results
select 'audit rows written for quarantine actions',
  count(*) >= 3,
  format('rows=%s', count(*))
from public.audit_logs
where entity_type = 'inventory_movement'
  and action in ('stock.quarantined', 'stock.quarantine_released', 'stock.disposed')
  and entity_id in (
    select movement_group_id from public.inventory_movements
    where variant_id = 'cccccccc-cccc-cccc-cccc-ccccccccccc3'
  );

select check_name, case when passed then 'PASS' else 'FAIL' end as result, detail
from results;

select count(*) filter (where not passed) as failures from results;

rollback;
