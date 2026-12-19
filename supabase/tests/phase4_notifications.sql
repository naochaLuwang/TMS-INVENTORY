-- Phase 4.4 — notification centre smoke test. Runs in a transaction and rolls
-- back. Use psql:
--
--   set -a; source .env.local; set +a
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/phase4_notifications.sql

begin;

create temp table results (check_name text, passed boolean, detail text) on commit drop;
create temp table docs (label text primary key, id uuid) on commit drop;
grant all on results to authenticated;
grant all on docs to authenticated;

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at
) values
  ('abababab-abab-abab-abab-ababababab01',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'notif-requester@test.local', '', now(), now(), now()),
  ('abababab-abab-abab-abab-ababababab02',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'notif-approver@test.local', '', now(), now(), now()),
  ('abababab-abab-abab-abab-ababababab03',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'notif-outsider@test.local', '', now(), now(), now()),
  ('abababab-abab-abab-abab-ababababab04',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'notif-setup@test.local', '', now(), now(), now());

insert into public.user_roles (user_id, role_id)
select 'abababab-abab-abab-abab-ababababab01', id from public.roles
where code = 'warehouse_associate';
insert into public.user_roles (user_id, role_id)
select 'abababab-abab-abab-abab-ababababab02', id from public.roles
where code = 'warehouse_manager';
insert into public.user_roles (user_id, role_id)
select 'abababab-abab-abab-abab-ababababab03', id from public.roles
where code = 'branch_manager';
insert into public.user_roles (user_id, role_id)
select 'abababab-abab-abab-abab-ababababab04', id from public.roles
where code = 'inventory_manager';

insert into public.locations (id, code, name, type)
values
  ('acacacac-acac-acac-acac-acacacacac01', 'NOTIF-WH', 'Notification Warehouse', 'warehouse'),
  ('acacacac-acac-acac-acac-acacacacac02', 'NOTIF-OTHER', 'Other Branch', 'branch');

insert into public.user_locations (user_id, location_id)
values
  ('abababab-abab-abab-abab-ababababab01', 'acacacac-acac-acac-acac-acacacacac01'),
  ('abababab-abab-abab-abab-ababababab02', 'acacacac-acac-acac-acac-acacacacac01'),
  ('abababab-abab-abab-abab-ababababab03', 'acacacac-acac-acac-acac-acacacacac02'),
  ('abababab-abab-abab-abab-ababababab04', 'acacacac-acac-acac-acac-acacacacac01');

insert into public.brands (id, name)
values ('adadadad-adad-adad-adad-adadadadad01', 'Notif Brand');

insert into public.products (id, brand_id, name, track_batches, track_expiry, default_cost)
values ('adadadad-adad-adad-adad-adadadadad02', 'adadadad-adad-adad-adad-adadadadad01',
        'Notif Product', true, true, 5);

insert into public.product_variants (id, product_id, sku, name, default_cost)
values ('adadadad-adad-adad-adad-adadadadad03', 'adadadad-adad-adad-adad-adadadadad02',
        'NOTIF-SKU-1', 'Notif Variant', 5);

insert into public.product_batches (id, variant_id, batch_no, expiry_date, received_at)
values ('adadadad-adad-adad-adad-adadadadad04', 'adadadad-adad-adad-adad-adadadadad03',
        'NOTIF-B1', current_date + 365, now());

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"abababab-abab-abab-abab-ababababab04","role":"authenticated"}', true
);
select public.post_opening_balance(
  'acacacac-acac-acac-acac-acacacacac01',
  'adadadad-adad-adad-adad-adadadadad03',
  'adadadad-adad-adad-adad-adadadadad04',
  null, 'sellable', 10, 5.0000, 'OPEN-NOTIF', 'notif-open-1'
);

-- Requester submits an adjustment: approvers at the location are notified.
select set_config(
  'request.jwt.claims',
  '{"sub":"abababab-abab-abab-abab-ababababab01","role":"authenticated"}', true
);
insert into docs (label, id)
select 'adj', (public.create_stock_adjustment(
  'acacacac-acac-acac-acac-acacacacac01',
  '[{"variant_id":"adadadad-adad-adad-adad-adadadadad03","batch_id":"adadadad-adad-adad-adad-adadadadad04","qty_delta":-1}]'::jsonb,
  'Damaged unit', null, 'notif-adj-create'
)->>'adjustment_id')::uuid;

reset role;
insert into results
select 'submission notifies the approver',
  count(*) = 1,
  format('rows=%s', count(*))
from public.notifications
where user_id = 'abababab-abab-abab-abab-ababababab02'
  and kind = 'adjustment.submitted'
  and entity_id = (select id from docs where label = 'adj');

insert into results
select 'submission does not notify the requester or other locations',
  count(*) = 0,
  format('rows=%s', count(*))
from public.notifications
where user_id in (
  'abababab-abab-abab-abab-ababababab01',
  'abababab-abab-abab-abab-ababababab03'
)
  and entity_id = (select id from docs where label = 'adj');

-- Approver decides: the requester is notified, the approver is not.
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"abababab-abab-abab-abab-ababababab02","role":"authenticated"}', true
);
select public.transition_stock_adjustment(
  (select id from docs where label = 'adj'), 'approve', null, 'notif-adj-approve'
);
reset role;

insert into results
select 'decision notifies the requester',
  count(*) = 1,
  format('rows=%s', count(*))
from public.notifications
where user_id = 'abababab-abab-abab-abab-ababababab01'
  and kind = 'adjustment.posted'
  and entity_id = (select id from docs where label = 'adj');

-- Conversions notify their approvers too.
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"abababab-abab-abab-abab-ababababab01","role":"authenticated"}', true
);
insert into docs (label, id)
select 'conv', (public.create_stock_conversion(
  'acacacac-acac-acac-acac-acacacacac01',
  '[{"variant_id":"adadadad-adad-adad-adad-adadadadad03","batch_id":"adadadad-adad-adad-adad-adadadadad04","to_classification":"tester","qty":1}]'::jsonb,
  'Display tester', 'notif-conv-create'
)->>'conversion_id')::uuid;
reset role;

insert into results
select 'conversion submission notifies its approver',
  count(*) = 1,
  format('rows=%s', count(*))
from public.notifications
where user_id = 'abababab-abab-abab-abab-ababababab02'
  and kind = 'conversion.submitted'
  and entity_id = (select id from docs where label = 'conv');

-- RLS: a user cannot read another user's notifications.
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"abababab-abab-abab-abab-ababababab02","role":"authenticated"}', true
);
insert into results
select 'other users'' notifications are hidden',
  count(*) = 0,
  format('visible=%s', count(*))
from public.notifications
where user_id = 'abababab-abab-abab-abab-ababababab01';

-- Marking read works on own rows only.
update public.notifications
set read_at = now()
where id = (
  select id from public.notifications
  where user_id = 'abababab-abab-abab-abab-ababababab01'
  limit 1
);
reset role;
insert into results
select 'cannot mark another user''s notification read',
  count(*) = 1 and bool_and(read_at is null),
  format('rows=%s', count(*))
from public.notifications
where user_id = 'abababab-abab-abab-abab-ababababab01';

-- The recipient can mark their own notification read.
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"abababab-abab-abab-abab-ababababab01","role":"authenticated"}', true
);
update public.notifications
set read_at = now()
where user_id = 'abababab-abab-abab-abab-ababababab01' and read_at is null;

insert into results
select 'recipient can mark own notification read',
  count(*) = 0,
  format('unread=%s', count(*))
from public.notifications
where user_id = 'abababab-abab-abab-abab-ababababab01' and read_at is null;

-- Only read_at is updatable; the title is not.
do $$
begin
  update public.notifications set title = 'changed'
  where user_id = 'abababab-abab-abab-abab-ababababab01';
  insert into results values ('other columns are not updatable', false, 'update succeeded');
exception when others then
  insert into results values ('other columns are not updatable', true, sqlerrm);
end $$;

-- Clients cannot insert notifications or call the producer helper.
do $$
begin
  insert into public.notifications (user_id, kind, title, dedupe_key)
  values (
    'abababab-abab-abab-abab-ababababab01', 'fake', 'Fake', 'fake-1'
  );
  insert into results values ('direct notification insert denied', false, 'insert succeeded');
exception when others then
  insert into results values ('direct notification insert denied', true, sqlerrm);
end $$;

do $$
begin
  perform app.notify(
    'abababab-abab-abab-abab-ababababab01', 'fake', 'Fake', null, null,
    null, null, 'fake-2'
  );
  insert into results values ('app.notify is not callable by clients', false, 'call succeeded');
exception when others then
  insert into results values ('app.notify is not callable by clients', true, sqlerrm);
end $$;

-- Dedupe key is unique per user.
reset role;
do $$
begin
  insert into public.notifications (user_id, kind, title, dedupe_key)
  select user_id, 'adjustment.submitted', 'Duplicate', dedupe_key
  from public.notifications
  where user_id = 'abababab-abab-abab-abab-ababababab02'
    and kind = 'adjustment.submitted'
  limit 1;
  insert into results values ('dedupe key is unique per user', false, 'insert succeeded');
exception when unique_violation then
  insert into results values ('dedupe key is unique per user', true, 'unique violation');
end $$;

select check_name, case when passed then 'PASS' else 'FAIL' end as result, detail
from results;

select count(*) filter (where not passed) as failures from results;

rollback;
