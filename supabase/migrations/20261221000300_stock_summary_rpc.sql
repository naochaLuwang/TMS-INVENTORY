-- Exact SQL aggregation for dashboard and stock KPIs so large inventories
-- are never truncated by JS-side row limits. Security invoker preserves RLS.

create or replace function public.get_stock_summary(
  p_location_id uuid default null
)
returns jsonb
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_units_on_hand bigint := 0;
  v_units_reserved bigint := 0;
  v_units_in_transit bigint := 0;
  v_stock_value numeric := 0;
  v_product_count bigint := 0;
  v_expired_count bigint := 0;
  v_expired_value numeric := 0;
  v_expiring_90_count bigint := 0;
  v_expiry_value_90 numeric := 0;
begin
  select
    coalesce(sum(case when l.code <> 'IN-TRANSIT' then b.on_hand_qty else 0 end), 0),
    coalesce(sum(case when l.code <> 'IN-TRANSIT' then b.reserved_qty else 0 end), 0),
    coalesce(sum(case when l.code = 'IN-TRANSIT' then b.on_hand_qty else 0 end), 0),
    coalesce(sum(b.on_hand_qty * b.avg_unit_cost), 0),
    count(distinct case when l.code <> 'IN-TRANSIT' and b.on_hand_qty > 0 then b.variant_id end),
    count(*) filter (
      where l.code <> 'IN-TRANSIT'
        and b.on_hand_qty > 0
        and pb.expiry_date is not null
        and pb.expiry_date < v_today
    ),
    coalesce(sum(b.on_hand_qty * b.avg_unit_cost) filter (
      where l.code <> 'IN-TRANSIT'
        and b.on_hand_qty > 0
        and pb.expiry_date is not null
        and pb.expiry_date < v_today
    ), 0),
    count(*) filter (
      where l.code <> 'IN-TRANSIT'
        and b.on_hand_qty > 0
        and pb.expiry_date is not null
        and pb.expiry_date >= v_today
        and pb.expiry_date <= (v_today + 90)
    ),
    coalesce(sum(b.on_hand_qty * b.avg_unit_cost) filter (
      where l.code <> 'IN-TRANSIT'
        and b.on_hand_qty > 0
        and pb.expiry_date is not null
        and pb.expiry_date >= v_today
        and pb.expiry_date <= (v_today + 90)
    ), 0)
  into
    v_units_on_hand,
    v_units_reserved,
    v_units_in_transit,
    v_stock_value,
    v_product_count,
    v_expired_count,
    v_expired_value,
    v_expiring_90_count,
    v_expiry_value_90
  from public.inventory_balances b
  join public.locations l on l.id = b.location_id
  left join public.product_batches pb on pb.id = b.batch_id
  where b.classification = 'sellable'
    and (p_location_id is null or b.location_id = p_location_id);

  return jsonb_build_object(
    'units_on_hand', v_units_on_hand,
    'units_reserved', v_units_reserved,
    'units_available', v_units_on_hand - v_units_reserved,
    'units_in_transit', v_units_in_transit,
    'stock_value', round(v_stock_value, 2),
    'product_count', v_product_count,
    'expired_count', v_expired_count,
    'expired_value', round(v_expired_value, 2),
    'expiring_90_count', v_expiring_90_count,
    'expiry_value_90', round(v_expiry_value_90, 2)
  );
end;
$$;

revoke all on function public.get_stock_summary(uuid) from public;
grant execute on function public.get_stock_summary(uuid) to authenticated;
