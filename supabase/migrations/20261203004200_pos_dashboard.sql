-- POS dashboard aggregates for the operations overview.
-- Read-only: RLS plus the explicit permission/location checks limit the data.

create or replace function public.get_pos_dashboard(
  p_location_id uuid,
  p_from_day date,
  p_to_day date
)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_from timestamptz;
  v_to timestamptz;
  v_sales_total numeric(14, 2);
  v_bill_count integer;
  v_refund_total numeric(14, 2);
  v_refund_count integer;
  v_cash numeric(14, 2);
  v_upi numeric(14, 2);
  v_card numeric(14, 2);
  v_daily jsonb;
  v_top_products jsonb;
  v_by_location jsonb;
  v_recent_sales jsonb;
  v_open_shifts integer;
begin
  if not app.is_active_user() then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if not (app.has_permission('pos.read') or app.has_permission('pos.sell')) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if p_from_day is null or p_to_day is null or p_from_day > p_to_day
     or p_to_day - p_from_day > 366 then
    raise exception 'VALIDATION_FAILED: invalid dashboard date range'
      using errcode = 'P0001';
  end if;
  if p_location_id is not null and not app.has_location_access(p_location_id) then
    raise exception 'LOCATION_FORBIDDEN' using errcode = 'P0001';
  end if;

  v_from := p_from_day::timestamp at time zone 'Asia/Kolkata';
  v_to := (p_to_day + 1)::timestamp at time zone 'Asia/Kolkata';

  select
    round(coalesce(sum(sa.grand_total), 0), 2),
    count(*)::integer
  into v_sales_total, v_bill_count
  from public.sales sa
  where sa.status = 'completed'
    and sa.created_at >= v_from and sa.created_at < v_to
    and (p_location_id is null or sa.location_id = p_location_id);

  select
    round(coalesce(sum(sr.refund_total), 0), 2),
    count(*)::integer
  into v_refund_total, v_refund_count
  from public.sales_returns sr
  where sr.created_at >= v_from and sr.created_at < v_to
    and (p_location_id is null or sr.location_id = p_location_id);

  select
    round(coalesce(sum(t.amount) filter (where t.method = 'cash'), 0), 2),
    round(coalesce(sum(t.amount) filter (where t.method = 'upi'), 0), 2),
    round(coalesce(sum(t.amount) filter (where t.method = 'card'), 0), 2)
  into v_cash, v_upi, v_card
  from public.sale_tenders t
  join public.sales sa on sa.id = t.sale_id
  where sa.status = 'completed'
    and sa.created_at >= v_from and sa.created_at < v_to
    and (p_location_id is null or sa.location_id = p_location_id);

  with days as (
    select generate_series(p_from_day, p_to_day, interval '1 day')::date as day
  ),
  sales_by_day as (
    select
      (sa.created_at at time zone 'Asia/Kolkata')::date as day,
      round(sum(sa.grand_total), 2) as sales_total,
      count(*)::integer as bill_count
    from public.sales sa
    where sa.status = 'completed'
      and sa.created_at >= v_from and sa.created_at < v_to
      and (p_location_id is null or sa.location_id = p_location_id)
    group by 1
  ),
  refunds_by_day as (
    select
      (sr.created_at at time zone 'Asia/Kolkata')::date as day,
      round(sum(sr.refund_total), 2) as refunds_total
    from public.sales_returns sr
    where sr.created_at >= v_from and sr.created_at < v_to
      and (p_location_id is null or sr.location_id = p_location_id)
    group by 1
  )
  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'day', d.day,
        'sales_total', coalesce(s.sales_total, 0),
        'bill_count', coalesce(s.bill_count, 0),
        'refunds_total', coalesce(r.refunds_total, 0)
      )
      order by d.day
    ),
    '[]'::jsonb
  )
  into v_daily
  from days d
  left join sales_by_day s on s.day = d.day
  left join refunds_by_day r on r.day = d.day;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'key', t.variant_id,
        'label', t.label,
        'value', t.qty,
        'revenue', t.revenue
      )
      order by t.revenue desc
    ),
    '[]'::jsonb
  )
  into v_top_products
  from (
    select
      sl.variant_id,
      max(sl.product_name) ||
        case
          when max(sl.variant_name) is distinct from max(sl.product_name)
            then ' · ' || max(sl.variant_name)
          else ''
        end as label,
      sum(sl.qty)::integer as qty,
      round(sum(sl.line_total), 2) as revenue
    from public.sale_lines sl
    join public.sales sa on sa.id = sl.sale_id
    where sa.status = 'completed'
      and sa.created_at >= v_from and sa.created_at < v_to
      and (p_location_id is null or sa.location_id = p_location_id)
    group by sl.variant_id
    order by revenue desc
    limit 5
  ) t;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'key', l.id,
        'label', l.code || ' · ' || l.name,
        'value', round(sum(sa.grand_total), 2)
      )
      order by sum(sa.grand_total) desc
    ),
    '[]'::jsonb
  )
  into v_by_location
  from public.locations l
  join public.sales sa on sa.location_id = l.id
  where sa.status = 'completed'
    and sa.created_at >= v_from and sa.created_at < v_to
    and (p_location_id is null or l.id = p_location_id)
  group by l.id, l.code, l.name;

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'sale_id', r.id,
        'sale_no', r.sale_no,
        'total', r.grand_total,
        'location_code', r.location_code,
        'created_at', r.created_at
      )
      order by r.created_at desc
    ),
    '[]'::jsonb
  )
  into v_recent_sales
  from (
    select sa.id, sa.sale_no, sa.grand_total, sa.created_at, l.code as location_code
    from public.sales sa
    join public.locations l on l.id = sa.location_id
    where sa.status = 'completed'
      and sa.created_at >= v_from and sa.created_at < v_to
      and (p_location_id is null or sa.location_id = p_location_id)
    order by sa.created_at desc
    limit 5
  ) r;

  select count(*)::integer
  into v_open_shifts
  from public.pos_shifts ps
  where ps.status = 'open'
    and (p_location_id is null or ps.location_id = p_location_id);

  return jsonb_build_object(
    'sales_total', v_sales_total,
    'bill_count', v_bill_count,
    'avg_bill', case
      when v_bill_count > 0 then round(v_sales_total / v_bill_count, 2)
      else 0
    end,
    'refund_total', v_refund_total,
    'refund_count', v_refund_count,
    'cash_total', v_cash,
    'upi_total', v_upi,
    'card_total', v_card,
    'daily', v_daily,
    'top_products', v_top_products,
    'by_location', v_by_location,
    'recent_sales', v_recent_sales,
    'open_shift_count', v_open_shifts
  );
end;
$$;

revoke all on function public.get_pos_dashboard(uuid, date, date)
  from public, anon, authenticated;
grant execute on function public.get_pos_dashboard(uuid, date, date)
  to authenticated;
