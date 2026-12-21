-- Selling price is catalogue metadata, separate from MRP and purchase cost.
-- Valuation keeps using default_cost.

alter table public.products
  add column if not exists selling_price numeric(14, 2) check (selling_price >= 0);

alter table public.product_variants
  add column if not exists selling_price numeric(14, 2) check (selling_price >= 0);

create or replace function public.create_catalog_item(
  p_payload jsonb,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_state text;
  v_existing jsonb;
  v_product jsonb := p_payload -> 'product';
  v_variant jsonb := p_payload -> 'variant';
  v_barcode jsonb := nullif(p_payload -> 'barcode', 'null'::jsonb);
  v_batch jsonb := nullif(p_payload -> 'batch', 'null'::jsonb);
  v_brand_id uuid;
  v_category_id uuid;
  v_product_id uuid;
  v_variant_id uuid;
  v_barcode_id uuid;
  v_batch_id uuid;
  v_brand_name text;
  v_category_name text;
  v_sku text;
  v_track_batches boolean;
  v_track_expiry boolean;
  v_result jsonb;
begin
  if not app.is_active_user() or not app.has_permission('catalog.write') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;
  if v_product is null or v_variant is null then
    raise exception 'VALIDATION_FAILED: product and variant required' using errcode = 'P0001';
  end if;

  select state, result into v_state, v_existing
  from app.begin_idempotent('create_catalog_item', p_idempotency_key, p_payload);

  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  v_track_batches := coalesce((v_product ->> 'track_batches')::boolean, false);
  v_track_expiry := coalesce((v_product ->> 'track_expiry')::boolean, false);

  if v_track_batches and (v_batch is null or nullif(v_batch ->> 'batch_no', '') is null) then
    raise exception 'VALIDATION_FAILED: batch required' using errcode = 'P0001';
  end if;
  if v_track_expiry and (v_batch is null or nullif(v_batch ->> 'expiry_date', '') is null) then
    raise exception 'VALIDATION_FAILED: expiry required' using errcode = 'P0001';
  end if;

  v_sku := nullif(trim(v_variant ->> 'sku'), '');
  if v_sku is null then
    v_sku := 'MUS-' || lpad(nextval('public.product_sku_seq')::text, 6, '0');
  end if;

  v_brand_name := nullif(trim(v_product ->> 'brand_name'), '');
  if v_brand_name is not null then
    insert into public.brands (name) values (v_brand_name)
    on conflict (name) do nothing;
    select id into v_brand_id from public.brands where name = v_brand_name;
  end if;

  v_category_name := nullif(trim(v_product ->> 'category_name'), '');
  if v_category_name is not null then
    insert into public.categories (name) values (v_category_name)
    on conflict (parent_id, name) do nothing;
    select id into v_category_id
    from public.categories
    where name = v_category_name and parent_id is null;
  end if;

  insert into public.products (
    brand_id, category_id, name, hsn_code, gst_rate, mrp, default_cost,
    selling_price, track_batches, track_expiry, min_shelf_life_days
  )
  values (
    v_brand_id,
    v_category_id,
    trim(v_product ->> 'name'),
    nullif(trim(v_product ->> 'hsn_code'), ''),
    coalesce((v_product ->> 'gst_rate')::numeric, 0),
    nullif(v_product ->> 'mrp', '')::numeric,
    nullif(v_product ->> 'default_cost', '')::numeric,
    nullif(v_product ->> 'selling_price', '')::numeric,
    v_track_batches,
    v_track_expiry,
    nullif(v_product ->> 'min_shelf_life_days', '')::integer
  )
  returning id into v_product_id;

  insert into public.product_variants (
    product_id, sku, name, shade, size, mrp, default_cost, selling_price
  )
  values (
    v_product_id,
    v_sku,
    trim(v_variant ->> 'name'),
    nullif(trim(v_variant ->> 'shade'), ''),
    nullif(trim(v_variant ->> 'size'), ''),
    nullif(v_variant ->> 'mrp', '')::numeric,
    nullif(v_variant ->> 'default_cost', '')::numeric,
    nullif(v_variant ->> 'selling_price', '')::numeric
  )
  returning id into v_variant_id;

  if v_barcode is not null and nullif(trim(v_barcode ->> 'barcode'), '') is not null then
    insert into public.product_barcodes (variant_id, barcode, kind)
    values (
      v_variant_id,
      trim(v_barcode ->> 'barcode'),
      coalesce(nullif(v_barcode ->> 'kind', ''), 'manufacturer')
    )
    returning id into v_barcode_id;
  end if;

  if v_batch is not null then
    insert into public.product_batches (
      variant_id, batch_no, internal_no, manufactured_on, expiry_date, received_at
    )
    values (
      v_variant_id,
      nullif(trim(v_batch ->> 'batch_no'), ''),
      nullif(trim(v_batch ->> 'internal_no'), ''),
      nullif(v_batch ->> 'manufactured_on', '')::date,
      nullif(v_batch ->> 'expiry_date', '')::date,
      now()
    )
    returning id into v_batch_id;
  end if;

  insert into public.audit_logs (
    actor_id, action, entity_type, entity_id, after
  )
  values (
    app.actor_id(), 'catalog_item.created', 'product_variant', v_variant_id,
    jsonb_build_object(
      'product_id', v_product_id,
      'variant_id', v_variant_id,
      'sku', v_sku,
      'barcode_id', v_barcode_id,
      'batch_id', v_batch_id
    )
  );

  v_result := jsonb_build_object(
    'product_id', v_product_id,
    'variant_id', v_variant_id,
    'barcode_id', v_barcode_id,
    'batch_id', v_batch_id
  );
  perform app.complete_idempotent('create_catalog_item', p_idempotency_key, v_result);
  return v_result;

exception
  when unique_violation then
    raise exception 'CONFLICT: sku or barcode already exists' using errcode = 'P0001';
end;
$$;

create or replace function public.update_catalog_item(
  p_product_id uuid,
  p_variant_id uuid,
  p_payload jsonb,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_state text;
  v_existing jsonb;
  v_before_product public.products%rowtype;
  v_before_variant public.product_variants%rowtype;
  v_brand_id uuid;
  v_category_id uuid;
  v_brand_name text;
  v_category_name text;
begin
  if not app.is_active_user() or not app.has_permission('catalog.write') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;
  if p_payload is null
     or nullif(trim(p_payload ->> 'name'), '') is null
     or nullif(trim(p_payload ->> 'sku'), '') is null then
    raise exception 'VALIDATION_FAILED: product name and sku required' using errcode = 'P0001';
  end if;

  select * into v_before_product
  from public.products where id = p_product_id for update;
  if not found then
    raise exception 'NOT_FOUND: product' using errcode = 'P0001';
  end if;

  select * into v_before_variant
  from public.product_variants where id = p_variant_id for update;
  if not found or v_before_variant.product_id <> p_product_id then
    raise exception 'NOT_FOUND: variant' using errcode = 'P0001';
  end if;

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'update_catalog_item', p_idempotency_key,
    jsonb_build_object(
      'product_id', p_product_id,
      'variant_id', p_variant_id,
      'payload', p_payload
    )
  );

  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  v_brand_name := nullif(trim(p_payload ->> 'brand_name'), '');
  if v_brand_name is not null then
    insert into public.brands (name) values (v_brand_name)
    on conflict (name) do nothing;
    select id into v_brand_id from public.brands where name = v_brand_name;
  end if;

  v_category_name := nullif(trim(p_payload ->> 'category_name'), '');
  if v_category_name is not null then
    insert into public.categories (name) values (v_category_name)
    on conflict (parent_id, name) do nothing;
    select id into v_category_id
    from public.categories
    where name = v_category_name and parent_id is null;
  end if;

  update public.products
  set brand_id = v_brand_id,
      category_id = v_category_id,
      name = trim(p_payload ->> 'name'),
      description = nullif(trim(p_payload ->> 'description'), ''),
      hsn_code = nullif(trim(p_payload ->> 'hsn_code'), ''),
      gst_rate = coalesce((p_payload ->> 'gst_rate')::numeric, 0),
      mrp = nullif(p_payload ->> 'mrp', '')::numeric,
      default_cost = nullif(p_payload ->> 'default_cost', '')::numeric,
      selling_price = nullif(p_payload ->> 'selling_price', '')::numeric,
      track_batches = coalesce((p_payload ->> 'track_batches')::boolean, false),
      track_expiry = coalesce((p_payload ->> 'track_expiry')::boolean, false),
      min_shelf_life_days = nullif(p_payload ->> 'min_shelf_life_days', '')::integer
  where id = p_product_id;

  update public.product_variants
  set sku = trim(p_payload ->> 'sku'),
      name = trim(p_payload ->> 'name'),
      shade = nullif(trim(p_payload ->> 'shade'), ''),
      size = nullif(trim(p_payload ->> 'size'), ''),
      mrp = nullif(p_payload ->> 'mrp', '')::numeric,
      default_cost = nullif(p_payload ->> 'default_cost', '')::numeric,
      selling_price = nullif(p_payload ->> 'selling_price', '')::numeric
  where id = p_variant_id;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, before, after)
  values (
    app.actor_id(), 'product.updated', 'product', p_product_id,
    to_jsonb(v_before_product),
    (select to_jsonb(p) from public.products p where p.id = p_product_id)
  );

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, before, after)
  values (
    app.actor_id(), 'product_variant.updated', 'product_variant', p_variant_id,
    to_jsonb(v_before_variant),
    (select to_jsonb(v) from public.product_variants v where v.id = p_variant_id)
  );

  v_existing := jsonb_build_object(
    'product_id', p_product_id,
    'variant_id', p_variant_id
  );
  perform app.complete_idempotent('update_catalog_item', p_idempotency_key, v_existing);
  return v_existing;

exception
  when unique_violation then
    raise exception 'CONFLICT: sku already exists' using errcode = 'P0001';
end;
$$;

