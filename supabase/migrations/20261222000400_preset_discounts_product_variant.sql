-- Extend set_catalog_preset_discount to support product & variant overrides + bulk apply

create or replace function public.set_catalog_preset_discount(
  p_entity text,
  p_id uuid,
  p_preset_discount_percent numeric,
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
  v_entity text := lower(btrim(coalesce(p_entity, '')));
  v_percent numeric(5, 2);
  v_before jsonb;
begin
  if not app.is_active_user() or not app.has_permission('catalog.write') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;
  if v_entity not in ('brand', 'category', 'product', 'variant') then
    raise exception 'VALIDATION_FAILED: entity must be brand, category, product or variant' using errcode = 'P0001';
  end if;
  if p_id is null then
    raise exception 'VALIDATION_FAILED: id required' using errcode = 'P0001';
  end if;
  if p_preset_discount_percent is not null and (
    p_preset_discount_percent < 0
    or p_preset_discount_percent > 100
    or round(p_preset_discount_percent, 2) <> p_preset_discount_percent
  ) then
    raise exception 'VALIDATION_FAILED: preset discount must be between 0 and 100 with at most 2 decimals'
      using errcode = 'P0001';
  end if;
  v_percent := p_preset_discount_percent;

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'set_catalog_preset_discount', p_idempotency_key,
    jsonb_build_object(
      'entity', v_entity,
      'id', p_id,
      'preset_discount_percent', p_preset_discount_percent
    )
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  if v_entity = 'brand' then
    select to_jsonb(b) into v_before
    from public.brands b where b.id = p_id for update;
    if not found then
      raise exception 'NOT_FOUND: brand' using errcode = 'P0001';
    end if;
    update public.brands
    set preset_discount_percent = v_percent
    where id = p_id;
  elsif v_entity = 'category' then
    select to_jsonb(c) into v_before
    from public.categories c where c.id = p_id for update;
    if not found then
      raise exception 'NOT_FOUND: category' using errcode = 'P0001';
    end if;
    update public.categories
    set preset_discount_percent = v_percent
    where id = p_id;
  elsif v_entity = 'product' then
    select to_jsonb(p) into v_before
    from public.products p where p.id = p_id for update;
    if not found then
      raise exception 'NOT_FOUND: product' using errcode = 'P0001';
    end if;
    update public.products
    set preset_discount_percent = v_percent
    where id = p_id;
  else
    select to_jsonb(v) into v_before
    from public.product_variants v where v.id = p_id for update;
    if not found then
      raise exception 'NOT_FOUND: variant' using errcode = 'P0001';
    end if;
    update public.product_variants
    set preset_discount_percent = v_percent
    where id = p_id;
  end if;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, before, after)
  values (
    app.actor_id(),
    'catalog.preset_discount.updated',
    v_entity,
    p_id,
    v_before,
    jsonb_build_object('preset_discount_percent', v_percent)
  );

  v_existing := jsonb_build_object(
    'entity', v_entity,
    'id', p_id,
    'preset_discount_percent', v_percent
  );
  perform app.complete_idempotent(
    'set_catalog_preset_discount', p_idempotency_key, v_existing
  );
  return v_existing;
end;
$$;

revoke all on function public.set_catalog_preset_discount(text, uuid, numeric, text)
  from public, anon;
grant execute on function public.set_catalog_preset_discount(text, uuid, numeric, text)
  to authenticated;

create or replace function public.bulk_set_catalog_preset_discount(
  p_entity text,
  p_ids uuid[],
  p_preset_discount_percent numeric
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_entity text := lower(btrim(coalesce(p_entity, '')));
  v_percent numeric(5, 2) := p_preset_discount_percent;
  v_updated integer := 0;
begin
  if not app.is_active_user() or not app.has_permission('catalog.write') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_entity not in ('variant', 'product', 'brand', 'category') then
    raise exception 'VALIDATION_FAILED: invalid entity' using errcode = 'P0001';
  end if;
  if p_ids is null or array_length(p_ids, 1) is null then
    raise exception 'VALIDATION_FAILED: select at least one item' using errcode = 'P0001';
  end if;
  if v_percent is not null and (
    v_percent < 0 or v_percent > 100 or round(v_percent, 2) <> v_percent
  ) then
    raise exception 'VALIDATION_FAILED: preset discount must be between 0 and 100' using errcode = 'P0001';
  end if;

  if v_entity = 'variant' then
    update public.product_variants
    set preset_discount_percent = v_percent
    where id = any(p_ids);
    get diagnostics v_updated = row_count;
  elsif v_entity = 'product' then
    update public.products
    set preset_discount_percent = v_percent
    where id = any(p_ids);
    get diagnostics v_updated = row_count;
  elsif v_entity = 'brand' then
    update public.brands
    set preset_discount_percent = v_percent
    where id = any(p_ids);
    get diagnostics v_updated = row_count;
  else
    update public.categories
    set preset_discount_percent = v_percent
    where id = any(p_ids);
    get diagnostics v_updated = row_count;
  end if;

  insert into public.audit_logs (actor_id, action, entity_type, before, after)
  values (
    app.actor_id(),
    'catalog.preset_discount.bulk_updated',
    v_entity,
    null,
    jsonb_build_object('count', v_updated, 'preset_discount_percent', v_percent)
  );

  return jsonb_build_object('updated', v_updated);
end;
$$;

revoke all on function public.bulk_set_catalog_preset_discount(text, uuid[], numeric)
  from public, anon;
grant execute on function public.bulk_set_catalog_preset_discount(text, uuid[], numeric)
  to authenticated;
