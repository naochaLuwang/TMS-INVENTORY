-- Online store product/variant mapping & live stock sync
-- Online stock = sum(sellable on_hand - reserved) across Main Warehouse + Wangkhei
-- (controlled via locations.online_fulfillment_enabled).

alter table public.locations
  add column if not exists online_fulfillment_enabled boolean not null default false;

update public.locations
set online_fulfillment_enabled = true
where is_active = true
  and is_system = false
  and (
    type = 'warehouse'
    or (
      type = 'branch'
      and (lower(name) like '%wangkhei%' or lower(code) like '%wk%')
    )
  );

create table if not exists public.external_product_mappings (
  id uuid primary key default gen_random_uuid(),
  external_product_id text not null,
  external_variant_id text not null unique,
  external_barcode text,
  variant_id uuid not null unique references public.product_variants (id) on delete cascade,
  last_synced_stock integer,
  last_synced_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists external_product_mappings_prod_idx
  on public.external_product_mappings (external_product_id);

drop trigger if exists external_product_mappings_set_updated_at on public.external_product_mappings;
create trigger external_product_mappings_set_updated_at
before update on public.external_product_mappings
for each row execute function app.set_updated_at();

alter table public.external_product_mappings enable row level security;

drop policy if exists external_product_mappings_select on public.external_product_mappings;
create policy external_product_mappings_select on public.external_product_mappings
for select to authenticated
using (
  app.is_active_user()
  and (app.has_permission('catalog.read') or app.has_permission('inventory.read'))
);

drop policy if exists external_product_mappings_write on public.external_product_mappings;
create policy external_product_mappings_write on public.external_product_mappings
for all to authenticated
using (app.is_active_user() and app.has_permission('catalog.write'))
with check (app.is_active_user() and app.has_permission('catalog.write'));

revoke all on table public.external_product_mappings from public, anon, authenticated;
grant select, insert, update on table public.external_product_mappings to authenticated;

create or replace function public.get_online_stock_snapshot(
  p_variant_ids uuid[] default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
stable
as $$
declare
  v_today_ist date := (now() at time zone 'Asia/Kolkata')::date;
  v_result jsonb;
begin
  if not app.is_active_user() then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;

  with mapped as (
    select
      m.variant_id,
      m.external_variant_id
    from public.external_product_mappings m
    where p_variant_ids is null or m.variant_id = any(p_variant_ids)
  ),
  stock as (
    select
      ib.variant_id,
      coalesce(sum(greatest(0, ib.on_hand - ib.reserved)), 0)::integer as available_qty
    from public.inventory_balances ib
    join public.locations l on l.id = ib.location_id
    left join public.product_batches pb on pb.id = ib.batch_id
    where l.is_active = true
      and l.is_system = false
      and l.online_fulfillment_enabled = true
      and ib.classification = 'sellable'
      and (pb.expiry_date is null or pb.expiry_date >= v_today_ist)
      and (p_variant_ids is null or ib.variant_id = any(p_variant_ids))
    group by ib.variant_id
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'variant_id', mapped.variant_id,
        'external_variant_id', mapped.external_variant_id,
        'available_qty', coalesce(stock.available_qty, 0)
      )
    ),
    '[]'::jsonb
  )
  into v_result
  from mapped
  left join stock on stock.variant_id = mapped.variant_id;

  return v_result;
end;
$$;

revoke all on function public.get_online_stock_snapshot(uuid[])
  from public, anon, authenticated;
grant execute on function public.get_online_stock_snapshot(uuid[])
  to authenticated;
