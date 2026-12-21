-- Phase 6 — native POS smoke test. Runs in a transaction and rolls back. Use psql:
--
--   set -a; source .env.local; set +a
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/pos_smoke.sql

begin;

create temp table results (check_name text, passed boolean, detail text) on commit drop;
create temp table pos_ctx (k text primary key, v jsonb) on commit drop;
create temp table pos_tokens (k text primary key, token text not null) on commit drop;
grant all on results, pos_ctx, pos_tokens to authenticated;

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at
) values
  ('a1111111-1111-1111-1111-111111111111',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'pos-manager@test.local', '', now(), now(), now()),
  ('a1111111-1111-1111-1111-111111111112',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'pos-cashier@test.local', '', now(), now(), now()),
  ('a1111111-1111-1111-1111-111111111113',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'pos-other@test.local', '', now(), now(), now()),
  ('a1111111-1111-1111-1111-111111111114',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'pos-viewer@test.local', '', now(), now(), now()),
  ('a1111111-1111-1111-1111-111111111115',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'pos-stocker@test.local', '', now(), now(), now()),
  ('a1111111-1111-1111-1111-111111111116',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'pos-admin@test.local', '', now(), now(), now());

insert into public.user_roles (user_id, role_id)
select 'a1111111-1111-1111-1111-111111111111', id from public.roles where code = 'branch_manager';
insert into public.user_roles (user_id, role_id)
select 'a1111111-1111-1111-1111-111111111112', id from public.roles where code = 'branch_associate';
insert into public.user_roles (user_id, role_id)
select 'a1111111-1111-1111-1111-111111111113', id from public.roles where code = 'branch_associate';
insert into public.user_roles (user_id, role_id)
select 'a1111111-1111-1111-1111-111111111114', id from public.roles where code = 'viewer';
insert into public.user_roles (user_id, role_id)
select 'a1111111-1111-1111-1111-111111111115', id from public.roles where code = 'inventory_manager';
insert into public.user_roles (user_id, role_id)
select 'a1111111-1111-1111-1111-111111111116', id from public.roles where code = 'super_admin';

-- Test fixture: branch manager also holds admin.roles (still scoped to branch A).
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id from public.roles r
join public.permissions p on p.code = 'admin.roles'
where r.code = 'branch_manager'
on conflict do nothing;

-- Keep the cashier role matrix deterministic if the dev project was customised.
delete from public.role_permissions
where role_id = (select id from public.roles where code = 'branch_associate')
  and permission_id = (select id from public.permissions where code = 'pos.discount');

insert into public.locations (id, code, name, type, address) values
  ('b2222222-2222-2222-2222-222222222221', 'POS-A', 'POS Branch A', 'branch', '1 Main Road'),
  ('b2222222-2222-2222-2222-222222222222', 'POS-B', 'POS Branch B', 'branch', '2 Side Road');

insert into public.user_locations (user_id, location_id) values
  ('a1111111-1111-1111-1111-111111111111', 'b2222222-2222-2222-2222-222222222221'),
  ('a1111111-1111-1111-1111-111111111112', 'b2222222-2222-2222-2222-222222222221'),
  ('a1111111-1111-1111-1111-111111111113', 'b2222222-2222-2222-2222-222222222222'),
  ('a1111111-1111-1111-1111-111111111114', 'b2222222-2222-2222-2222-222222222221'),
  ('a1111111-1111-1111-1111-111111111115', 'b2222222-2222-2222-2222-222222222221');

insert into public.products (
  id, name, hsn_code, gst_rate, mrp, default_cost, selling_price,
  track_batches, track_expiry
) values
  ('c3333333-3333-3333-3333-333333333331', 'POS Batch Product', '3304', 18, 500, 300, 450, true, true),
  ('c3333333-3333-3333-3333-333333333332', 'POS Simple Product', '3304', 0, 200, 100, null, false, false),
  ('c3333333-3333-3333-3333-333333333333', 'POS Unpriced Product', '3304', 5, null, 50, null, false, false);

insert into public.product_variants (
  id, product_id, sku, name, mrp, default_cost, selling_price
) values
  ('d4444444-4444-4444-4444-444444444441', 'c3333333-3333-3333-3333-333333333331',
   'POS-A', 'POS Batch SKU', 500, 300, 450),
  ('d4444444-4444-4444-4444-444444444442', 'c3333333-3333-3333-3333-333333333332',
   'POS-B', 'POS Simple SKU', 200, 100, null),
  ('d4444444-4444-4444-4444-444444444443', 'c3333333-3333-3333-3333-333333333333',
   'POS-C', 'POS Unpriced SKU', null, 50, null);

insert into public.product_batches (id, variant_id, batch_no, expiry_date, received_at) values
  ('e5555555-5555-5555-5555-555555555551', 'd4444444-4444-4444-4444-444444444441',
   'SOON', current_date + 30, now() - interval '5 days'),
  ('e5555555-5555-5555-5555-555555555552', 'd4444444-4444-4444-4444-444444444441',
   'LATE', current_date + 300, now() - interval '1 day');

insert into public.pos_stations (id, location_id, name, created_by) values
  ('f6666666-6666-6666-6666-666666666661',
   'b2222222-2222-2222-2222-222222222221', 'Counter A',
   'a1111111-1111-1111-1111-111111111111'),
  ('f6666666-6666-6666-6666-666666666662',
   'b2222222-2222-2222-2222-222222222222', 'Counter B',
   'a1111111-1111-1111-1111-111111111111');

insert into private.pos_station_secrets (
  station_id, passcode_hash, updated_by
) values
  ('f6666666-6666-6666-6666-666666666661',
   extensions.crypt('1234', extensions.gen_salt('bf', 4)),
   'a1111111-1111-1111-1111-111111111111'),
  ('f6666666-6666-6666-6666-666666666662',
   extensions.crypt('5678', extensions.gen_salt('bf', 4)),
   'a1111111-1111-1111-1111-111111111111');

set local role authenticated;

-- Seeded stock through the real opening RPC as inventory_manager.
select set_config(
  'request.jwt.claims',
  '{"sub":"a1111111-1111-1111-1111-111111111115","role":"authenticated"}', true
);
select public.post_opening_balance(
  'b2222222-2222-2222-2222-222222222221',
  'd4444444-4444-4444-4444-444444444441',
  'e5555555-5555-5555-5555-555555555551',
  null, 'sellable', 2, 320, 'POS-OPEN-SOON', 'pos-open-soon'
);
select public.post_opening_balance(
  'b2222222-2222-2222-2222-222222222221',
  'd4444444-4444-4444-4444-444444444441',
  'e5555555-5555-5555-5555-555555555552',
  null, 'sellable', 3, 300, 'POS-OPEN-LATE', 'pos-open-late'
);
select public.post_opening_balance(
  'b2222222-2222-2222-2222-222222222221',
  'd4444444-4444-4444-4444-444444444442',
  null, null, 'sellable', 5, 100, 'POS-OPEN-SIMPLE', 'pos-open-simple'
);
select public.post_opening_balance(
  'b2222222-2222-2222-2222-222222222221',
  'd4444444-4444-4444-4444-444444444443',
  null, null, 'sellable', 1, 50, 'POS-OPEN-UNPRICED', 'pos-open-unpriced'
);

select set_config(
  'request.jwt.claims',
  '{"sub":"a1111111-1111-1111-1111-111111111111","role":"authenticated"}', true
);

-- Unlock station sessions for each acting user.
do $$
declare
  v jsonb;
begin
  perform set_config(
    'request.jwt.claims',
    '{"sub":"a1111111-1111-1111-1111-111111111112","role":"authenticated"}', true
  );
  v := public.unlock_pos_station('f6666666-6666-6666-6666-666666666661', '1234');
  insert into pos_tokens values ('cashier_a', v ->> 'token');

  perform set_config(
    'request.jwt.claims',
    '{"sub":"a1111111-1111-1111-1111-111111111111","role":"authenticated"}', true
  );
  v := public.unlock_pos_station('f6666666-6666-6666-6666-666666666661', '1234');
  insert into pos_tokens values ('manager_a', v ->> 'token');

  perform set_config(
    'request.jwt.claims',
    '{"sub":"a1111111-1111-1111-1111-111111111115","role":"authenticated"}', true
  );
  v := public.unlock_pos_station('f6666666-6666-6666-6666-666666666661', '1234');
  insert into pos_tokens values ('stocker_a', v ->> 'token');

  perform set_config(
    'request.jwt.claims',
    '{"sub":"a1111111-1111-1111-1111-111111111113","role":"authenticated"}', true
  );
  v := public.unlock_pos_station('f6666666-6666-6666-6666-666666666662', '5678');
  insert into pos_tokens values ('other_b', v ->> 'token');

  perform set_config(
    'request.jwt.claims',
    '{"sub":"a1111111-1111-1111-1111-111111111111","role":"authenticated"}', true
  );
end $$;

do $$
declare
  v_session jsonb;
begin
  v_session := public.get_pos_station_session(
    (select token from pos_tokens where k = 'manager_a')
  );
  insert into results values (
    'station session resolves station and location',
    v_session ->> 'station_id' = 'f6666666-6666-6666-6666-666666666661'
      and v_session ->> 'location_id' = 'b2222222-2222-2222-2222-222222222221'
      and v_session ->> 'station_name' = 'Counter A'
      and v_session ? 'expires_at',
    v_session::text
  );
  insert into results values (
    'invalid station token resolves to no session',
    public.get_pos_station_session('not-a-station-token') is null,
    'null session'
  );
  insert into results values (
    'station list is location scoped',
    (select count(*) from public.pos_stations
     where location_id = 'b2222222-2222-2222-2222-222222222221') = 1
      and (select count(*) from public.pos_stations
           where location_id = 'b2222222-2222-2222-2222-222222222222') = 0,
    'RLS select'
  );
end $$;

-- Permissions seeded on roles.
do $$
declare
  v_assoc integer;
  v_manager integer;
  v_viewer integer;
  v_sensitive integer;
begin
  select count(*) into v_assoc from public.role_permissions rp
  join public.roles r on r.id = rp.role_id
  join public.permissions p on p.id = rp.permission_id
  where r.code = 'branch_associate' and p.code like 'pos.%';
  select count(*) into v_manager from public.role_permissions rp
  join public.roles r on r.id = rp.role_id
  join public.permissions p on p.id = rp.permission_id
  where r.code = 'branch_manager' and p.code like 'pos.%';
  select count(*) into v_viewer from public.role_permissions rp
  join public.roles r on r.id = rp.role_id
  join public.permissions p on p.id = rp.permission_id
  where r.code = 'viewer' and p.code like 'pos.%';
  select count(*) into v_sensitive from public.role_permissions rp
  join public.roles r on r.id = rp.role_id
  join public.permissions p on p.id = rp.permission_id
  where r.code = 'branch_associate'
    and p.code in ('pos.discount', 'pos.price_override', 'pos.void', 'pos.refund', 'pos.settings');
  insert into results values (
    'POS permissions seeded on roles',
    v_assoc = 3 and v_manager = 8 and v_viewer = 0 and v_sensitive = 0,
    format('associate=%s manager=%s viewer=%s sensitive=%s', v_assoc, v_manager, v_viewer, v_sensitive)
  );
end $$;

-- POS settings: manager can write, cashier can read, other location cannot read.
do $$
begin
  insert into public.pos_settings (location_id, receipt_header, gstin, footer_note, updated_by)
  values ('b2222222-2222-2222-2222-222222222221', 'THE MAKEUP STORE', '27ABCDE1234F1Z5', 'Thank you', auth.uid());
  update public.pos_settings
  set footer_note = 'Thank you for shopping'
  where location_id = 'b2222222-2222-2222-2222-222222222221';
  insert into results values (
    'manager writes POS settings',
    (select footer_note from public.pos_settings where location_id = 'b2222222-2222-2222-2222-222222222221') = 'Thank you for shopping',
    'row inserted and updated'
  );
exception when others then
  insert into results values ('manager writes POS settings', false, sqlerrm);
end $$;

select set_config(
  'request.jwt.claims',
  '{"sub":"a1111111-1111-1111-1111-111111111112","role":"authenticated"}', true
);
do $$
begin
  insert into results values (
    'cashier reads POS settings',
    (select count(*) from public.pos_settings where location_id = 'b2222222-2222-2222-2222-222222222221') = 1,
    'select count'
  );
  update public.pos_settings
  set footer_note = 'hacked'
  where location_id = 'b2222222-2222-2222-2222-222222222221';
  insert into results values (
    'cashier cannot edit POS settings',
    (select footer_note from public.pos_settings
     where location_id = 'b2222222-2222-2222-2222-222222222221') = 'Thank you for shopping',
    'footer unchanged'
  );
end $$;

select set_config(
  'request.jwt.claims',
  '{"sub":"a1111111-1111-1111-1111-111111111113","role":"authenticated"}', true
);
do $$
begin
  insert into results values (
    'other location cannot read POS settings',
    (select count(*) from public.pos_settings where location_id = 'b2222222-2222-2222-2222-222222222221') = 0,
    'select count'
  );
end $$;

-- Cashier at branch A from here on.
select set_config(
  'request.jwt.claims',
  '{"sub":"a1111111-1111-1111-1111-111111111112","role":"authenticated"}', true
);

-- No open shift blocks sales; station sessions are actor-bound; other-location stations are refused.
do $$
begin
  perform public.pos_complete_sale_with_customer(
    (select token from pos_tokens where k = 'cashier_a'),
    '[{"variant_id":"d4444444-4444-4444-4444-444444444442","qty":1}]'::jsonb,
    '[{"method":"cash","amount":200}]'::jsonb,
    null, null, null, null, null, 'pos-sale-no-shift'
  );
  insert into results values ('sale requires an open shift', false, 'no error raised');
exception when others then
  insert into results values ('sale requires an open shift', sqlerrm like 'NO_OPEN_SHIFT%', sqlerrm);
end $$;

do $$
begin
  perform public.pos_complete_sale_with_customer(
    (select token from pos_tokens where k = 'manager_a'),
    '[{"variant_id":"d4444444-4444-4444-4444-444444444442","qty":1}]'::jsonb,
    '[{"method":"cash","amount":200}]'::jsonb,
    null, null, null, null, null, 'pos-sale-other-actors-token'
  );
  insert into results values ('station session cannot be used by another actor', false, 'no error raised');
exception when others then
  insert into results values (
    'station session cannot be used by another actor', sqlerrm like 'STATION_LOCKED%', sqlerrm
  );
end $$;

do $$
begin
  perform public.unlock_pos_station('f6666666-6666-6666-6666-666666666662', '5678');
  insert into results values ('cashier cannot unlock station at another location', false, 'no error raised');
exception when others then
  insert into results values (
    'cashier cannot unlock station at another location', sqlerrm like 'LOCATION_FORBIDDEN%', sqlerrm
  );
end $$;

do $$
begin
  perform public.admin_create_pos_station(
    'b2222222-2222-2222-2222-222222222221', 'Counter Hack', '9999'
  );
  insert into results values ('non-admin cashier cannot create station', false, 'no error raised');
exception when others then
  insert into results values (
    'non-admin cashier cannot create station', sqlerrm like 'FORBIDDEN%', sqlerrm
  );
end $$;

-- Open shift with a float; replay is stable; a second open shift is refused.
do $$
declare
  v_first jsonb;
  v_replay jsonb;
begin
  v_first := public.pos_open_shift(
    (select token from pos_tokens where k = 'cashier_a'), 2000, 'pos-open-shift-a'
  );
  v_replay := public.pos_open_shift(
    (select token from pos_tokens where k = 'cashier_a'), 2000, 'pos-open-shift-a'
  );
  insert into pos_ctx values ('shift1', v_first);
  insert into results values (
    'open shift with float',
    v_first ->> 'status' = 'open'
      and (v_first ->> 'shift_no') like 'SHIFT-%'
      and (v_first ->> 'opening_float')::numeric = 2000
      and (v_first ->> 'station_id') = 'f6666666-6666-6666-6666-666666666661'
      and (v_first ->> 'location_id') = 'b2222222-2222-2222-2222-222222222221',
    v_first::text
  );
  insert into results values (
    'open shift replay returns same shift',
    v_replay ->> 'shift_id' = v_first ->> 'shift_id',
    v_replay::text
  );
  begin
    perform public.pos_open_shift(
      (select token from pos_tokens where k = 'cashier_a'), 100, 'pos-open-shift-second'
    );
    insert into results values ('second open shift refused', false, 'no error raised');
  exception when others then
    insert into results values ('second open shift refused', sqlerrm like 'CONFLICT%', sqlerrm);
  end;
end $$;

-- Discounts, overrides and unpriced lines are refused for a cashier without permission.
do $$
begin
  perform public.pos_complete_sale_with_customer(
    (select token from pos_tokens where k = 'cashier_a'),
    '[{"variant_id":"d4444444-4444-4444-4444-444444444442","qty":1,"discount":10}]'::jsonb,
    '[{"method":"cash","amount":190}]'::jsonb,
    null, null, null, null, null, 'pos-cashier-discount'
  );
  insert into results values ('cashier cannot apply discount', false, 'no error raised');
exception when others then
  insert into results values ('cashier cannot apply discount', sqlerrm like 'FORBIDDEN%', sqlerrm);
end $$;

do $$
begin
  perform public.pos_complete_sale_with_customer(
    (select token from pos_tokens where k = 'cashier_a'),
    '[{"variant_id":"d4444444-4444-4444-4444-444444444442","qty":1,"unit_price":190}]'::jsonb,
    '[{"method":"cash","amount":190}]'::jsonb,
    null, null, null, null, null, 'pos-cashier-override'
  );
  insert into results values ('cashier cannot override price', false, 'no error raised');
exception when others then
  insert into results values ('cashier cannot override price', sqlerrm like 'FORBIDDEN%', sqlerrm);
end $$;

do $$
begin
  perform public.pos_complete_sale_with_customer(
    (select token from pos_tokens where k = 'cashier_a'),
    '[{"variant_id":"d4444444-4444-4444-4444-444444444443","qty":1}]'::jsonb,
    '[{"method":"cash","amount":100}]'::jsonb,
    null, null, null, null, null, 'pos-unpriced'
  );
  insert into results values ('product without price is refused', false, 'no error raised');
exception when others then
  insert into results values (
    'product without price is refused', sqlerrm like 'VALIDATION_FAILED%', sqlerrm
  );
end $$;

select results_check from (
  select 1 as ord, format('no partial stock from refused sales: %s', passed) as results_check
  from (select true as passed) x
) y limit 0;

do $$
begin
  insert into results values (
    'refused sales left stock untouched',
    (select on_hand_qty from public.inventory_balances
      where variant_id = 'd4444444-4444-4444-4444-444444444442' and location_id = 'b2222222-2222-2222-2222-222222222221') = 5
      and (select on_hand_qty from public.inventory_balances
      where variant_id = 'd4444444-4444-4444-4444-444444444443' and location_id = 'b2222222-2222-2222-2222-222222222221') = 1,
    'balances unchanged'
  );
end $$;

-- Overflow is refused.
do $$
begin
  perform public.pos_complete_sale_with_customer(
    (select token from pos_tokens where k = 'cashier_a'),
    '[{"variant_id":"d4444444-4444-4444-4444-444444444441","qty":6}]'::jsonb,
    '[{"method":"cash","amount":2700}]'::jsonb,
    null, null, null, null, null, 'pos-overflow'
  );
  insert into results values ('insufficient stock refused', false, 'no error raised');
exception when others then
  insert into results values ('insufficient stock refused', sqlerrm like 'INSUFFICIENT_STOCK%', sqlerrm);
end $$;

-- Sale 1: 4 batch units (FEFO across two batches) + 2 simple units, split tender.
do $$
declare
  v_sale jsonb;
  v_line_a public.sale_lines%rowtype;
  v_line_b public.sale_lines%rowtype;
  v_alloc record;
  v_sooner record;
  v_allocs integer;
  v_sale_moves integer;
  v_move_sum integer;
  v_group_count integer;
begin
  v_sale := public.pos_complete_sale_with_customer(
    (select token from pos_tokens where k = 'cashier_a'),
    '[{"variant_id":"d4444444-4444-4444-4444-444444444441","qty":4},
      {"variant_id":"d4444444-4444-4444-4444-444444444442","qty":2}]'::jsonb,
    '[{"method":"cash","amount":1200},{"method":"upi","amount":1000,"reference":"UPI-1"}]'::jsonb,
    null, 'Asha', '9876543210', null, 'counter sale', 'pos-sale-1'
  );
  insert into pos_ctx values ('sale1', v_sale);

  insert into results values (
    'sale 1 totals',
    v_sale ->> 'sale_no' like 'INV-%'
      and (v_sale ->> 'grand_total')::numeric = 2200
      and (v_sale ->> 'taxable_total')::numeric = 1925.42
      and (v_sale ->> 'gst_total')::numeric = 274.58
      and (v_sale ->> 'discount_total')::numeric = 0
      and (v_sale ->> 'station_id') = 'f6666666-6666-6666-6666-666666666661'
      and (select station_id from public.sales
           where id = (v_sale ->> 'sale_id')::uuid) = 'f6666666-6666-6666-6666-666666666661',
    v_sale::text
  );

  select * into v_line_a from public.sale_lines
  where sale_id = (v_sale ->> 'sale_id')::uuid and variant_id = 'd4444444-4444-4444-4444-444444444441';
  select * into v_line_b from public.sale_lines
  where sale_id = (v_sale ->> 'sale_id')::uuid and variant_id = 'd4444444-4444-4444-4444-444444444442';

  insert into results values (
    'GST-inclusive line maths',
    v_line_a.unit_price = 450 and v_line_a.qty = 4
      and v_line_a.taxable_value = 1525.42 and v_line_a.gst_amount = 274.58
      and v_line_a.line_total = 1800 and v_line_a.cost_amount = 1240
      and v_line_a.price_override is false
      and v_line_b.unit_price = 200 and v_line_b.qty = 2
      and v_line_b.taxable_value = 400 and v_line_b.gst_amount = 0
      and v_line_b.line_total = 400 and v_line_b.cost_amount = 200
      and v_line_b.price_override is false,
    format('a=%s/%s/%s cost=%s b=%s/%s cost=%s',
      v_line_a.taxable_value, v_line_a.gst_amount, v_line_a.line_total, v_line_a.cost_amount,
      v_line_b.taxable_value, v_line_b.gst_amount, v_line_b.cost_amount)
  );

  insert into results values (
    'sale 1 saves a new customer for CRM',
    exists (
      select 1
      from public.sales sa
      join public.customers c on c.id = sa.customer_id
      where sa.id = (v_sale ->> 'sale_id')::uuid
        and c.location_id = 'b2222222-2222-2222-2222-222222222221'
        and c.name = 'Asha'
        and c.phone = '9876543210'
        and c.created_by = 'a1111111-1111-1111-1111-111111111112'
    )
      and (select count(*) from public.customers
           where location_id = 'b2222222-2222-2222-2222-222222222221') = 1,
    'customer linked to sale'
  );

  select count(*) into v_allocs from public.sale_line_allocations
  where sale_id = (v_sale ->> 'sale_id')::uuid;

  select qty, unit_cost, batch_id into v_sooner
  from public.sale_line_allocations
  where sale_line_id = v_line_a.id and batch_id = 'e5555555-5555-5555-5555-555555555551';

  insert into results values (
    'FEFO allocations span batches',
    v_allocs = 3
      and v_sooner.qty = 2 and v_sooner.unit_cost = 320
      and (select qty from public.sale_line_allocations
           where sale_line_id = v_line_a.id and batch_id = 'e5555555-5555-5555-5555-555555555552') = 2
      and (select unit_cost from public.sale_line_allocations
           where sale_line_id = v_line_a.id and batch_id = 'e5555555-5555-5555-5555-555555555552') = 300,
    format('allocations=%s sooner_qty=%s', v_allocs, v_sooner.qty)
  );

  insert into results values (
    'sale 1 balances after FEFO',
    (select on_hand_qty from public.inventory_balances
      where variant_id = 'd4444444-4444-4444-4444-444444444441'
        and batch_id = 'e5555555-5555-5555-5555-555555555551'
        and location_id = 'b2222222-2222-2222-2222-222222222221') = 0
      and (select on_hand_qty from public.inventory_balances
      where variant_id = 'd4444444-4444-4444-4444-444444444441'
        and batch_id = 'e5555555-5555-5555-5555-555555555552'
        and location_id = 'b2222222-2222-2222-2222-222222222221') = 1
      and (select on_hand_qty from public.inventory_balances
      where variant_id = 'd4444444-4444-4444-4444-444444444442'
        and location_id = 'b2222222-2222-2222-2222-222222222221') = 3,
    'SOON 0, LATE 1, simple 3'
  );

  select count(*), coalesce(sum(signed_qty), 0), count(distinct movement_group_id)
  into v_sale_moves, v_move_sum, v_group_count
  from public.inventory_movements
  where movement_type = 'sale' and reference_id = (v_sale ->> 'sale_id')::uuid;

  insert into results values (
    'sale ledger rows written in one group',
    v_sale_moves = 3 and v_move_sum = -6 and v_group_count = 1
      and not exists (
        select 1 from public.inventory_movements
        where reference_type = 'sale' and reference_id = (v_sale ->> 'sale_id')::uuid
          and movement_type <> 'sale'
      ),
    format('moves=%s sum=%s groups=%s', v_sale_moves, v_move_sum, v_group_count)
  );
end $$;

-- Replay is identical and does not sell again; changed payload is refused.
do $$
declare
  v_first jsonb := (select v from pos_ctx where k = 'sale1');
  v_replay jsonb;
begin
  v_replay := public.pos_complete_sale_with_customer(
    (select token from pos_tokens where k = 'cashier_a'),
    '[{"variant_id":"d4444444-4444-4444-4444-444444444441","qty":4},
      {"variant_id":"d4444444-4444-4444-4444-444444444442","qty":2}]'::jsonb,
    '[{"method":"cash","amount":1200},{"method":"upi","amount":1000,"reference":"UPI-1"}]'::jsonb,
    null, 'Asha', '9876543210', null, 'counter sale', 'pos-sale-1'
  );
  insert into results values (
    'sale replay returns stored result',
    v_replay = v_first
      and (select count(*) from public.sales where location_id = 'b2222222-2222-2222-2222-222222222221') = 1
      and (select count(*) from public.customers where location_id = 'b2222222-2222-2222-2222-222222222221') = 1
      and (select count(*) from public.inventory_movements
           where reference_type = 'sale' and reference_id = (v_first ->> 'sale_id')::uuid) = 3,
    v_replay::text
  );

  begin
    perform public.pos_complete_sale_with_customer(
      (select token from pos_tokens where k = 'cashier_a'),
      '[{"variant_id":"d4444444-4444-4444-4444-444444444441","qty":3}]'::jsonb,
      '[{"method":"cash","amount":1350}]'::jsonb,
      null, 'Asha', '9876543210', null, 'counter sale', 'pos-sale-1'
    );
    insert into results values ('sale key reuse with different payload refused', false, 'no error raised');
  exception when others then
    insert into results values (
      'sale key reuse with different payload refused', sqlerrm like 'IDEMPOTENCY_MISMATCH%', sqlerrm
    );
  end;
end $$;

-- Tender total mismatch rolls the whole sale back.
do $$
begin
  perform public.pos_complete_sale_with_customer(
    (select token from pos_tokens where k = 'cashier_a'),
    '[{"variant_id":"d4444444-4444-4444-4444-444444444442","qty":1}]'::jsonb,
    '[{"method":"cash","amount":100}]'::jsonb,
    null, null, null, null, null, 'pos-sale-short-tender'
  );
  insert into results values ('tender mismatch refused', false, 'no error raised');
exception when others then
  insert into results values (
    'tender mismatch refused and rolled back',
    sqlerrm like 'VALIDATION_FAILED%'
      and (select on_hand_qty from public.inventory_balances
           where variant_id = 'd4444444-4444-4444-4444-444444444442'
             and location_id = 'b2222222-2222-2222-2222-222222222221') = 3
      and (select count(*) from public.sales where location_id = 'b2222222-2222-2222-2222-222222222221') = 1,
    sqlerrm
  );
end $$;

-- Customer validation: phone needs a name; duplicate phone rolls everything back.
do $$
declare
  v_before_sales integer;
  v_before_stock integer;
begin
  select count(*) into v_before_sales from public.sales
  where location_id = 'b2222222-2222-2222-2222-222222222221';
  select on_hand_qty into v_before_stock from public.inventory_balances
  where variant_id = 'd4444444-4444-4444-4444-444444444442'
    and location_id = 'b2222222-2222-2222-2222-222222222221';

  begin
    perform public.pos_complete_sale_with_customer(
      (select token from pos_tokens where k = 'cashier_a'),
      '[{"variant_id":"d4444444-4444-4444-4444-444444444442","qty":1}]'::jsonb,
      '[{"method":"cash","amount":200}]'::jsonb,
      null, null, '9876543210', null, null, 'pos-customer-no-name'
    );
    insert into results values ('customer phone requires a name', false, 'no error raised');
  exception when others then
    insert into results values (
      'customer phone requires a name',
      sqlerrm like 'VALIDATION_FAILED%'
        and (select count(*) from public.customers
             where location_id = 'b2222222-2222-2222-2222-222222222221') = 1,
      sqlerrm
    );
  end;

  begin
    perform public.pos_complete_sale_with_customer(
      (select token from pos_tokens where k = 'cashier_a'),
      '[{"variant_id":"d4444444-4444-4444-4444-444444444442","qty":1}]'::jsonb,
      '[{"method":"cash","amount":200}]'::jsonb,
      null, 'Asha Duplicate', '9876543210', null, null, 'pos-customer-dup-phone'
    );
    insert into results values ('duplicate customer phone refused atomically', false, 'no error raised');
  exception when others then
    insert into results values (
      'duplicate customer phone refused atomically',
      sqlerrm like 'CONFLICT%'
        and (select count(*) from public.sales
             where location_id = 'b2222222-2222-2222-2222-222222222221') = v_before_sales
        and (select on_hand_qty from public.inventory_balances
             where variant_id = 'd4444444-4444-4444-4444-444444444442'
               and location_id = 'b2222222-2222-2222-2222-222222222221') = v_before_stock
        and (select count(*) from public.customers
             where location_id = 'b2222222-2222-2222-2222-222222222221') = 1,
      sqlerrm
    );
  end;
end $$;

-- Shift summary, sales metrics and read isolation.
do $$
declare
  v_summary jsonb;
  v_metrics jsonb;
  v_dashboard jsonb;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  v_summary := public.get_pos_shift_summary(((select v from pos_ctx where k = 'shift1') ->> 'shift_id')::uuid);
  insert into results values (
    'shift summary after sale 1',
    (v_summary ->> 'sales_count')::int = 1
      and (v_summary ->> 'quantity_sold')::int = 6
      and (v_summary ->> 'sales_total')::numeric = 2200
      and (v_summary ->> 'sales_paid')::numeric = 2200
      and (v_summary ->> 'sales_due')::numeric = 0
      and (v_summary ->> 'sales_cash')::numeric = 1200
      and (v_summary ->> 'sales_upi')::numeric = 1000
      and (v_summary ->> 'sales_card')::numeric = 0
      and (v_summary ->> 'expected_cash')::numeric = 3200,
    v_summary::text
  );
  v_metrics := public.get_pos_sales_metrics('b2222222-2222-2222-2222-222222222221');
  insert into results values (
    'sales metrics after sale 1',
    (v_metrics ->> 'today_count')::int = 1
      and (v_metrics ->> 'today_total')::numeric = 2200
      and (v_metrics ->> 'today_cash')::numeric = 1200
      and (v_metrics ->> 'today_upi')::numeric = 1000
      and (v_metrics ->> 'today_card')::numeric = 0
      and (v_metrics ->> 'today_avg_bill')::numeric = 2200
      and (v_metrics ->> 'today_refund_count')::int = 0
      and (v_metrics ->> 'today_refund_total')::numeric = 0
      and (v_metrics ->> 'month_count')::int = 1
      and (v_metrics ->> 'month_total')::numeric = 2200
      and (v_metrics ->> 'month_avg_bill')::numeric = 2200,
    v_metrics::text
  );
  v_dashboard := public.get_pos_dashboard(
    'b2222222-2222-2222-2222-222222222221', v_today, v_today
  );
  insert into results values (
    'POS dashboard aggregates the day',
    (v_dashboard ->> 'sales_total')::numeric = 2200
      and (v_dashboard ->> 'bill_count')::int = 1
      and (v_dashboard ->> 'open_shift_count')::int = 1
      and jsonb_array_length(v_dashboard -> 'daily') = 1
      and jsonb_array_length(v_dashboard -> 'top_products') = 2
      and jsonb_array_length(v_dashboard -> 'by_location') = 1
      and jsonb_array_length(v_dashboard -> 'recent_sales') = 1,
    v_dashboard::text
  );
  begin
    perform set_config(
      'request.jwt.claims',
      '{"sub":"a1111111-1111-1111-1111-111111111113","role":"authenticated"}', true
    );
    insert into pos_ctx values (
      'shift_b',
      public.pos_open_shift(
        (select token from pos_tokens where k = 'other_b'), 0, 'pos-open-shift-b'
      )
    );
    perform set_config(
      'request.jwt.claims',
      '{"sub":"a1111111-1111-1111-1111-111111111112","role":"authenticated"}', true
    );
    perform public.pos_close_shift(
      (select token from pos_tokens where k = 'cashier_a'),
      ((select v from pos_ctx where k = 'shift_b') ->> 'shift_id')::uuid,
      0, 'cross-location', 'pos-close-cross-location'
    );
    insert into results values ('cashier cannot mutate another location shift', false, 'no error raised');
  exception when others then
    insert into results values (
      'cashier cannot mutate another location shift', sqlerrm like 'LOCATION_FORBIDDEN%', sqlerrm
    );
  end;
end $$;

select set_config(
  'request.jwt.claims',
  '{"sub":"a1111111-1111-1111-1111-111111111113","role":"authenticated"}', true
);
do $$
begin
  insert into results values (
    'branch B staff cannot read branch A sales',
    (select count(*) from public.sales where location_id = 'b2222222-2222-2222-2222-222222222221') = 0,
    'select count'
  );
  insert into results values (
    'branch B staff can search customers from another location',
    (select count(*) from public.customers where location_id = 'b2222222-2222-2222-2222-222222222221') > 0,
    'select count'
  );
  insert into results values (
    'branch B staff sees only its own station',
    (select count(*) from public.pos_stations) = 1
      and (select name from public.pos_stations) = 'Counter B',
    'RLS select'
  );
  begin
    perform public.unlock_pos_station('f6666666-6666-6666-6666-666666666661', '1234');
    insert into results values ('branch B staff cannot unlock branch A station', false, 'no error raised');
  exception when others then
    insert into results values (
      'branch B staff cannot unlock branch A station', sqlerrm like 'LOCATION_FORBIDDEN%', sqlerrm
    );
  end;
  begin
    perform public.get_pos_shift_summary(((select v from pos_ctx where k = 'shift1') ->> 'shift_id')::uuid);
    insert into results values ('branch B staff cannot read branch A shift', false, 'no error raised');
  exception when others then
    insert into results values (
      'branch B staff cannot read branch A shift', sqlerrm like 'LOCATION_FORBIDDEN%', sqlerrm
    );
  end;
  begin
    perform public.get_pos_sales_metrics('b2222222-2222-2222-2222-222222222221');
    insert into results values ('branch B staff cannot read branch A metrics', false, 'no error raised');
  exception when others then
    insert into results values (
      'branch B staff cannot read branch A metrics', sqlerrm like 'LOCATION_FORBIDDEN%', sqlerrm
    );
  end;
end $$;

select set_config(
  'request.jwt.claims',
  '{"sub":"a1111111-1111-1111-1111-111111111114","role":"authenticated"}', true
);
do $$
begin
  insert into results values (
    'viewer cannot read POS sales',
    (select count(*) from public.sales) = 0
      and (select count(*) from public.pos_shifts) = 0
      and (select count(*) from public.customers) = 0,
    'select count'
  );
  begin
    perform public.get_pos_shift_summary(((select v from pos_ctx where k = 'shift1') ->> 'shift_id')::uuid);
    insert into results values ('viewer cannot read POS shift summary', false, 'no error raised');
  exception when others then
    insert into results values (
      'viewer cannot read POS shift summary', sqlerrm like 'FORBIDDEN%', sqlerrm
    );
  end;
  begin
    perform public.get_pos_sales_metrics('b2222222-2222-2222-2222-222222222221');
    insert into results values ('viewer cannot read POS sales metrics', false, 'no error raised');
  exception when others then
    insert into results values (
      'viewer cannot read POS sales metrics', sqlerrm like 'FORBIDDEN%', sqlerrm
    );
  end;
end $$;

select set_config(
  'request.jwt.claims',
  '{"sub":"a1111111-1111-1111-1111-111111111115","role":"authenticated"}', true
);
do $$
begin
  insert into results values (
    'inventory manager with pos.read can read shifts but not sell',
    (select count(*) from public.sales where location_id = 'b2222222-2222-2222-2222-222222222221') = 1
      and (select count(*) from public.customers
           where location_id = 'b2222222-2222-2222-2222-222222222221') = 1,
    'select count'
  );
  begin
    perform public.pos_complete_sale_with_customer(
      (select token from pos_tokens where k = 'stocker_a'),
      '[{"variant_id":"d4444444-4444-4444-4444-444444444442","qty":1}]'::jsonb,
      '[{"method":"cash","amount":200}]'::jsonb,
      null, null, null, null, null, 'pos-stocker-sale'
    );
    insert into results values ('read-only POS role cannot sell', false, 'no error raised');
  exception when others then
    insert into results values ('read-only POS role cannot sell', sqlerrm like 'FORBIDDEN%', sqlerrm);
  end;
  begin
    perform public.pos_complete_sale_with_customer(
      (select token from pos_tokens where k = 'stocker_a'),
      '[{"variant_id":"d4444444-4444-4444-4444-444444444442","qty":1}]'::jsonb,
      '[{"method":"cash","amount":200}]'::jsonb,
      (select id from public.customers
       where location_id = 'b2222222-2222-2222-2222-222222222221'
         and phone = '9876543210'),
      null, null, null, null, 'pos-stocker-customer-sale'
    );
    insert into results values ('read-only POS role cannot sell with customer', false, 'no error raised');
  exception when others then
    insert into results values (
      'read-only POS role cannot sell with customer', sqlerrm like 'FORBIDDEN%', sqlerrm
    );
  end;
end $$;

-- Back to cashier at branch A.
select set_config(
  'request.jwt.claims',
  '{"sub":"a1111111-1111-1111-1111-111111111112","role":"authenticated"}', true
);

-- Cash in / out on the open shift.
do $$
declare
  v_first jsonb;
  v_replay jsonb;
  v_summary jsonb;
begin
  v_first := public.pos_record_cash_movement(
    (select token from pos_tokens where k = 'cashier_a'),
    ((select v from pos_ctx where k = 'shift1') ->> 'shift_id')::uuid,
    'pay_out', 100, 'Courier', 'pos-cash-out-1'
  );
  v_replay := public.pos_record_cash_movement(
    (select token from pos_tokens where k = 'cashier_a'),
    ((select v from pos_ctx where k = 'shift1') ->> 'shift_id')::uuid,
    'pay_out', 100, 'Courier', 'pos-cash-out-1'
  );
  insert into results values (
    'cash movement recorded and replayed',
    v_replay = v_first
      and (select count(*) from public.pos_cash_movements
           where shift_id = ((select v from pos_ctx where k = 'shift1') ->> 'shift_id')::uuid) = 1,
    v_first::text
  );
  perform public.pos_record_cash_movement(
    (select token from pos_tokens where k = 'cashier_a'),
    ((select v from pos_ctx where k = 'shift1') ->> 'shift_id')::uuid,
    'pay_in', 50, 'Float top-up', 'pos-cash-in-1'
  );
  v_summary := public.get_pos_shift_summary(((select v from pos_ctx where k = 'shift1') ->> 'shift_id')::uuid);
  insert into results values (
    'cash movements shift expected drawer',
    (v_summary ->> 'pay_in_total')::numeric = 50
      and (v_summary ->> 'pay_out_total')::numeric = 100
      and (v_summary ->> 'expected_cash')::numeric = 3150,
    v_summary::text
  );
end $$;

-- Sale 2 (to be voided) reuses the existing customer by id.
do $$
declare
  v_sale jsonb;
  v_customer_id uuid;
begin
  select id into v_customer_id from public.customers
  where location_id = 'b2222222-2222-2222-2222-222222222221'
    and phone = '9876543210';
  v_sale := public.pos_complete_sale_with_customer(
    (select token from pos_tokens where k = 'cashier_a'),
    '[{"variant_id":"d4444444-4444-4444-4444-444444444442","qty":1}]'::jsonb,
    '[{"method":"cash","amount":200}]'::jsonb,
    v_customer_id, null, null, null, null, 'pos-sale-2'
  );
  insert into pos_ctx values ('sale2', v_sale);
  insert into results values (
    'sale 2 completed with existing customer',
    (v_sale ->> 'grand_total')::numeric = 200
      and (select on_hand_qty from public.inventory_balances
           where variant_id = 'd4444444-4444-4444-4444-444444444442'
             and location_id = 'b2222222-2222-2222-2222-222222222221') = 2
      and (select customer_id = v_customer_id
                  and customer_name = 'Asha'
                  and customer_phone = '9876543210'
           from public.sales where id = (v_sale ->> 'sale_id')::uuid)
      and (select count(*) from public.customers
           where location_id = 'b2222222-2222-2222-2222-222222222221') = 1,
    v_sale::text
  );
end $$;

do $$
begin
  perform public.pos_void_sale(
    (select token from pos_tokens where k = 'cashier_a'),
    ((select v from pos_ctx where k = 'sale2') ->> 'sale_id')::uuid,
    'duplicate ring', 'pos-void-denied'
  );
  insert into results values ('cashier cannot void', false, 'no error raised');
exception when others then
  insert into results values ('cashier cannot void', sqlerrm like 'FORBIDDEN%', sqlerrm);
end $$;

select set_config(
  'request.jwt.claims',
  '{"sub":"a1111111-1111-1111-1111-111111111111","role":"authenticated"}', true
);
do $$
declare
  v_void jsonb;
  v_replay jsonb;
  v_summary jsonb;
begin
  v_void := public.pos_void_sale(
    (select token from pos_tokens where k = 'manager_a'),
    ((select v from pos_ctx where k = 'sale2') ->> 'sale_id')::uuid,
    'duplicate ring', 'pos-void-1'
  );
  v_replay := public.pos_void_sale(
    (select token from pos_tokens where k = 'manager_a'),
    ((select v from pos_ctx where k = 'sale2') ->> 'sale_id')::uuid,
    'duplicate ring', 'pos-void-1'
  );
  insert into results values (
    'manager voids sale 2 and stock returns',
    v_void ->> 'status' = 'voided'
      and v_replay = v_void
      and (select status from public.sales
           where id = ((select v from pos_ctx where k = 'sale2') ->> 'sale_id')::uuid) = 'voided'
      and (select on_hand_qty from public.inventory_balances
           where variant_id = 'd4444444-4444-4444-4444-444444444442'
             and location_id = 'b2222222-2222-2222-2222-222222222221') = 3
      and (select count(*) from public.inventory_movements
           where movement_type = 'reversal'
             and reference_type = 'sale_void'
             and reference_id = ((select v from pos_ctx where k = 'sale2') ->> 'sale_id')::uuid) = 1,
    v_void::text
  );
  v_summary := public.get_pos_shift_summary(((select v from pos_ctx where k = 'shift1') ->> 'shift_id')::uuid);
  insert into results values (
    'voided sale excluded from shift cash',
    (v_summary ->> 'sales_count')::int = 1
      and (v_summary ->> 'sales_cash')::numeric = 1200
      and (v_summary ->> 'expected_cash')::numeric = 3150,
    v_summary::text
  );
  begin
    perform public.pos_void_sale(
      (select token from pos_tokens where k = 'manager_a'),
      ((select v from pos_ctx where k = 'sale2') ->> 'sale_id')::uuid,
      'duplicate ring', 'pos-void-2'
    );
    insert into results values ('already voided sale refused', false, 'no error raised');
  exception when others then
    insert into results values (
      'already voided sale refused', sqlerrm like 'INVALID_STATE%', sqlerrm
    );
  end;
end $$;

-- Returns: permission, partial + remaining refunds, restock, expiry handling.
select set_config(
  'request.jwt.claims',
  '{"sub":"a1111111-1111-1111-1111-111111111112","role":"authenticated"}', true
);
do $$
begin
  perform public.pos_create_sale_return(
    (select token from pos_tokens where k = 'cashier_a'),
    ((select v from pos_ctx where k = 'sale1') ->> 'sale_id')::uuid,
    jsonb_build_array(jsonb_build_object(
      'sale_line_id',
      (select id from public.sale_lines
       where sale_id = ((select v from pos_ctx where k = 'sale1') ->> 'sale_id')::uuid
         and variant_id = 'd4444444-4444-4444-4444-444444444441'),
      'qty', 1
    )),
    '[{"method":"cash","amount":450}]'::jsonb,
    'customer changed mind', 'pos-return-1'
  );
  insert into results values ('cashier cannot refund', false, 'no error raised');
exception when others then
  insert into results values ('cashier cannot refund', sqlerrm like 'FORBIDDEN%', sqlerrm);
end $$;

select set_config(
  'request.jwt.claims',
  '{"sub":"a1111111-1111-1111-1111-111111111111","role":"authenticated"}', true
);
do $$
declare
  v_sale1 uuid := ((select v from pos_ctx where k = 'sale1') ->> 'sale_id')::uuid;
  v_line1 uuid;
  v_ret jsonb;
  v_replay jsonb;
  v_summary jsonb;
begin
  select id into v_line1 from public.sale_lines
  where sale_id = v_sale1 and variant_id = 'd4444444-4444-4444-4444-444444444441';

  v_ret := public.pos_create_sale_return(
    (select token from pos_tokens where k = 'manager_a'),
    v_sale1,
    jsonb_build_array(jsonb_build_object('sale_line_id', v_line1, 'qty', 1)),
    '[{"method":"cash","amount":450}]'::jsonb,
    'customer changed mind', 'pos-return-1'
  );
  v_replay := public.pos_create_sale_return(
    (select token from pos_tokens where k = 'manager_a'),
    v_sale1,
    jsonb_build_array(jsonb_build_object('sale_line_id', v_line1, 'qty', 1)),
    '[{"method":"cash","amount":450}]'::jsonb,
    'customer changed mind', 'pos-return-1'
  );
  insert into pos_ctx values ('return1', v_ret);
  insert into results values (
    'partial return refunds and restocks',
    (v_ret ->> 'refund_total')::numeric = 450
      and v_replay = v_ret
      and (select refund_amount from public.sale_return_lines
           where return_id = (v_ret ->> 'return_id')::uuid) = 450
      and (select returned_qty from public.sale_line_allocations
           where sale_line_id = v_line1 and batch_id = 'e5555555-5555-5555-5555-555555555551') = 1
      and (select on_hand_qty from public.inventory_balances
           where variant_id = 'd4444444-4444-4444-4444-444444444441'
             and batch_id = 'e5555555-5555-5555-5555-555555555551'
             and location_id = 'b2222222-2222-2222-2222-222222222221'
             and classification = 'sellable') = 1
      and (select count(*) from public.inventory_movements
           where movement_type = 'sales_return'
             and reference_id = (v_ret ->> 'return_id')::uuid) = 1,
    v_ret::text
  );
  v_summary := public.get_pos_shift_summary(((select v from pos_ctx where k = 'shift1') ->> 'shift_id')::uuid);
  insert into results values (
    'return cash reduces expected drawer',
    (v_summary ->> 'returns_count')::int = 1
      and (v_summary ->> 'refunds_total')::numeric = 450
      and (v_summary ->> 'refunds_cash')::numeric = 450
      and (v_summary ->> 'expected_cash')::numeric = 2700,
    v_summary::text
  );

  -- Return the remaining 3 units (13.50? no: 1350) with a split refund.
  v_ret := public.pos_create_sale_return(
    (select token from pos_tokens where k = 'manager_a'),
    v_sale1,
    jsonb_build_array(jsonb_build_object('sale_line_id', v_line1, 'qty', 3)),
    '[{"method":"card","amount":1000,"reference":"CARD-9"},{"method":"upi","amount":350,"reference":"UPI-2"}]'::jsonb,
    'full return', 'pos-return-2'
  );
  insert into results values (
    'remaining return refunds exact remainder and restores batches',
    (v_ret ->> 'refund_total')::numeric = 1350
      and (select on_hand_qty from public.inventory_balances
           where variant_id = 'd4444444-4444-4444-4444-444444444441'
             and batch_id = 'e5555555-5555-5555-5555-555555555551'
             and location_id = 'b2222222-2222-2222-2222-222222222221'
             and classification = 'sellable') = 2
      and (select on_hand_qty from public.inventory_balances
           where variant_id = 'd4444444-4444-4444-4444-444444444441'
             and batch_id = 'e5555555-5555-5555-5555-555555555552'
             and location_id = 'b2222222-2222-2222-2222-222222222221'
             and classification = 'sellable') = 3
      and (select count(*) from public.sale_line_allocations
           where sale_line_id = v_line1 and returned_qty = qty) = 2,
    v_ret::text
  );
  v_summary := public.get_pos_shift_summary(((select v from pos_ctx where k = 'shift1') ->> 'shift_id')::uuid);
  insert into results values (
    'non-cash refunds leave expected cash unchanged',
    (v_summary ->> 'refunds_total')::numeric = 1800
      and (v_summary ->> 'refunds_cash')::numeric = 450
      and (v_summary ->> 'refunds_upi')::numeric = 350
      and (v_summary ->> 'refunds_card')::numeric = 1000
      and (v_summary ->> 'expected_cash')::numeric = 2700,
    v_summary::text
  );

  begin
    perform public.pos_create_sale_return(
      (select token from pos_tokens where k = 'manager_a'),
      v_sale1,
      jsonb_build_array(jsonb_build_object('sale_line_id', v_line1, 'qty', 1)),
      '[{"method":"cash","amount":450}]'::jsonb,
      'too many', 'pos-return-over'
    );
    insert into results values ('over-return refused', false, 'no error raised');
  exception when others then
    insert into results values ('over-return refused', sqlerrm like 'VALIDATION_FAILED%', sqlerrm);
  end;

  begin
    perform public.pos_void_sale(
      (select token from pos_tokens where k = 'manager_a'),
      v_sale1, 'try void after return', 'pos-void-after-return'
    );
    insert into results values ('sale with returns cannot be voided', false, 'no error raised');
  exception when others then
    insert into results values (
      'sale with returns cannot be voided', sqlerrm like 'CONFLICT%', sqlerrm
    );
  end;
end $$;

-- Sale 3 (cash, later sold batch expires) and its return into 'expired'.
select set_config(
  'request.jwt.claims',
  '{"sub":"a1111111-1111-1111-1111-111111111112","role":"authenticated"}', true
);
do $$
declare
  v_sale jsonb;
begin
  v_sale := public.pos_complete_sale_with_customer(
    (select token from pos_tokens where k = 'cashier_a'),
    '[{"variant_id":"d4444444-4444-4444-4444-444444444441","qty":1}]'::jsonb,
    '[{"method":"cash","amount":450}]'::jsonb,
    null, null, null, null, null, 'pos-sale-3'
  );
  insert into pos_ctx values ('sale3', v_sale);
  insert into results values (
    'sale 3 completed and took the sooner batch',
    (v_sale ->> 'grand_total')::numeric = 450
      and (select batch_id from public.sale_line_allocations
           where sale_id = (v_sale ->> 'sale_id')::uuid) = 'e5555555-5555-5555-5555-555555555551'
      and (select on_hand_qty from public.inventory_balances
           where variant_id = 'd4444444-4444-4444-4444-444444444441'
             and batch_id = 'e5555555-5555-5555-5555-555555555551'
             and location_id = 'b2222222-2222-2222-2222-222222222221'
             and classification = 'sellable') = 1,
    v_sale::text
  );
end $$;

-- Simulate the batch expiring before the customer returns the unit.
reset role;
update public.product_batches
set expiry_date = current_date - 1
where id = 'e5555555-5555-5555-5555-555555555551';
set local role authenticated;

select set_config(
  'request.jwt.claims',
  '{"sub":"a1111111-1111-1111-1111-111111111111","role":"authenticated"}', true
);
do $$
declare
  v_sale3 uuid := ((select v from pos_ctx where k = 'sale3') ->> 'sale_id')::uuid;
  v_line uuid;
  v_ret jsonb;
  v_summary jsonb;
begin
  select id into v_line from public.sale_lines
  where sale_id = v_sale3 and variant_id = 'd4444444-4444-4444-4444-444444444441';

  v_ret := public.pos_create_sale_return(
    (select token from pos_tokens where k = 'manager_a'),
    v_sale3,
    jsonb_build_array(jsonb_build_object('sale_line_id', v_line, 'qty', 1)),
    '[{"method":"cash","amount":450}]'::jsonb,
    'expired return', 'pos-return-3'
  );
  insert into pos_ctx values ('return3', v_ret);
  insert into results values (
    'expired batch return lands in expired classification',
    (v_ret ->> 'refund_total')::numeric = 450
      and (select on_hand_qty from public.inventory_balances
           where variant_id = 'd4444444-4444-4444-4444-444444444441'
             and batch_id = 'e5555555-5555-5555-5555-555555555551'
             and location_id = 'b2222222-2222-2222-2222-222222222221'
             and classification = 'sellable') = 1
      and (select on_hand_qty from public.inventory_balances
           where variant_id = 'd4444444-4444-4444-4444-444444444441'
             and batch_id = 'e5555555-5555-5555-5555-555555555551'
             and location_id = 'b2222222-2222-2222-2222-222222222221'
             and classification = 'expired') = 1
      and exists (
        select 1 from public.inventory_movements
        where movement_type = 'sales_return'
          and classification = 'expired'
          and signed_qty = 1
          and reference_id = (v_ret ->> 'return_id')::uuid
      ),
    v_ret::text
  );
  v_summary := public.get_pos_shift_summary(((select v from pos_ctx where k = 'shift1') ->> 'shift_id')::uuid);
  insert into results values (
    'expired return cash cancels sale 3 cash',
    (v_summary ->> 'refunds_cash')::numeric = 900
      and (v_summary ->> 'refunds_total')::numeric = 2250
      and (v_summary ->> 'expected_cash')::numeric = 2700,
    v_summary::text
  );
end $$;

-- Manager override + discount on a batch product; FEFO skips the expired batch.
do $$
declare
  v_sale jsonb;
  v_line public.sale_lines%rowtype;
begin
  v_sale := public.pos_complete_sale_with_customer(
    (select token from pos_tokens where k = 'manager_a'),
    '[{"variant_id":"d4444444-4444-4444-4444-444444444441","qty":1,"unit_price":400,"discount":20}]'::jsonb,
    '[{"method":"cash","amount":380}]'::jsonb,
    null, null, null, null, null, 'pos-sale-4'
  );
  insert into pos_ctx values ('sale4', v_sale);
  select * into v_line from public.sale_lines
  where sale_id = (v_sale ->> 'sale_id')::uuid;
  insert into results values (
    'manager override and discount applied with GST',
    (v_sale ->> 'grand_total')::numeric = 380
      and (v_sale ->> 'taxable_total')::numeric = 322.03
      and (v_sale ->> 'gst_total')::numeric = 57.97
      and (v_sale ->> 'discount_total')::numeric = 20
      and v_line.unit_price = 400
      and v_line.discount_amount = 20
      and v_line.price_override is true,
    format('sale=%s line=%s/%s/%s', v_sale::text, v_line.unit_price, v_line.discount_amount, v_line.price_override)
  );
  insert into results values (
    'FEFO skips expired batch',
    (select batch_id from public.sale_line_allocations
     where sale_line_id = v_line.id) = 'e5555555-5555-5555-5555-555555555552'
      and (select on_hand_qty from public.inventory_balances
           where variant_id = 'd4444444-4444-4444-4444-444444444441'
             and batch_id = 'e5555555-5555-5555-5555-555555555551'
             and location_id = 'b2222222-2222-2222-2222-222222222221'
             and classification = 'sellable') = 1
      and (select on_hand_qty from public.inventory_balances
           where variant_id = 'd4444444-4444-4444-4444-444444444441'
             and batch_id = 'e5555555-5555-5555-5555-555555555552'
             and location_id = 'b2222222-2222-2222-2222-222222222221'
             and classification = 'sellable') = 2,
    'LATE sold, expired SOON skipped'
  );
end $$;

-- Final summary, close shift and idempotency of close.
do $$
declare
  v_shift uuid := ((select v from pos_ctx where k = 'shift1') ->> 'shift_id')::uuid;
  v_summary jsonb;
  v_closed jsonb;
  v_replay jsonb;
begin
  v_summary := public.get_pos_shift_summary(v_shift);
  insert into results values (
    'final shift totals before close',
    (v_summary ->> 'sales_count')::int = 3
      and (v_summary ->> 'sales_total')::numeric = 3030
      and (v_summary ->> 'sales_cash')::numeric = 2030
      and (v_summary ->> 'sales_upi')::numeric = 1000
      and (v_summary ->> 'sales_card')::numeric = 0
      and (v_summary ->> 'returns_count')::int = 3
      and (v_summary ->> 'refunds_total')::numeric = 2250
      and (v_summary ->> 'refunds_cash')::numeric = 900
      and (v_summary ->> 'refunds_upi')::numeric = 350
      and (v_summary ->> 'refunds_card')::numeric = 1000
      and (v_summary ->> 'pay_in_total')::numeric = 50
      and (v_summary ->> 'pay_out_total')::numeric = 100
      and (v_summary ->> 'expected_cash')::numeric = 3080,
    v_summary::text
  );

  v_closed := public.pos_close_shift(
    (select token from pos_tokens where k = 'manager_a'),
    v_shift, 3030, 'short by 50', 'pos-close-1'
  );
  v_replay := public.pos_close_shift(
    (select token from pos_tokens where k = 'manager_a'),
    v_shift, 3030, 'short by 50', 'pos-close-1'
  );
  insert into results values (
    'close shift records variance',
    v_replay = v_closed
      and v_closed ->> 'status' = 'closed'
      and (v_closed ->> 'expected_cash')::numeric = 3080
      and (v_closed ->> 'counted_cash')::numeric = 3030
      and (v_closed ->> 'cash_difference')::numeric = -50
      and (select status from public.pos_shifts where id = v_shift) = 'closed'
      and (select notes from public.pos_shifts where id = v_shift) = 'short by 50',
    v_closed::text
  );

  begin
    perform public.pos_close_shift(
      (select token from pos_tokens where k = 'manager_a'),
      v_shift, 3030, 'again', 'pos-close-2'
    );
    insert into results values ('second close refused', false, 'no error raised');
  exception when others then
    insert into results values ('second close refused', sqlerrm like 'INVALID_STATE%', sqlerrm);
  end;

  begin
    perform public.pos_record_cash_movement(
      (select token from pos_tokens where k = 'manager_a'),
      v_shift, 'pay_in', 10, 'late float', 'pos-cash-closed'
    );
    insert into results values ('closed shift refuses cash movement', false, 'no error raised');
  exception when others then
    insert into results values (
      'closed shift refuses cash movement', sqlerrm like 'INVALID_STATE%', sqlerrm
    );
  end;
end $$;

-- After close: sales/returns need an open shift; browser cannot insert sales.
do $$
declare
  v_line uuid;
begin
  perform public.pos_complete_sale_with_customer(
    (select token from pos_tokens where k = 'manager_a'),
    '[{"variant_id":"d4444444-4444-4444-4444-444444444442","qty":1}]'::jsonb,
    '[{"method":"cash","amount":200}]'::jsonb,
    null, null, null, null, null, 'pos-sale-after-close'
  );
  insert into results values ('sale after close refused', false, 'no error raised');
exception when others then
  insert into results values ('sale after close refused', sqlerrm like 'NO_OPEN_SHIFT%', sqlerrm);
end $$;

select set_config(
  'request.jwt.claims',
  '{"sub":"a1111111-1111-1111-1111-111111111111","role":"authenticated"}', true
);
do $$
declare
  v_sale4 uuid := ((select v from pos_ctx where k = 'sale4') ->> 'sale_id')::uuid;
  v_line uuid;
begin
  select id into v_line from public.sale_lines
  where sale_id = v_sale4 and variant_id = 'd4444444-4444-4444-4444-444444444441';

  perform public.pos_create_sale_return(
    (select token from pos_tokens where k = 'manager_a'),
    v_sale4,
    jsonb_build_array(jsonb_build_object('sale_line_id', v_line, 'qty', 1)),
    '[{"method":"cash","amount":380}]'::jsonb,
    'after close', 'pos-return-after-close'
  );
  insert into results values ('return after close refused', false, 'no error raised');
exception when others then
  insert into results values (
    'return after close refused and stock untouched',
    sqlerrm like 'NO_OPEN_SHIFT%'
      and (select on_hand_qty from public.inventory_balances
           where variant_id = 'd4444444-4444-4444-4444-444444444441'
             and batch_id = 'e5555555-5555-5555-5555-555555555552'
             and location_id = 'b2222222-2222-2222-2222-222222222221'
             and classification = 'sellable') = 2,
    sqlerrm
  );
end $$;

-- Partial and unpaid sales, and the return guard while a balance is due.
do $$
declare
  v_shift2 uuid;
  v_sale jsonb;
  v_unpaid jsonb;
  v_customer uuid;
  v_sales_before integer;
  v_stock_before integer;
  v_summary jsonb;
  v_history jsonb;
  v_closed jsonb;
begin
  select id into v_customer from public.customers
  where location_id = 'b2222222-2222-2222-2222-222222222221'
    and phone = '9876543210';
  v_shift2 := (
    public.pos_open_shift(
      (select token from pos_tokens where k = 'manager_a'), 0, 'pos-open-shift-due'
    ) ->> 'shift_id'
  )::uuid;

  v_sale := public.pos_complete_sale_with_customer(
    (select token from pos_tokens where k = 'manager_a'),
    '[{"variant_id":"d4444444-4444-4444-4444-444444444442","qty":1}]'::jsonb,
    '[{"method":"cash","amount":50}]'::jsonb,
    v_customer, null, null, null, null, 'pos-sale-due-1'
  );
  insert into pos_ctx values ('sale_due', v_sale);
  insert into results values (
    'part payment keeps a due balance',
    (v_sale ->> 'grand_total')::numeric = 200
      and (v_sale ->> 'paid_total')::numeric = 50
      and (v_sale ->> 'due_total')::numeric = 150
      and (select paid_total = 50 and due_total = 150
           from public.sales where id = (v_sale ->> 'sale_id')::uuid),
    v_sale::text
  );

  begin
    perform public.pos_create_sale_return(
      (select token from pos_tokens where k = 'manager_a'),
      (v_sale ->> 'sale_id')::uuid,
      jsonb_build_array(jsonb_build_object(
        'sale_line_id',
        (select id from public.sale_lines
         where sale_id = (v_sale ->> 'sale_id')::uuid),
        'qty', 1
      )),
      '[{"method":"cash","amount":200}]'::jsonb,
      'return while due', 'pos-return-due'
    );
    insert into results values ('sale with due cannot be returned', false, 'no error raised');
  exception when others then
    insert into results values (
      'sale with due cannot be returned and stock is untouched',
      sqlerrm like 'CONFLICT%'
        and not exists (
          select 1 from public.sales_returns
          where sale_id = (v_sale ->> 'sale_id')::uuid
        )
        and (select on_hand_qty from public.inventory_balances
             where variant_id = 'd4444444-4444-4444-4444-444444444442'
               and location_id = 'b2222222-2222-2222-2222-222222222221') = 2,
      sqlerrm
    );
  end;

  v_unpaid := public.pos_complete_sale_with_customer(
    (select token from pos_tokens where k = 'manager_a'),
    '[{"variant_id":"d4444444-4444-4444-4444-444444444442","qty":1}]'::jsonb,
    '[]'::jsonb,
    v_customer, null, null, null, null, 'pos-sale-unpaid'
  );
  insert into results values (
    'fully unpaid sale records zero paid',
    (v_unpaid ->> 'paid_total')::numeric = 0
      and (v_unpaid ->> 'due_total')::numeric = 200
      and not exists (
        select 1 from public.sale_tenders
        where sale_id = (v_unpaid ->> 'sale_id')::uuid
      ),
    v_unpaid::text
  );

  select count(*) into v_sales_before from public.sales;
  select on_hand_qty into v_stock_before from public.inventory_balances
  where variant_id = 'd4444444-4444-4444-4444-444444444442'
    and location_id = 'b2222222-2222-2222-2222-222222222221';
  begin
    perform public.pos_complete_sale_with_customer(
      (select token from pos_tokens where k = 'manager_a'),
      '[{"variant_id":"d4444444-4444-4444-4444-444444444442","qty":1}]'::jsonb,
      '[]'::jsonb,
      null, null, null, null, null, 'pos-sale-unpaid-no-customer'
    );
    insert into results values ('unpaid sale requires a customer', false, 'no error raised');
  exception when others then
    insert into results values (
      'unpaid sale requires a customer and rolls back',
      sqlerrm like 'VALIDATION_FAILED%'
        and (select count(*) from public.sales) = v_sales_before
        and (select on_hand_qty from public.inventory_balances
             where variant_id = 'd4444444-4444-4444-4444-444444444442'
               and location_id = 'b2222222-2222-2222-2222-222222222221') = v_stock_before,
      sqlerrm
    );
  end;

  begin
    perform public.pos_complete_sale_with_customer(
      (select token from pos_tokens where k = 'manager_a'),
      '[{"variant_id":"d4444444-4444-4444-4444-444444444442","qty":1}]'::jsonb,
      '[{"method":"cash","amount":300}]'::jsonb,
      v_customer, null, null, null, null, 'pos-sale-overpaid'
    );
    insert into results values ('overpaid sale refused', false, 'no error raised');
  exception when others then
    insert into results values (
      'overpaid sale refused and rolls back',
      sqlerrm like 'VALIDATION_FAILED%'
        and (select on_hand_qty from public.inventory_balances
             where variant_id = 'd4444444-4444-4444-4444-444444444442'
               and location_id = 'b2222222-2222-2222-2222-222222222221') = v_stock_before,
      sqlerrm
    );
  end;

  v_summary := public.get_pos_shift_summary(v_shift2);
  insert into results values (
    'shift summary splits collected and unpaid sales',
    (v_summary ->> 'sales_count')::int = 2
      and (v_summary ->> 'quantity_sold')::int = 2
      and (v_summary ->> 'sales_total')::numeric = 400
      and (v_summary ->> 'sales_paid')::numeric = 50
      and (v_summary ->> 'sales_due')::numeric = 350
      and (v_summary ->> 'sales_cash')::numeric = 50
      and (v_summary ->> 'sales_upi')::numeric = 0
      and (v_summary ->> 'sales_card')::numeric = 0
      and (v_summary ->> 'expected_cash')::numeric = 50,
    v_summary::text
  );

  v_history := public.get_pos_shift_history(
    'b2222222-2222-2222-2222-222222222221', 50
  );
  insert into results values (
    'shift history reports transactions and quantity sold',
    exists (
      select 1 from jsonb_array_elements(v_history) h
      where (h ->> 'id')::uuid = v_shift2
        and (h ->> 'sales_count')::int = 2
        and (h ->> 'quantity_sold')::int = 2
        and (h ->> 'expected_cash')::numeric = 50
    ),
    v_history::text
  );

  v_closed := public.pos_close_shift(
    (select token from pos_tokens where k = 'manager_a'),
    v_shift2, 50, 'due shift close', 'pos-close-due'
  );
  insert into results values (
    'shift closes with cash actually collected',
    (v_closed ->> 'expected_cash')::numeric = 50
      and (v_closed ->> 'cash_difference')::numeric = 0,
    v_closed::text
  );
end $$;

do $$
begin
  insert into public.sales (
    sale_no, location_id, shift_id, sold_by
  )
  values (
    'HACK-1',
    'b2222222-2222-2222-2222-222222222221',
    ((select v from pos_ctx where k = 'shift1') ->> 'shift_id')::uuid,
    auth.uid()
  );
  insert into results values ('browser cannot insert sales directly', false, 'insert succeeded');
exception when insufficient_privilege then
  insert into results values ('browser cannot insert sales directly', true, SQLSTATE);
end $$;

do $$
begin
  insert into public.customers (location_id, name, phone, created_by)
  values (
    'b2222222-2222-2222-2222-222222222221', 'HACK', '0000000000', auth.uid()
  );
  insert into results values ('browser cannot insert customers directly', false, 'insert succeeded');
exception when insufficient_privilege then
  insert into results values ('browser cannot insert customers directly', true, SQLSTATE);
end $$;

do $$
begin
  update public.customers set name = 'Hacked'
  where location_id = 'b2222222-2222-2222-2222-222222222221'
    and phone = '9876543210';
  insert into results values ('browser cannot update customers directly', false, 'update succeeded');
exception when insufficient_privilege then
  insert into results values ('browser cannot update customers directly', true, SQLSTATE);
end $$;

-- Station administration, passcode reset/lockout and moving a station.
do $$
declare
  v_station jsonb;
  v_station_id uuid;
  v_unlock jsonb;
  v_token text;
  v_session jsonb;
  v_attempts integer := 0;
begin
  v_station := public.admin_create_pos_station(
    'b2222222-2222-2222-2222-222222222221', 'Counter C', '2468'
  );
  v_station_id := (v_station ->> 'station_id')::uuid;
  insert into pos_ctx values ('station_c', v_station);
  insert into results values (
    'admin creates a station with a passcode',
    v_station ->> 'is_active' = 'true'
      and (select count(*) from public.pos_stations where id = v_station_id) = 1,
    v_station::text
  );

  begin
    perform public.admin_create_pos_station(
      'b2222222-2222-2222-2222-222222222221', 'counter c', '1111'
    );
    insert into results values ('duplicate station name refused', false, 'no error raised');
  exception when others then
    insert into results values ('duplicate station name refused', sqlerrm like 'CONFLICT%', sqlerrm);
  end;

  begin
    perform public.admin_create_pos_station(
      'b2222222-2222-2222-2222-222222222221', 'Counter D', '123'
    );
    insert into results values ('short station passcode refused', false, 'no error raised');
  exception when others then
    insert into results values ('short station passcode refused', sqlerrm like 'VALIDATION_FAILED%', sqlerrm);
  end;

  begin
    perform public.admin_create_pos_station(
      'b2222222-2222-2222-2222-222222222222', 'Counter D', '1234'
    );
    insert into results values ('admin cannot create station at inaccessible location', false, 'no error raised');
  exception when others then
    insert into results values (
      'admin cannot create station at inaccessible location', sqlerrm like 'LOCATION_FORBIDDEN%', sqlerrm
    );
  end;

  begin
    perform public.admin_update_pos_station(
      v_station_id, 'b2222222-2222-2222-2222-222222222222', 'Counter C', true, null
    );
    insert into results values ('admin cannot move station to inaccessible location', false, 'no error raised');
  exception when others then
    insert into results values (
      'admin cannot move station to inaccessible location', sqlerrm like 'LOCATION_FORBIDDEN%', sqlerrm
    );
  end;

  perform public.admin_update_pos_station(
    v_station_id, 'b2222222-2222-2222-2222-222222222221', 'Counter C', false, null
  );
  begin
    perform public.unlock_pos_station(v_station_id, '2468');
    insert into results values ('inactive station cannot unlock', false, 'no error raised');
  exception when others then
    insert into results values ('inactive station cannot unlock', sqlerrm like 'STATION_LOCKED%', sqlerrm);
  end;

  perform public.admin_update_pos_station(
    v_station_id, 'b2222222-2222-2222-2222-222222222221', 'Counter C', true, '9753'
  );
  insert into results values (
    'old passcode refused after reset',
    (public.unlock_pos_station(v_station_id, '2468') ->> 'error') = 'INVALID_PASSCODE',
    'INVALID_PASSCODE'
  );
  v_unlock := public.unlock_pos_station(v_station_id, '9753');
  v_token := v_unlock ->> 'token';
  v_session := public.get_pos_station_session(v_token);
  insert into results values (
    'unlocked station session resolves',
    v_session ->> 'station_id' = v_station_id::text
      and v_session ->> 'location_id' = 'b2222222-2222-2222-2222-222222222221',
    v_session::text
  );

  perform public.admin_update_pos_station(
    v_station_id, 'b2222222-2222-2222-2222-222222222221', 'Counter C', true, '8642'
  );
  insert into results values (
    'passcode reset signs out existing sessions',
    public.get_pos_station_session(v_token) is null,
    'session cleared'
  );
  begin
    perform public.pos_open_shift(v_token, 0, 'pos-station-c-old-token');
    insert into results values ('reset session cannot be used', false, 'no error raised');
  exception when others then
    insert into results values ('reset session cannot be used', sqlerrm like 'STATION_LOCKED%', sqlerrm);
  end;

  for i in 1..5 loop
    if (public.unlock_pos_station(v_station_id, '0000') ->> 'error') = 'INVALID_PASSCODE' then
      v_attempts := v_attempts + 1;
    end if;
  end loop;
  insert into results values (
    'five wrong passcodes are counted', v_attempts = 5, format('attempts=%s', v_attempts)
  );
  begin
    perform public.unlock_pos_station(v_station_id, '8642');
    insert into results values ('station locks after five wrong passcodes', false, 'no error raised');
  exception when others then
    insert into results values (
      'station locks after five wrong passcodes', sqlerrm like 'STATION_LOCKED%', sqlerrm
    );
  end;

  perform public.admin_update_pos_station(
    v_station_id, 'b2222222-2222-2222-2222-222222222221', 'Counter C', true, '8642'
  );
  v_unlock := public.unlock_pos_station(v_station_id, '8642');
  v_token := v_unlock ->> 'token';
  perform public.lock_pos_station(v_token);
  insert into results values (
    'locking a station clears its session',
    public.get_pos_station_session(v_token) is null,
    'session cleared'
  );
  begin
    perform public.pos_open_shift(v_token, 0, 'pos-station-c-locked-token');
    insert into results values ('locked session cannot be used', false, 'no error raised');
  exception when others then
    insert into results values ('locked session cannot be used', sqlerrm like 'STATION_LOCKED%', sqlerrm);
  end;

  v_unlock := public.unlock_pos_station(v_station_id, '8642');
  insert into pos_tokens values ('station_c', v_unlock ->> 'token');
end $$;

reset role;
set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"a1111111-1111-1111-1111-111111111116","role":"authenticated"}', true
);

do $$
declare
  v_station_id uuid := ((select v from pos_ctx where k = 'station_c') ->> 'station_id')::uuid;
  v_token text := (select token from pos_tokens where k = 'station_c');
  v_moved jsonb;
begin
  v_moved := public.admin_update_pos_station(
    v_station_id, 'b2222222-2222-2222-2222-222222222222', 'Counter C', true, null
  );
  insert into results values (
    'admin moves a station to another location',
    v_moved ->> 'location_id' = 'b2222222-2222-2222-2222-222222222222'
      and (select location_id from public.pos_stations where id = v_station_id)
        = 'b2222222-2222-2222-2222-222222222222',
    v_moved::text
  );
  insert into results values (
    'moving a station signs out its sessions',
    public.get_pos_station_session(v_token) is null,
    'session cleared'
  );
end $$;

do $$
begin
  perform public.open_pos_shift(
    'b2222222-2222-2222-2222-222222222221', 100, 'pos-direct-old-rpc'
  );
  insert into results values ('old POS RPCs are not callable directly', false, 'no error raised');
exception when insufficient_privilege then
  insert into results values ('old POS RPCs are not callable directly', true, SQLSTATE);
end $$;

-- Ledger and document consistency (as owner, after resetting role).
reset role;

-- Explicit POS batch choice uses the batch selling price and restricts stock.
insert into public.product_batches (
  id, variant_id, batch_no, expiry_date, received_at, selling_price
) values (
  'e5555555-5555-5555-5555-555555555553',
  'd4444444-4444-4444-4444-444444444441',
  'CHOICE', current_date + 400, now(), 425
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"a1111111-1111-1111-1111-111111111115","role":"authenticated"}', true
);
select public.post_opening_balance(
  'b2222222-2222-2222-2222-222222222221',
  'd4444444-4444-4444-4444-444444444441',
  'e5555555-5555-5555-5555-555555555553',
  null, 'sellable', 2, 300, 'POS-OPEN-CHOICE', 'pos-open-choice'
);
select set_config(
  'request.jwt.claims',
  '{"sub":"a1111111-1111-1111-1111-111111111111","role":"authenticated"}', true
);
do $$
begin
  perform public.pos_open_shift(
    (select token from pos_tokens where k = 'manager_a'), 0, 'pos-open-shift-choice'
  );
end $$;
select set_config(
  'request.jwt.claims',
  '{"sub":"a1111111-1111-1111-1111-111111111112","role":"authenticated"}', true
);
do $$
declare
  v_sale jsonb;
  v_line public.sale_lines%rowtype;
begin
  v_sale := public.pos_complete_sale_with_customer(
    (select token from pos_tokens where k = 'cashier_a'),
    '[{"variant_id":"d4444444-4444-4444-4444-444444444441","batch_id":"e5555555-5555-5555-5555-555555555553","qty":1}]'::jsonb,
    '[{"method":"cash","amount":425}]'::jsonb,
    null, null, null, null, null, 'pos-sale-batch-choice'
  );
  select * into v_line from public.sale_lines
  where sale_id = (v_sale ->> 'sale_id')::uuid;
  insert into results values (
    'explicit batch choice uses batch price without override',
    (v_sale ->> 'grand_total')::numeric = 425
      and v_line.unit_price = 425
      and v_line.price_override is false
      and (select batch_id from public.sale_line_allocations
           where sale_line_id = v_line.id) = 'e5555555-5555-5555-5555-555555555553'
      and (select on_hand_qty from public.inventory_balances
           where variant_id = 'd4444444-4444-4444-4444-444444444441'
             and batch_id = 'e5555555-5555-5555-5555-555555555553'
             and location_id = 'b2222222-2222-2222-2222-222222222221'
             and classification = 'sellable') = 1,
    format('sale=%s price=%s override=%s', v_sale::text, v_line.unit_price, v_line.price_override)
  );

  begin
    perform public.pos_complete_sale_with_customer(
      (select token from pos_tokens where k = 'cashier_a'),
      '[{"variant_id":"d4444444-4444-4444-4444-444444444441","batch_id":"e5555555-5555-5555-5555-555555555553","qty":2}]'::jsonb,
      '[{"method":"cash","amount":850}]'::jsonb,
      null, null, null, null, null, 'pos-sale-batch-short'
    );
    insert into results values ('explicit batch cannot spill into another batch', false, 'no error raised');
  exception when others then
    insert into results values (
      'explicit batch cannot spill into another batch',
      sqlerrm like 'INSUFFICIENT_STOCK%'
        and (select on_hand_qty from public.inventory_balances
             where variant_id = 'd4444444-4444-4444-4444-444444444441'
               and batch_id = 'e5555555-5555-5555-5555-555555555553'
               and location_id = 'b2222222-2222-2222-2222-222222222221'
               and classification = 'sellable') = 1,
      sqlerrm
    );
  end;
end $$;
reset role;

-- Preset discounts: RPC permissions, precedence, automatic line application.
insert into public.brands (id, name) values
  ('b8888888-8888-4888-8888-888888888881', 'Preset Test Brand');
insert into public.categories (id, name) values
  ('c8888888-8888-4888-8888-888888888882', 'Preset Test Category');
insert into public.products (
  id, brand_id, category_id, name, hsn_code, gst_rate, mrp, default_cost,
  selling_price, track_batches, track_expiry
) values (
  'c8888888-8888-4888-8888-888888888883',
  'b8888888-8888-4888-8888-888888888881',
  'c8888888-8888-4888-8888-888888888882',
  'Preset Test Product', '3304', 0, 250, 100, 200, false, false
);
insert into public.product_variants (
  id, product_id, sku, name, mrp, default_cost, selling_price
) values (
  'd8888888-8888-4888-8888-888888888884',
  'c8888888-8888-4888-8888-888888888883',
  'POS-PRESET', 'Preset Test SKU', 250, 100, 200
);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"a1111111-1111-1111-1111-111111111115","role":"authenticated"}', true
);
select public.post_opening_balance(
  'b2222222-2222-2222-2222-222222222221',
  'd8888888-8888-4888-8888-888888888884',
  null, null, 'sellable', 3, 100, 'POS-OPEN-PRESET', 'pos-open-preset'
);
select set_config(
  'request.jwt.claims',
  '{"sub":"a1111111-1111-1111-1111-111111111116","role":"authenticated"}', true
);
do $$
declare
  v_brand jsonb;
  v_category jsonb;
  v_audit integer;
begin
  v_brand := public.set_catalog_preset_discount(
    'brand', 'b8888888-8888-4888-8888-888888888881', 5, 'preset-brand'
  );
  v_category := public.set_catalog_preset_discount(
    'category', 'c8888888-8888-4888-8888-888888888882', 10, 'preset-category'
  );
  select count(*) into v_audit
  from public.audit_logs
  where action = 'catalog.preset_discount.updated'
    and entity_id in (
      'b8888888-8888-4888-8888-888888888881',
      'c8888888-8888-4888-8888-888888888882'
    );
  insert into results values (
    'catalog preset RPC saves brand and category values',
    (v_brand ->> 'preset_discount_percent')::numeric = 5
      and (v_category ->> 'preset_discount_percent')::numeric = 10
      and (select preset_discount_percent from public.brands
           where id = 'b8888888-8888-4888-8888-888888888881') = 5
      and (select preset_discount_percent from public.categories
           where id = 'c8888888-8888-4888-8888-888888888882') = 10
      and v_audit = 2,
    format('brand=%s category=%s audit=%s', v_brand::text, v_category::text, v_audit)
  );
end $$;
select set_config(
  'request.jwt.claims',
  '{"sub":"a1111111-1111-1111-1111-111111111112","role":"authenticated"}', true
);
do $$
begin
  perform public.set_catalog_preset_discount(
    'brand', 'b8888888-8888-4888-8888-888888888881', 99, 'preset-denied'
  );
  insert into results values ('cashier cannot set catalog presets', false, 'no error raised');
exception when others then
  insert into results values (
    'cashier cannot set catalog presets', sqlerrm like 'FORBIDDEN%', sqlerrm
  );
end $$;
reset role;

do $$
declare
  v_percent numeric;
begin
  select app.preset_discount_percent('d8888888-8888-4888-8888-888888888884')
  into v_percent;
  insert into results values (
    'preset inherits category before brand',
    v_percent = 10,
    format('percent=%s', v_percent)
  );

  update public.products
  set preset_discount_percent = 15
  where id = 'c8888888-8888-4888-8888-888888888883';
  select app.preset_discount_percent('d8888888-8888-4888-8888-888888888884')
  into v_percent;
  insert into results values (
    'product preset overrides category and brand',
    v_percent = 15,
    format('percent=%s', v_percent)
  );

  update public.product_variants
  set preset_discount_percent = 20
  where id = 'd8888888-8888-4888-8888-888888888884';
  select app.preset_discount_percent('d8888888-8888-4888-8888-888888888884')
  into v_percent;
  insert into results values (
    'variant preset overrides product',
    v_percent = 20,
    format('percent=%s', v_percent)
  );

  update public.product_variants
  set preset_discount_percent = 0
  where id = 'd8888888-8888-4888-8888-888888888884';
  select app.preset_discount_percent('d8888888-8888-4888-8888-888888888884')
  into v_percent;
  insert into results values (
    'explicit zero disables inherited preset',
    v_percent = 0,
    format('percent=%s', v_percent)
  );

  update public.product_variants
  set preset_discount_percent = null
  where id = 'd8888888-8888-4888-8888-888888888884';
  update public.products
  set preset_discount_percent = 10
  where id = 'c8888888-8888-4888-8888-888888888883';
  select app.preset_discount_percent('d8888888-8888-4888-8888-888888888884')
  into v_percent;
  insert into results values (
    'preset resolves product after variant cleared',
    v_percent = 10,
    format('percent=%s', v_percent)
  );
end $$;

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"a1111111-1111-1111-1111-111111111112","role":"authenticated"}', true
);
do $$
declare
  v_sale jsonb;
  v_line public.sale_lines%rowtype;
begin
  v_sale := public.pos_complete_sale_with_customer(
    (select token from pos_tokens where k = 'cashier_a'),
    '[{"variant_id":"d8888888-8888-4888-8888-888888888884","qty":1}]'::jsonb,
    '[{"method":"cash","amount":180}]'::jsonb,
    null, null, null, null, null, 'pos-preset-sale-cashier-auto'
  );
  select * into v_line from public.sale_lines
  where sale_id = (v_sale ->> 'sale_id')::uuid;
  insert into results values (
    'cashier omits discount and server applies preset',
    (v_sale ->> 'grand_total')::numeric = 180
      and (v_sale ->> 'discount_total')::numeric = 20
      and v_line.unit_price = 200
      and v_line.discount_amount = 20,
    format('sale=%s line_discount=%s', v_sale::text, v_line.discount_amount)
  );
end $$;
do $$
begin
  perform public.pos_complete_sale_with_customer(
    (select token from pos_tokens where k = 'cashier_a'),
    '[{"variant_id":"d8888888-8888-4888-8888-888888888884","qty":1,"discount":50}]'::jsonb,
    '[{"method":"cash","amount":180}]'::jsonb,
    null, null, null, null, null, 'pos-preset-sale-cashier-override'
  );
  insert into results values (
    'cashier cannot supply a manual line discount', false, 'no error raised'
  );
exception when others then
  insert into results values (
    'cashier cannot supply a manual line discount',
    sqlerrm like 'FORBIDDEN%',
    sqlerrm
  );
end $$;
select set_config(
  'request.jwt.claims',
  '{"sub":"a1111111-1111-1111-1111-111111111111","role":"authenticated"}', true
);
do $$
declare
  v_sale jsonb;
  v_line public.sale_lines%rowtype;
begin
  v_sale := public.pos_complete_sale_with_customer(
    (select token from pos_tokens where k = 'manager_a'),
    '[{"variant_id":"d8888888-8888-4888-8888-888888888884","qty":1}]'::jsonb,
    '[{"method":"cash","amount":180}]'::jsonb,
    null, null, null, null, null, 'pos-preset-sale-manager'
  );
  select * into v_line from public.sale_lines
  where sale_id = (v_sale ->> 'sale_id')::uuid;
  insert into results values (
    'omitted line discount still applies preset for manager',
    (v_sale ->> 'grand_total')::numeric = 180
      and (v_sale ->> 'discount_total')::numeric = 20
      and v_line.discount_amount = 20,
    format('sale=%s line_discount=%s', v_sale::text, v_line.discount_amount)
  );
end $$;
reset role;

insert into results values (
  'only station wrappers are executable by authenticated',
  has_function_privilege(
    'authenticated', 'public.pos_open_shift(text,numeric,text)', 'EXECUTE'
  )
    and has_function_privilege(
      'authenticated',
      'public.pos_complete_sale_with_customer(text,jsonb,jsonb,uuid,text,text,text,text,text,uuid,text,numeric,numeric,text,text)',
      'EXECUTE'
    )
    and not has_function_privilege(
      'authenticated', 'public.open_pos_shift(uuid,numeric,text)', 'EXECUTE'
    )
    and not has_function_privilege(
      'authenticated',
      'public.complete_sale(uuid,jsonb,jsonb,text,text,text,text,text,uuid,text,numeric,numeric,text,text)',
      'EXECUTE'
    )
    and not has_function_privilege(
      'authenticated', 'public.void_sale(uuid,text,text)', 'EXECUTE'
    )
    and not has_function_privilege(
      'authenticated', 'public.create_sale_return(uuid,jsonb,jsonb,text,text)', 'EXECUTE'
    )
    and not has_function_privilege(
      'anon', 'public.pos_open_shift(text,numeric,text)', 'EXECUTE'
    ),
  'wrapper grants only'
);

insert into results values (
  'station administration audited',
  (
    select count(distinct action) = 5
    from public.audit_logs
    where entity_type = 'pos_station'
      and entity_id = ((select v from pos_ctx where k = 'station_c') ->> 'station_id')::uuid
      and action in (
        'pos.station.created', 'pos.station.updated',
        'pos.station.passcode_reset', 'pos.station.unlocked',
        'pos.station.locked_out'
      )
  ),
  'created, updated, passcode reset, unlock, lockout'
);

insert into results values (
  'ledger reconciles to every balance row',
  not exists (
    select 1
    from public.inventory_balances b
    left join (
      select
        variant_id, location_id, batch_id, bin_id, classification,
        sum(signed_qty) as ledger_qty
      from public.inventory_movements
      group by variant_id, location_id, batch_id, bin_id, classification
    ) m
      on m.variant_id = b.variant_id
     and m.location_id = b.location_id
     and m.batch_id is not distinct from b.batch_id
     and m.bin_id is not distinct from b.bin_id
     and m.classification = b.classification
    where b.location_id = 'b2222222-2222-2222-2222-222222222221'
      and b.on_hand_qty <> coalesce(m.ledger_qty, 0)
  ),
  'sum signed_qty equals on_hand_qty'
);

insert into results values (
  'sale headers match line sums',
  not exists (
    select 1
    from public.sales s
    where s.location_id = 'b2222222-2222-2222-2222-222222222221'
      and (
        row(s.taxable_total, s.gst_total, s.discount_total, s.grand_total)
      ) is distinct from (
        select row(sum(taxable_value), sum(gst_amount), sum(discount_amount), sum(line_total))
        from public.sale_lines l where l.sale_id = s.id
      )
  ),
  'headers equal sums'
);

insert into results values (
  'POS audit rows written',
  (select count(*) from public.audit_logs
   where action in ('pos.shift.opened', 'pos.shift.closed', 'pos.shift.cash_moved',
                    'pos.sale.completed', 'pos.sale.voided', 'pos.sale.returned')
     and entity_id in (
       select (v ->> 'sale_id')::uuid from pos_ctx where k in ('sale1', 'sale2', 'sale3', 'sale4')
       union all select (v ->> 'return_id')::uuid from pos_ctx where k like 'return%'
       union all select ((select v from pos_ctx where k = 'shift1') ->> 'shift_id')::uuid
     )) >= 10,
  'audit rows'
);

insert into results values (
  'customer creation audited',
  exists (
    select 1 from public.audit_logs
    where action = 'pos.customer.created'
      and entity_id = (
        select id from public.customers
        where location_id = 'b2222222-2222-2222-2222-222222222221'
          and phone = '9876543210'
      )
  ),
  'pos.customer.created audit row'
);

select check_name, case when passed then 'PASS' else 'FAIL' end as result, detail
from results;

select count(*) filter (where not passed) as failures from results;

rollback;
