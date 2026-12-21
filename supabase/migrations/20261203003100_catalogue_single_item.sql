-- Phase 1.7 — one product = one sellable SKU, edited in one transaction.
-- Repairs products without a SKU, enforces one SKU per product, drops the
-- add-variant RPC and adds update_catalog_item (product + SKU together).

-- Repair products that have no SKU yet (e.g. created before the UI guard).
insert into public.product_variants (
  product_id, sku, name, mrp, default_cost, status
)
select
  p.id,
  'TMS-' || upper(substr(replace(p.id::text, '-', ''), 1, 8)),
  p.name,
  p.mrp,
  p.default_cost,
  p.status
from public.products p
where not exists (
  select 1 from public.product_variants v where v.product_id = p.id
);

create unique index product_variants_product_unique_idx
  on public.product_variants (product_id);

drop function if exists public.create_product_variant(jsonb, text);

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
      default_cost = nullif(p_payload ->> 'default_cost', '')::numeric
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

revoke all on function public.update_catalog_item(uuid, uuid, jsonb, text) from public;
grant execute on function public.update_catalog_item(uuid, uuid, jsonb, text) to authenticated;
