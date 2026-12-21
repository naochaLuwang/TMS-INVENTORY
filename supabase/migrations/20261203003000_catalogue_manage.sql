-- Phase 1.6 — catalogue management: archive/restore a SKU or a product.
-- Archiving is refused while the SKU (or any SKU of the product) still has
-- on-hand or reserved stock, an active reservation, or an open transfer.

create or replace function public.set_catalog_status(
  p_entity text,
  p_id uuid,
  p_status text,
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
begin
  if not app.is_active_user() or not app.has_permission('catalog.write') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if p_entity not in ('product', 'variant') then
    raise exception 'VALIDATION_FAILED: entity must be product or variant' using errcode = 'P0001';
  end if;
  if p_status not in ('active', 'archived') then
    raise exception 'VALIDATION_FAILED: status must be active or archived' using errcode = 'P0001';
  end if;
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;

  if p_entity = 'variant' then
    select * into v_before_variant
    from public.product_variants where id = p_id for update;
    if not found then
      raise exception 'NOT_FOUND: variant' using errcode = 'P0001';
    end if;
  else
    select * into v_before_product
    from public.products where id = p_id for update;
    if not found then
      raise exception 'NOT_FOUND: product' using errcode = 'P0001';
    end if;
    perform 1 from public.product_variants
    where product_id = p_id order by id for update;
  end if;

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'set_catalog_status', p_idempotency_key,
    jsonb_build_object('entity', p_entity, 'id', p_id, 'status', p_status)
  );

  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  if p_status = 'archived' then
    if p_entity = 'variant' then
      if exists (
        select 1 from public.inventory_balances
        where variant_id = p_id and (on_hand_qty > 0 or reserved_qty > 0)
      ) then
        raise exception 'CONFLICT: clear this SKU''s on-hand and reserved stock before archiving' using errcode = 'P0001';
      end if;
      if exists (
        select 1 from public.stock_reservations
        where variant_id = p_id and status = 'active'
      ) then
        raise exception 'CONFLICT: this SKU has active reservations' using errcode = 'P0001';
      end if;
      if exists (
        select 1 from public.stock_transfer_items i
        join public.stock_transfers t on t.id = i.transfer_id
        where i.variant_id = p_id
          and t.status not in ('received', 'closed', 'cancelled')
      ) then
        raise exception 'CONFLICT: finish or cancel open transfers for this SKU first' using errcode = 'P0001';
      end if;
    else
      if exists (
        select 1 from public.inventory_balances b
        join public.product_variants v on v.id = b.variant_id
        where v.product_id = p_id
          and (b.on_hand_qty > 0 or b.reserved_qty > 0)
      ) then
        raise exception 'CONFLICT: clear on-hand and reserved stock for every SKU before archiving this product' using errcode = 'P0001';
      end if;
      if exists (
        select 1 from public.stock_reservations r
        join public.product_variants v on v.id = r.variant_id
        where v.product_id = p_id and r.status = 'active'
      ) then
        raise exception 'CONFLICT: a SKU of this product has active reservations' using errcode = 'P0001';
      end if;
      if exists (
        select 1 from public.stock_transfer_items i
        join public.stock_transfers t on t.id = i.transfer_id
        join public.product_variants v on v.id = i.variant_id
        where v.product_id = p_id
          and t.status not in ('received', 'closed', 'cancelled')
      ) then
        raise exception 'CONFLICT: finish or cancel open transfers for this product first' using errcode = 'P0001';
      end if;
    end if;
  end if;

  if p_entity = 'variant' then
    update public.product_variants set status = p_status where id = p_id;

    insert into public.audit_logs (actor_id, action, entity_type, entity_id, before, after)
    values (
      app.actor_id(), 'product_variant.status_changed', 'product_variant', p_id,
      to_jsonb(v_before_variant),
      (select to_jsonb(v) from public.product_variants v where v.id = p_id)
    );

    v_existing := jsonb_build_object('entity', 'variant', 'id', p_id, 'status', p_status);
  else
    update public.products set status = p_status where id = p_id;
    update public.product_variants
    set status = p_status
    where product_id = p_id and status <> p_status;

    insert into public.audit_logs (actor_id, action, entity_type, entity_id, before, after)
    values (
      app.actor_id(), 'product.status_changed', 'product', p_id,
      to_jsonb(v_before_product),
      (select to_jsonb(p) from public.products p where p.id = p_id)
    );

    v_existing := jsonb_build_object('entity', 'product', 'id', p_id, 'status', p_status);
  end if;

  perform app.complete_idempotent('set_catalog_status', p_idempotency_key, v_existing);
  return v_existing;
end;
$$;

revoke all on function public.set_catalog_status(text, uuid, text, text) from public;
grant execute on function public.set_catalog_status(text, uuid, text, text) to authenticated;
