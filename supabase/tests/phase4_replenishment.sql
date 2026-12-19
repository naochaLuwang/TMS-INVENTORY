-- Phase 4.5 — replenishment (reorder rules + suggestions) smoke test. Runs in a
-- transaction and rolls back. Use psql:
--
--   set -a; source .env.local; set +a
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/phase4_replenishment.sql

begin;

create temp table results (check_name text, passed boolean, detail text) on commit drop;
create temp table rules (label text primary key, id uuid) on commit drop;
grant all on results to authenticated;
grant all on rules to authenticated;

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at
) values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'rep-manager@test.local', '', now(), now(), now()),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'rep-other@test.local', '', now(), now(), now()),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'rep-associate@test.local', '', now(), now(), now()),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa4',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'rep-setup@test.local', '', now(), now(), now());

insert into public.user_roles (user_id, role_id)
select 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', id from public.roles
where code = 'branch_manager';
insert into public.user_roles (user_id, role_id)
select 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2', id from public.roles
where code = 'branch_manager';
insert into public.user_roles (user_id, role_id)
select 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3', id from public.roles
where code = 'branch_associate';
insert into public.user_roles (user_id, role_id)
select 'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa4', id from public.roles
where code = 'inventory_manager';

insert into public.locations (id, code, name, type)
values
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1', 'REP-A', 'Replenish Branch', 'branch'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb2', 'REP-B', 'Other Branch', 'branch');

insert into public.user_locations (user_id, location_id)
values
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb2'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1'),
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa4', 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1');

insert into public.brands (id, name)
values ('cccccccc-cccc-cccc-cccc-ccccccccccc1', 'Rep Brand');

insert into public.products (id, brand_id, name, track_batches, track_expiry, default_cost)
values ('cccccccc-cccc-cccc-cccc-ccccccccccc2', 'cccccccc-cccc-cccc-cccc-ccccccccccc1',
        'Rep Product', true, true, 5);

insert into public.product_variants (id, product_id, sku, name, default_cost)
values ('cccccccc-cccc-cccc-cccc-ccccccccccc3', 'cccccccc-cccc-cccc-cccc-ccccccccccc2',
        'REP-SKU-1', 'Rep Variant', 5);

insert into public.product_batches (id, variant_id, batch_no, expiry_date, received_at)
values
  ('cccccccc-cccc-cccc-cccc-ccccccccccc4', 'cccccccc-cccc-cccc-cccc-ccccccccccc3',
   'REP-VALID', current_date + 365, now()),
  ('cccccccc-cccc-cccc-cccc-ccccccccccc5', 'cccccccc-cccc-cccc-cccc-ccccccccccc3',
   'REP-EXPIRED', current_date - 10, now());

-- Setup: 10 sellable units at branch A.
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa4","role":"authenticated"}', true
);
select public.post_opening_balance(
  'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1',
  'cccccccc-cccc-cccc-cccc-ccccccccccc3',
  'cccccccc-cccc-cccc-cccc-ccccccccccc4',
  null, 'sellable', 10, 5.0000, 'OPEN-REP', 'rep-open-1'
);

-- A branch associate has no inventory.replenish.
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa3","role":"authenticated"}', true
);
do $$
begin
  perform public.set_reorder_rule(
    'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1',
    'cccccccc-cccc-cccc-cccc-ccccccccccc3', 5, 10, true, 'rep-rule-assoc'
  );
  insert into results values ('associate cannot set rule', false, 'no error raised');
exception when others then
  insert into results values ('associate cannot set rule', sqlerrm like 'FORBIDDEN%', sqlerrm);
end $$;

-- A manager at another location cannot set rules for branch A.
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2","role":"authenticated"}', true
);
do $$
begin
  perform public.set_reorder_rule(
    'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1',
    'cccccccc-cccc-cccc-cccc-ccccccccccc3', 5, 10, true, 'rep-rule-outsider'
  );
  insert into results values ('other-location manager cannot set rule', false, 'no error raised');
exception when others then
  insert into results values (
    'other-location manager cannot set rule', sqlerrm like 'LOCATION_FORBIDDEN%', sqlerrm
  );
end $$;

-- The manager who controls branch A sets a rule.
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1","role":"authenticated"}', true
);
insert into rules (label, id)
select 'first', (
  public.set_reorder_rule(
    'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1',
    'cccccccc-cccc-cccc-cccc-ccccccccccc3', 5, 10, true, 'rep-rule-1'
  ) ->> 'rule_id'
)::uuid;

insert into results
select 'rule stored for location and variant', count(*) = 1, format('rows=%s', count(*))
from public.reorder_rules
where location_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1'
  and variant_id = 'cccccccc-cccc-cccc-cccc-ccccccccccc3';

-- Replaying the same key and payload returns the stored result.
insert into results
select 'idempotent replay returns the same rule',
  (
    public.set_reorder_rule(
      'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1',
      'cccccccc-cccc-cccc-cccc-ccccccccccc3', 5, 10, true, 'rep-rule-1'
    ) ->> 'rule_id'
  )::uuid = (select id from rules where label = 'first'),
  'replay';

-- The same key with a different payload is rejected.
do $$
begin
  perform public.set_reorder_rule(
    'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1',
    'cccccccc-cccc-cccc-cccc-ccccccccccc3', 6, 10, true, 'rep-rule-1'
  );
  insert into results values ('same key different payload rejected', false, 'no error raised');
exception when others then
  insert into results values (
    'same key different payload rejected', sqlerrm like 'IDEMPOTENCY_MISMATCH%', sqlerrm
  );
end $$;

-- Target must exceed the reorder point.
do $$
begin
  perform public.set_reorder_rule(
    'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1',
    'cccccccc-cccc-cccc-cccc-ccccccccccc3', 10, 10, true, 'rep-rule-bad'
  );
  insert into results values ('target must exceed point', false, 'no error raised');
exception when others then
  insert into results values (
    'target must exceed point', sqlerrm like 'VALIDATION_FAILED%', sqlerrm
  );
end $$;

-- Unknown variant is rejected.
do $$
begin
  perform public.set_reorder_rule(
    'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1',
    '99999999-9999-4999-8999-999999999999', 5, 10, true, 'rep-rule-novariant'
  );
  insert into results values ('unknown variant rejected', false, 'no error raised');
exception when others then
  insert into results values (
    'unknown variant rejected', sqlerrm like 'NOT_FOUND%', sqlerrm
  );
end $$;

-- Available (10) is above the reorder point (5): no suggestion.
insert into results
select 'no suggestion above the reorder point', count(*) = 0, format('rows=%s', count(*))
from public.list_replenishment_suggestions('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1');

-- Raise the point above available: the shortfall up to the target is suggested.
select public.set_reorder_rule(
  'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1',
  'cccccccc-cccc-cccc-cccc-ccccccccccc3', 12, 20, true, 'rep-rule-2'
);
insert into results
select 'suggestion below the reorder point',
  available = 10 and suggested_qty = 10 and reorder_point = 12 and target_qty = 20,
  format('available=%s suggested=%s', available, suggested_qty)
from public.list_replenishment_suggestions('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1');

-- An inactive rule is not suggested.
select public.set_reorder_rule(
  'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1',
  'cccccccc-cccc-cccc-cccc-ccccccccccc3', 12, 20, false, 'rep-rule-3'
);
insert into results
select 'inactive rule not suggested', count(*) = 0, format('rows=%s', count(*))
from public.list_replenishment_suggestions('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1');

select public.set_reorder_rule(
  'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1',
  'cccccccc-cccc-cccc-cccc-ccccccccccc3', 12, 20, true, 'rep-rule-4'
);

-- Expired batches do not count as available stock.
reset role;
update public.product_batches
set expiry_date = current_date - 1
where id = 'cccccccc-cccc-cccc-cccc-ccccccccccc4';
set local role authenticated;
insert into results
select 'expired stock excluded from available',
  available = 0 and suggested_qty = 20,
  format('available=%s suggested=%s', available, suggested_qty)
from public.list_replenishment_suggestions('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1');

-- Another location's manager cannot read branch A's suggestions or rules.
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa2","role":"authenticated"}', true
);
do $$
begin
  perform * from public.list_replenishment_suggestions('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1');
  insert into results values ('other-location manager cannot list suggestions', false, 'no error raised');
exception when others then
  insert into results values (
    'other-location manager cannot list suggestions', sqlerrm like 'LOCATION_FORBIDDEN%', sqlerrm
  );
end $$;

insert into results
select 'other-location manager reads no rules', count(*) = 0, format('rows=%s', count(*))
from public.reorder_rules
where location_id = 'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1';

-- Direct client writes stay denied.
select set_config(
  'request.jwt.claims',
  '{"sub":"aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1","role":"authenticated"}', true
);
do $$
begin
  insert into public.reorder_rules (
    location_id, variant_id, reorder_point, target_qty, created_by
  ) values (
    'bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbb1',
    'cccccccc-cccc-cccc-cccc-ccccccccccc3', 1, 2,
    'aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaa1'
  );
  insert into results values ('direct rule insert denied', false, 'insert succeeded');
exception when others then
  insert into results values ('direct rule insert denied', true, sqlerrm);
end $$;

reset role;
insert into results
select 'audit rows written for rule changes', count(*) >= 4, format('rows=%s', count(*))
from public.audit_logs
where entity_type = 'reorder_rule' and action = 'reorder_rule.saved';

insert into results
select 'rules moved no stock', on_hand_qty = 10 and reserved_qty = 0,
       format('on_hand=%s reserved=%s', on_hand_qty, reserved_qty)
from public.inventory_balances
where variant_id = 'cccccccc-cccc-cccc-cccc-ccccccccccc3'
  and classification = 'sellable';

select check_name, case when passed then 'PASS' else 'FAIL' end as result, detail
from results;

select count(*) filter (where not passed) as failures from results;

rollback;
