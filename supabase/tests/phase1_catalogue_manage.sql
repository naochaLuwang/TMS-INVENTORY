-- Phase 1.6 — catalogue management smoke test. Runs in a transaction and rolls
-- back. Use psql:
--
--   set -a; source .env.local; set +a
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/phase1_catalogue_manage.sql

begin;

create temp table results (check_name text, passed boolean, detail text) on commit drop;
grant all on results to authenticated;

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at
) values
  ('d1111111-1111-1111-1111-111111111111',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'cat-manager@test.local', '', now(), now(), now()),
  ('d1111111-1111-1111-1111-111111111112',
   '00000000-0000-0000-0000-000000000000', 'authenticated', 'authenticated',
   'cat-associate@test.local', '', now(), now(), now());

insert into public.user_roles (user_id, role_id)
select 'd1111111-1111-1111-1111-111111111111', id from public.roles
where code = 'inventory_manager';
insert into public.user_roles (user_id, role_id)
select 'd1111111-1111-1111-1111-111111111112', id from public.roles
where code = 'branch_associate';

insert into public.locations (id, code, name, type) values
  ('d2222222-2222-2222-2222-222222222221', 'CAT-A', 'Catalogue Branch A', 'branch'),
  ('d2222222-2222-2222-2222-222222222222', 'CAT-B', 'Catalogue Branch B', 'branch');

insert into public.user_locations (user_id, location_id) values
  ('d1111111-1111-1111-1111-111111111111', 'd2222222-2222-2222-2222-222222222221');

insert into public.products (id, name, track_batches, track_expiry) values
  ('d3333333-3333-3333-3333-333333333331', 'Stocked Product', true, true),
  ('d3333333-3333-3333-3333-333333333332', 'Archive Product', false, false),
  ('d3333333-3333-3333-3333-333333333333', 'Transfer Product', false, false),
  ('d3333333-3333-3333-3333-333333333334', 'Empty Product', false, false);

insert into public.product_variants (id, product_id, sku, name) values
  ('d4444444-4444-4444-4444-444444444441', 'd3333333-3333-3333-3333-333333333331', 'CAT-STOCKED', 'Stocked SKU'),
  ('d4444444-4444-4444-4444-444444444442', 'd3333333-3333-3333-3333-333333333334', 'CAT-EMPTY', 'Empty SKU'),
  ('d4444444-4444-4444-4444-444444444443', 'd3333333-3333-3333-3333-333333333332', 'CAT-ARCHIVE', 'Archive SKU'),
  ('d4444444-4444-4444-4444-444444444444', 'd3333333-3333-3333-3333-333333333333', 'CAT-TRANSFER', 'Transfer SKU');

insert into public.product_batches (id, variant_id, batch_no, expiry_date, received_at) values
  ('d5555555-5555-5555-5555-555555555551', 'd4444444-4444-4444-4444-444444444441',
   'CAT-B1', current_date + 365, now());

insert into public.stock_transfers (
  id, transfer_no, source_location_id, destination_location_id, status
) values (
  'd6666666-6666-6666-6666-666666666661', 'CAT-TR-1',
  'd2222222-2222-2222-2222-222222222221',
  'd2222222-2222-2222-2222-222222222222', 'draft'
);

insert into public.stock_transfer_items (transfer_id, variant_id, requested_qty)
values ('d6666666-6666-6666-6666-666666666661',
        'd4444444-4444-4444-4444-444444444444', 2);

set local role authenticated;
select set_config(
  'request.jwt.claims',
  '{"sub":"d1111111-1111-1111-1111-111111111111","role":"authenticated"}', true
);

-- Put stock on the first SKU so archiving it must be refused.
select public.post_opening_balance(
  'd2222222-2222-2222-2222-222222222221',
  'd4444444-4444-4444-4444-444444444441',
  'd5555555-5555-5555-5555-555555555551',
  null, 'sellable', 5, 10.0000, 'CAT-OPEN', 'cat-open-1'
);

do $$
begin
  perform public.set_catalog_status(
    'variant', 'd4444444-4444-4444-4444-444444444441', 'archived', 'cat-arch-stocked'
  );
  insert into results values ('cannot archive SKU with stock', false, 'no error raised');
exception when others then
  insert into results values (
    'cannot archive SKU with stock', sqlerrm like 'CONFLICT%', sqlerrm
  );
end $$;

do $$
begin
  perform public.set_catalog_status(
    'product', 'd3333333-3333-3333-3333-333333333331', 'archived', 'cat-arch-prod-stocked'
  );
  insert into results values ('cannot archive product with stock', false, 'no error raised');
exception when others then
  insert into results values (
    'cannot archive product with stock', sqlerrm like 'CONFLICT%', sqlerrm
  );
end $$;

do $$
begin
  perform public.set_catalog_status(
    'variant', 'd4444444-4444-4444-4444-444444444444', 'archived', 'cat-arch-transfer'
  );
  insert into results values ('cannot archive SKU in open transfer', false, 'no error raised');
exception when others then
  insert into results values (
    'cannot archive SKU in open transfer', sqlerrm like 'CONFLICT%', sqlerrm
  );
end $$;

-- A SKU with no stock and no open documents archives, then restores.
do $$
declare
  v_first jsonb;
  v_replay jsonb;
  v_restore jsonb;
begin
  v_first := public.set_catalog_status(
    'variant', 'd4444444-4444-4444-4444-444444444442', 'archived', 'cat-arch-empty'
  );
  v_replay := public.set_catalog_status(
    'variant', 'd4444444-4444-4444-4444-444444444442', 'archived', 'cat-arch-empty'
  );
  insert into results values (
    'archive SKU without stock',
    v_first ->> 'status' = 'archived' and v_replay = v_first,
    format('first=%s replay=%s', v_first, v_replay)
  );

  insert into results
  select 'archived SKU status stored',
         status = 'archived',
         format('status=%s', status)
  from public.product_variants
  where id = 'd4444444-4444-4444-4444-444444444442';

  v_restore := public.set_catalog_status(
    'variant', 'd4444444-4444-4444-4444-444444444442', 'active', 'cat-restore-empty'
  );
  insert into results values (
    'restore SKU',
    v_restore ->> 'status' = 'active',
    format('result=%s', v_restore)
  );
end $$;

-- Archiving a product cascades to its SKUs; restoring brings both back.
do $$
declare
  v_arch jsonb;
  v_restore jsonb;
begin
  v_arch := public.set_catalog_status(
    'product', 'd3333333-3333-3333-3333-333333333332', 'archived', 'cat-arch-product'
  );
  insert into results
  select 'product archive cascades to SKU',
         v_arch ->> 'status' = 'archived'
           and p.status = 'archived'
           and v.status = 'archived',
         format('product=%s variant=%s', p.status, v.status)
  from public.products p
  join public.product_variants v on v.product_id = p.id
  where p.id = 'd3333333-3333-3333-3333-333333333332'
    and v.id = 'd4444444-4444-4444-4444-444444444443';

  v_restore := public.set_catalog_status(
    'product', 'd3333333-3333-3333-3333-333333333332', 'active', 'cat-restore-product'
  );
  insert into results
  select 'product restore cascades to SKU',
         v_restore ->> 'status' = 'active'
           and p.status = 'active'
           and v.status = 'active',
         format('product=%s variant=%s', p.status, v.status)
  from public.products p
  join public.product_variants v on v.product_id = p.id
  where p.id = 'd3333333-3333-3333-3333-333333333332'
    and v.id = 'd4444444-4444-4444-4444-444444444443';
end $$;

-- Reusing a key with a different status is rejected.
do $$
begin
  perform public.set_catalog_status(
    'variant', 'd4444444-4444-4444-4444-444444444442', 'archived', 'cat-arch-empty'
  );
  perform public.set_catalog_status(
    'variant', 'd4444444-4444-4444-4444-444444444442', 'active', 'cat-arch-empty'
  );
  insert into results values ('idempotency mismatch rejected', false, 'no error raised');
exception when others then
  insert into results values (
    'idempotency mismatch rejected', sqlerrm like 'IDEMPOTENCY_MISMATCH%', sqlerrm
  );
end $$;

-- Product and its single SKU update together in one call.
do $$
declare
  v_first jsonb;
  v_replay jsonb;
begin
  v_first := public.update_catalog_item(
    'd3333333-3333-3333-3333-333333333334',
    'd4444444-4444-4444-4444-444444444442',
    jsonb_build_object(
      'name', 'Updated Empty Product',
      'brand_name', 'Test Brand',
      'category_name', 'Test Category',
      'gst_rate', 18,
      'mrp', 499,
      'default_cost', 250,
      'selling_price', 450,
      'track_batches', false,
      'track_expiry', false,
      'sku', 'CAT-EMPTY-UPDATED',
      'shade', 'Ruby',
      'size', '5 ml'
    ),
    'cat-update-item'
  );
  v_replay := public.update_catalog_item(
    'd3333333-3333-3333-3333-333333333334',
    'd4444444-4444-4444-4444-444444444442',
    jsonb_build_object(
      'name', 'Updated Empty Product',
      'brand_name', 'Test Brand',
      'category_name', 'Test Category',
      'gst_rate', 18,
      'mrp', 499,
      'default_cost', 250,
      'selling_price', 450,
      'track_batches', false,
      'track_expiry', false,
      'sku', 'CAT-EMPTY-UPDATED',
      'shade', 'Ruby',
      'size', '5 ml'
    ),
    'cat-update-item'
  );
  insert into results
  select 'updates product and SKU together and replays idempotently',
         v_first = v_replay
           and p.name = 'Updated Empty Product'
           and p.gst_rate = 18
           and v.sku = 'CAT-EMPTY-UPDATED'
           and v.name = 'Updated Empty Product'
           and v.mrp = 499
           and v.shade = 'Ruby'
           and p.selling_price = 450
           and v.selling_price = 450,
         format('product=%s sku=%s variant_mrp=%s replay=%s', p.name, v.sku, v.mrp, v_first = v_replay)
  from public.products p
  join public.product_variants v on v.product_id = p.id
  where p.id = 'd3333333-3333-3333-3333-333333333334';
end $$;

do $$
begin
  perform public.update_catalog_item(
    'd3333333-3333-3333-3333-333333333334',
    'd4444444-4444-4444-4444-444444444442',
    jsonb_build_object('name', 'Rename', 'sku', 'CAT-STOCKED'),
    'cat-update-duplicate-sku'
  );
  insert into results values ('rejects duplicate SKU on update', false, 'no error raised');
exception when others then
  insert into results values (
    'rejects duplicate SKU on update', sqlerrm like 'CONFLICT%', sqlerrm
  );
end $$;

do $$
begin
  insert into public.product_variants (product_id, sku, name)
  values ('d3333333-3333-3333-3333-333333333334', 'CAT-SECOND', 'Second SKU');
  insert into results values ('one SKU per product enforced', false, 'no error raised');
exception when unique_violation then
  insert into results values ('one SKU per product enforced', true, 'unique violation');
end $$;

-- New products without a SKU payload get MUS-000001 style SKUs.
do $$
declare
  v_first jsonb;
  v_replay jsonb;
  v_sku text;
begin
  v_first := public.create_catalog_item(
    jsonb_build_object(
      'product', jsonb_build_object('name', 'Auto SKU Product'),
      'variant', jsonb_build_object('name', 'Auto SKU Product'),
      'barcode', null,
      'batch', null
    ),
    'cat-auto-sku-1'
  );
  select sku into v_sku
  from public.product_variants
  where id = (v_first ->> 'variant_id')::uuid;

  insert into results values (
    'auto-generates MUS SKU',
    v_sku ~ '^MUS-[0-9]{6}$',
    coalesce(v_sku, 'null')
  );

  v_replay := public.create_catalog_item(
    jsonb_build_object(
      'product', jsonb_build_object('name', 'Auto SKU Product'),
      'variant', jsonb_build_object('name', 'Auto SKU Product'),
      'barcode', null,
      'batch', null
    ),
    'cat-auto-sku-1'
  );
  insert into results values (
    'auto SKU replay keeps the same variant',
    v_replay ->> 'variant_id' = v_first ->> 'variant_id',
    format('first=%s replay=%s', v_first ->> 'variant_id', v_replay ->> 'variant_id')
  );
end $$;

-- A user without catalog.write cannot change status.
select set_config(
  'request.jwt.claims',
  '{"sub":"d1111111-1111-1111-1111-111111111112","role":"authenticated"}', true
);
do $$
begin
  perform public.set_catalog_status(
    'variant', 'd4444444-4444-4444-4444-444444444442', 'archived', 'cat-arch-assoc'
  );
  insert into results values ('non-writer cannot archive', false, 'no error raised');
exception when others then
  insert into results values (
    'non-writer cannot archive', sqlerrm like 'FORBIDDEN%', sqlerrm
  );
end $$;

reset role;
insert into results
select 'status changes audited', count(*) >= 4, format('rows=%s', count(*))
from public.audit_logs
where action in ('product.status_changed', 'product_variant.status_changed', 'product.updated', 'product_variant.updated')
  and entity_id in (
    'd3333333-3333-3333-3333-333333333332',
    'd4444444-4444-4444-4444-444444444442'
  );

select check_name, case when passed then 'PASS' else 'FAIL' end as result, detail
from results;

select count(*) filter (where not passed) as failures from results;

rollback;
