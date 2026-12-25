-- Destination-based transfer request candidates with network availability.

create or replace function public.list_transfer_request_candidates(
  p_destination_location_id uuid,
  p_query text default '',
  p_out_of_stock_only boolean default true,
  p_limit integer default 25,
  p_offset integer default 0
)
returns table (
  variant_id uuid,
  sku text,
  product_name text,
  variant_name text,
  destination_available integer,
  other_locations jsonb,
  total_count bigint
)
language plpgsql
security definer
set search_path = ''
stable
as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_term text := lower(btrim(coalesce(p_query, '')));
  v_pattern text;
  v_oos boolean := coalesce(p_out_of_stock_only, true);
  v_limit integer := greatest(1, least(coalesce(p_limit, 25), 100));
  v_offset integer := greatest(coalesce(p_offset, 0), 0);
begin
  if not app.is_active_user() then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if not app.has_permission('transfer.request') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  if p_destination_location_id is null or not exists (
    select 1
    from public.locations l
    where l.id = p_destination_location_id
      and l.is_active
      and not l.is_system
      and l.type in ('branch', 'warehouse')
  ) then
    raise exception 'NOT_FOUND: location' using errcode = 'P0001';
  end if;
  if not app.has_location_access(p_destination_location_id) then
    raise exception 'LOCATION_FORBIDDEN' using errcode = 'P0001';
  end if;

  v_pattern :=
    '%' ||
    replace(replace(replace(v_term, '\', '\\'), '%', '\%'), '_', '\_') ||
    '%';

  return query
  with eligible as (
    select
      b.variant_id,
      b.location_id,
      sum(greatest(b.on_hand_qty - b.reserved_qty, 0))::integer as available
    from public.inventory_balances b
    join public.locations l on l.id = b.location_id
    left join public.product_batches pb on pb.id = b.batch_id
    where b.classification = 'sellable'
      and b.on_hand_qty > 0
      and l.is_active
      and not l.is_system
      and l.type in ('branch', 'warehouse')
      and (pb.expiry_date is null or pb.expiry_date >= v_today)
    group by b.variant_id, b.location_id
    having sum(greatest(b.on_hand_qty - b.reserved_qty, 0)) > 0
  ),
  network as (
    select
      e.variant_id,
      sum(e.available)::integer as total_available,
      jsonb_agg(
        jsonb_build_object(
          'location_id', e.location_id,
          'location_code', l.code,
          'location_name', l.name,
          'available', e.available
        )
        order by e.available desc, l.code
      ) as other_locations
    from eligible e
    join public.locations l on l.id = e.location_id
    where e.location_id <> p_destination_location_id
    group by e.variant_id
  ),
  destination as (
    select e.variant_id, e.available
    from eligible e
    where e.location_id = p_destination_location_id
  ),
  candidates as (
    select
      v.id as variant_id,
      v.sku,
      p.name as product_name,
      v.name as variant_name,
      coalesce(d.available, 0)::integer as destination_available,
      coalesce(n.other_locations, '[]'::jsonb) as other_locations,
      coalesce(n.total_available, 0) as total_available,
      count(*) over () as total_count
    from public.product_variants v
    join public.products p on p.id = v.product_id
    left join destination d on d.variant_id = v.id
    left join network n on n.variant_id = v.id
    where v.status = 'active'
      and p.status = 'active'
      and (
        v_term = ''
        or v.sku ilike v_pattern
        or v.name ilike v_pattern
        or p.name ilike v_pattern
      )
      and (not v_oos or coalesce(d.available, 0) = 0)
    order by
      (coalesce(n.total_available, 0) > 0) desc,
      coalesce(n.total_available, 0) desc,
      p.name asc,
      v.name asc,
      v.sku asc
    limit v_limit
    offset v_offset
  )
  select
    c.variant_id,
    c.sku,
    c.product_name,
    c.variant_name,
    c.destination_available,
    c.other_locations,
    c.total_count
  from candidates c;
end;
$$;

revoke all on function public.list_transfer_request_candidates(
  uuid, text, boolean, integer, integer
) from public, anon, authenticated;
grant execute on function public.list_transfer_request_candidates(
  uuid, text, boolean, integer, integer
) to authenticated;

notify pgrst, 'reload schema';
