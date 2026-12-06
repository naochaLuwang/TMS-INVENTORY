-- Phase 1.5 — catalogue editing: update product/variant, add barcode and batch.

create or replace function public.update_product(
  p_product_id uuid,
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
  v_before public.products%rowtype;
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
  if p_payload is null or nullif(trim(p_payload ->> 'name'), '') is null then
    raise exception 'VALIDATION_FAILED: product name required' using errcode = 'P0001';
  end if;

  select * into v_before from public.products where id = p_product_id for update;
  if not found then
    raise exception 'NOT_FOUND: product' using errcode = 'P0001';
  end if;

  select state, result into v_state, v_existing
  from app.begin_idempotent('update_product', p_idempotency_key, p_payload);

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

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, before, after)
  values (
    app.actor_id(), 'product.updated', 'product', p_product_id,
    to_jsonb(v_before),
    (select to_jsonb(p) from public.products p where p.id = p_product_id)
  );

  v_existing := jsonb_build_object('product_id', p_product_id);
  perform app.complete_idempotent('update_product', p_idempotency_key, v_existing);
  return v_existing;
end;
$$;

create or replace function public.update_product_variant(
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
  v_before public.product_variants%rowtype;
begin
  if not app.is_active_user() or not app.has_permission('catalog.write') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;
  if p_payload is null
     or nullif(trim(p_payload ->> 'sku'), '') is null
     or nullif(trim(p_payload ->> 'name'), '') is null then
    raise exception 'VALIDATION_FAILED: variant sku and name required' using errcode = 'P0001';
  end if;

  select * into v_before
  from public.product_variants where id = p_variant_id for update;
  if not found then
    raise exception 'NOT_FOUND: variant' using errcode = 'P0001';
  end if;

  select state, result into v_state, v_existing
  from app.begin_idempotent('update_product_variant', p_idempotency_key, p_payload);

  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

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
    app.actor_id(), 'product_variant.updated', 'product_variant', p_variant_id,
    to_jsonb(v_before),
    (select to_jsonb(v) from public.product_variants v where v.id = p_variant_id)
  );

  v_existing := jsonb_build_object('variant_id', p_variant_id);
  perform app.complete_idempotent('update_product_variant', p_idempotency_key, v_existing);
  return v_existing;

exception
  when unique_violation then
    raise exception 'CONFLICT: sku already exists' using errcode = 'P0001';
end;
$$;

create or replace function public.add_variant_barcode(
  p_variant_id uuid,
  p_barcode text,
  p_kind text,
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
  v_barcode_id uuid;
begin
  if not app.is_active_user() or not app.has_permission('catalog.write') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;
  if nullif(trim(p_barcode), '') is null then
    raise exception 'VALIDATION_FAILED: barcode required' using errcode = 'P0001';
  end if;
  if p_kind not in ('manufacturer', 'internal', 'legacy') then
    raise exception 'VALIDATION_FAILED: invalid barcode kind' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.product_variants where id = p_variant_id) then
    raise exception 'NOT_FOUND: variant' using errcode = 'P0001';
  end if;

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'add_variant_barcode', p_idempotency_key,
    jsonb_build_object('variant_id', p_variant_id, 'barcode', p_barcode, 'kind', p_kind)
  );

  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  insert into public.product_barcodes (variant_id, barcode, kind)
  values (p_variant_id, trim(p_barcode), p_kind)
  returning id into v_barcode_id;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after)
  values (
    app.actor_id(), 'product_barcode.created', 'product_barcode', v_barcode_id,
    jsonb_build_object('variant_id', p_variant_id, 'barcode', trim(p_barcode))
  );

  v_existing := jsonb_build_object('barcode_id', v_barcode_id);
  perform app.complete_idempotent('add_variant_barcode', p_idempotency_key, v_existing);
  return v_existing;

exception
  when unique_violation then
    raise exception 'CONFLICT: barcode already exists' using errcode = 'P0001';
end;
$$;

create or replace function public.add_variant_batch(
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
  v_track_expiry boolean;
  v_batch_id uuid;
begin
  if not app.is_active_user() or not app.has_permission('catalog.write') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;
  if p_payload is null or nullif(trim(p_payload ->> 'batch_no'), '') is null then
    raise exception 'VALIDATION_FAILED: batch number required' using errcode = 'P0001';
  end if;

  select p.track_expiry into v_track_expiry
  from public.product_variants v
  join public.products p on p.id = v.product_id
  where v.id = p_variant_id;
  if not found then
    raise exception 'NOT_FOUND: variant' using errcode = 'P0001';
  end if;
  if v_track_expiry and nullif(p_payload ->> 'expiry_date', '') is null then
    raise exception 'VALIDATION_FAILED: expiry required' using errcode = 'P0001';
  end if;

  select state, result into v_state, v_existing
  from app.begin_idempotent('add_variant_batch', p_idempotency_key, p_payload);

  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  insert into public.product_batches (
    variant_id, batch_no, internal_no, manufactured_on, expiry_date, received_at
  )
  values (
    p_variant_id,
    trim(p_payload ->> 'batch_no'),
    nullif(trim(p_payload ->> 'internal_no'), ''),
    nullif(p_payload ->> 'manufactured_on', '')::date,
    nullif(p_payload ->> 'expiry_date', '')::date,
    now()
  )
  returning id into v_batch_id;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after)
  values (
    app.actor_id(), 'product_batch.created', 'product_batch', v_batch_id,
    jsonb_build_object('variant_id', p_variant_id)
  );

  v_existing := jsonb_build_object('batch_id', v_batch_id);
  perform app.complete_idempotent('add_variant_batch', p_idempotency_key, v_existing);
  return v_existing;

exception
  when unique_violation then
    raise exception 'CONFLICT: batch already exists' using errcode = 'P0001';
end;
$$;

revoke all on function public.update_product(uuid, jsonb, text) from public;
revoke all on function public.update_product_variant(uuid, jsonb, text) from public;
revoke all on function public.add_variant_barcode(uuid, text, text, text) from public;
revoke all on function public.add_variant_batch(uuid, jsonb, text) from public;

grant execute on function public.update_product(uuid, jsonb, text) to authenticated;
grant execute on function public.update_product_variant(uuid, jsonb, text) to authenticated;
grant execute on function public.add_variant_barcode(uuid, text, text, text) to authenticated;
grant execute on function public.add_variant_batch(uuid, jsonb, text) to authenticated;
