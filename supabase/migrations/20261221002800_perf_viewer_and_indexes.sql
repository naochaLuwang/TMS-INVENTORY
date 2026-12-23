-- 1. Single-RPC viewer context for layout & auth checks (replaces 6-7 round-trips).
-- 2. Trigram and composite indexes for catalogue search, balances, and POS sales.

create or replace function public.get_viewer_context()
returns jsonb
language sql
stable
set search_path = ''
as $$
  with me as (
    select auth.uid() as uid
  ),
  elev as (
    select public.get_manager_elevation_session() as sess
  ),
  base_perms as (
    select p.code
    from me
    join public.user_roles ur on ur.user_id = me.uid
    join public.role_permissions rp on rp.role_id = ur.role_id
    join public.permissions p on p.id = rp.permission_id
  ),
  elev_perms as (
    select jsonb_array_elements_text(
      case
        when coalesce((elev.sess->>'active')::boolean, false)
          and jsonb_typeof(elev.sess->'permissions') = 'array'
        then elev.sess->'permissions'
        else '[]'::jsonb
      end
    ) as code
    from elev
  ),
  all_perms as (
    select distinct code
    from (
      select code from base_perms
      union all
      select code from elev_perms
    ) t
    order by code
  )
  select jsonb_build_object(
    'permissions',
    coalesce((select jsonb_agg(code) from all_perms), '[]'::jsonb),
    'location_count',
    coalesce(
      (select count(*)::int from public.locations where is_system = false),
      0
    ),
    'pos_kiosk',
    coalesce(
      (
        select p.pos_kiosk
        from me
        join public.profiles p on p.id = me.uid
      ),
      false
    ),
    'unread_notifications',
    coalesce(
      (
        select count(*)::int
        from me
        join public.notifications n on n.user_id = me.uid
        where n.read_at is null
      ),
      0
    ),
    'manager_elevation',
    jsonb_build_object(
      'active', coalesce((select (sess->>'active')::boolean from elev), false),
      'expires_at', (select sess->'expires_at' from elev)
    )
  );
$$;

revoke all on function public.get_viewer_context() from public, anon;
grant execute on function public.get_viewer_context() to authenticated;

-- Catalogue & barcode search indexes
create extension if not exists pg_trgm;

create index if not exists products_name_trgm_idx
  on public.products using gin (name gin_trgm_ops);

create index if not exists product_variants_sku_trgm_idx
  on public.product_variants using gin (sku gin_trgm_ops);

create index if not exists product_variants_name_trgm_idx
  on public.product_variants using gin (name gin_trgm_ops);

create index if not exists product_barcodes_barcode_trgm_idx
  on public.product_barcodes using gin (barcode gin_trgm_ops);

-- Balance & POS sales lookup indexes
create index if not exists inventory_balances_loc_class_idx
  on public.inventory_balances (location_id, classification)
  where on_hand_qty > 0;

create index if not exists sales_loc_status_created_idx
  on public.sales (location_id, status, created_at desc);
