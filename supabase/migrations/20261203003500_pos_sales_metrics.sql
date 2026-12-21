-- POS sales metrics for the sales page. Read-only: RLS and the explicit checks
-- both limit this to active POS staff with access to the location.
create or replace function public.get_pos_sales_metrics(p_location_id uuid)
returns jsonb
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_month_start date :=
    date_trunc('month', now() at time zone 'Asia/Kolkata')::date;
  v_sales jsonb;
  v_tenders jsonb;
  v_returns jsonb;
begin
  if not app.is_active_user() then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if not (app.has_permission('pos.read') or app.has_permission('pos.sell')) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if not app.has_location_access(p_location_id) then
    raise exception 'LOCATION_FORBIDDEN' using errcode = 'P0001';
  end if;

  select jsonb_build_object(
    'today_count',
      count(*) filter (
        where (sa.created_at at time zone 'Asia/Kolkata')::date = v_today
      ),
    'today_total',
      round(coalesce(sum(sa.grand_total) filter (
        where (sa.created_at at time zone 'Asia/Kolkata')::date = v_today
      ), 0), 2),
    'month_count', count(*),
    'month_total', round(coalesce(sum(sa.grand_total), 0), 2)
  )
  into v_sales
  from public.sales sa
  where sa.location_id = p_location_id
    and sa.status = 'completed'
    and (sa.created_at at time zone 'Asia/Kolkata')::date >= v_month_start;

  select jsonb_build_object(
    'today_cash', round(coalesce(sum(t.amount) filter (
      where t.method = 'cash'
    ), 0), 2),
    'today_upi', round(coalesce(sum(t.amount) filter (
      where t.method = 'upi'
    ), 0), 2),
    'today_card', round(coalesce(sum(t.amount) filter (
      where t.method = 'card'
    ), 0), 2)
  )
  into v_tenders
  from public.sale_tenders t
  join public.sales sa on sa.id = t.sale_id
  where sa.location_id = p_location_id
    and sa.status = 'completed'
    and (sa.created_at at time zone 'Asia/Kolkata')::date = v_today;

  select jsonb_build_object(
    'today_refund_count', count(*),
    'today_refund_total', round(coalesce(sum(sr.refund_total), 0), 2)
  )
  into v_returns
  from public.sales_returns sr
  where sr.location_id = p_location_id
    and (sr.created_at at time zone 'Asia/Kolkata')::date = v_today;

  return v_sales || v_tenders || v_returns || jsonb_build_object(
    'today_avg_bill',
      case
        when (v_sales ->> 'today_count')::int > 0 then
          round(
            (v_sales ->> 'today_total')::numeric
              / (v_sales ->> 'today_count')::int,
            2
          )
        else 0
      end,
    'month_avg_bill',
      case
        when (v_sales ->> 'month_count')::int > 0 then
          round(
            (v_sales ->> 'month_total')::numeric
              / (v_sales ->> 'month_count')::int,
            2
          )
        else 0
      end
  );
end;
$$;

revoke all on function public.get_pos_sales_metrics(uuid)
  from public, anon, authenticated;
grant execute on function public.get_pos_sales_metrics(uuid)
  to authenticated;
