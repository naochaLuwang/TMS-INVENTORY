-- Server-side PostgreSQL aggregation RPCs for POS & GST reports so large
-- ranges (Current FY, Previous FY, Last 365 days) never truncate at row limits.

create or replace function public.report_sales_summary(
  p_from timestamptz,
  p_to timestamptz,
  p_location_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
stable
as $$
declare
  v_result jsonb;
begin
  if not app.is_active_user() then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if not (app.has_permission('inventory.read') and (app.has_permission('pos.read') or app.has_permission('pos.sell'))) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if p_location_id is not null and not app.has_location_access(p_location_id) then
    raise exception 'LOCATION_FORBIDDEN' using errcode = 'P0001';
  end if;

  with sales_agg as (
    select
      to_char(s.created_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as day_key,
      count(*) filter (where s.status = 'completed')::integer as bills_count,
      coalesce(sum(s.taxable_total) filter (where s.status = 'completed'), 0) as taxable_total,
      coalesce(sum(s.gst_total) filter (where s.status = 'completed'), 0) as gst_total,
      coalesce(sum(s.grand_total) filter (where s.status = 'completed'), 0) as gross_total,
      count(*) filter (where s.status = 'voided')::integer as voids_count,
      coalesce(sum(s.grand_total) filter (where s.status = 'voided'), 0) as voids_total
    from public.sales s
    where s.created_at >= p_from
      and s.created_at < p_to
      and (
        (p_location_id is not null and s.location_id = p_location_id)
        or (p_location_id is null and app.has_location_access(s.location_id))
      )
    group by 1
  ),
  returns_agg as (
    select
      to_char(sr.created_at at time zone 'Asia/Kolkata', 'YYYY-MM-DD') as day_key,
      count(*)::integer as returns_count,
      coalesce(sum(sr.refund_total), 0) as refunds_total
    from public.sales_returns sr
    where sr.created_at >= p_from
      and sr.created_at < p_to
      and (
        (p_location_id is not null and sr.location_id = p_location_id)
        or (p_location_id is null and app.has_location_access(sr.location_id))
      )
    group by 1
  ),
  combined as (
    select
      coalesce(sa.day_key, ra.day_key) as day_key,
      coalesce(sa.bills_count, 0) as bills_count,
      coalesce(sa.taxable_total, 0) as taxable_total,
      coalesce(sa.gst_total, 0) as gst_total,
      coalesce(sa.gross_total, 0) as gross_total,
      coalesce(ra.returns_count, 0) as returns_count,
      coalesce(ra.refunds_total, 0) as refunds_total,
      coalesce(sa.voids_count, 0) as voids_count,
      coalesce(sa.voids_total, 0) as voids_total
    from sales_agg sa
    full outer join returns_agg ra on ra.day_key = sa.day_key
    order by 1 desc
  )
  select coalesce(jsonb_agg(to_jsonb(combined)), '[]'::jsonb)
  into v_result
  from combined;

  return v_result;
end;
$$;

revoke all on function public.report_sales_summary(timestamptz, timestamptz, uuid)
  from public, anon, authenticated;
grant execute on function public.report_sales_summary(timestamptz, timestamptz, uuid)
  to authenticated;

create or replace function public.report_item_sales(
  p_from timestamptz,
  p_to timestamptz,
  p_location_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
stable
as $$
declare
  v_result jsonb;
begin
  if not app.is_active_user() then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if not (app.has_permission('inventory.read') and (app.has_permission('pos.read') or app.has_permission('pos.sell'))) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if p_location_id is not null and not app.has_location_access(p_location_id) then
    raise exception 'LOCATION_FORBIDDEN' using errcode = 'P0001';
  end if;

  with items as (
    select
      sl.sku,
      max(sl.product_name) as product_name,
      max(coalesce(b.name, 'Unbranded')) as brand_name,
      max(coalesce(c.name, 'Uncategorized')) as category_name,
      coalesce(sum(sl.qty), 0)::integer as qty_sold,
      coalesce(sum(sl.taxable_value), 0) as taxable_total,
      coalesce(sum(sl.gst_amount), 0) as gst_total,
      coalesce(sum(sl.line_total), 0) as gross_total,
      coalesce(sum(sl.cost_amount), 0) as cost_total
    from public.sale_lines sl
    join public.sales s on s.id = sl.sale_id
    left join public.product_variants pv on pv.id = sl.variant_id
    left join public.products p on p.id = pv.product_id
    left join public.brands b on b.id = p.brand_id
    left join public.categories c on c.id = p.category_id
    where s.status = 'completed'
      and s.created_at >= p_from
      and s.created_at < p_to
      and (
        (p_location_id is not null and s.location_id = p_location_id)
        or (p_location_id is null and app.has_location_access(s.location_id))
      )
    group by sl.sku
    order by gross_total desc, sl.sku asc
  )
  select coalesce(jsonb_agg(to_jsonb(items)), '[]'::jsonb)
  into v_result
  from items;

  return v_result;
end;
$$;

revoke all on function public.report_item_sales(timestamptz, timestamptz, uuid)
  from public, anon, authenticated;
grant execute on function public.report_item_sales(timestamptz, timestamptz, uuid)
  to authenticated;

create or replace function public.report_gst_summary(
  p_from timestamptz,
  p_to timestamptz,
  p_location_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
stable
as $$
declare
  v_result jsonb;
begin
  if not app.is_active_user() then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if not (app.has_permission('inventory.read') and (app.has_permission('pos.read') or app.has_permission('pos.sell'))) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if p_location_id is not null and not app.has_location_access(p_location_id) then
    raise exception 'LOCATION_FORBIDDEN' using errcode = 'P0001';
  end if;

  with slabs as (
    select
      sl.gst_rate,
      coalesce(nullif(btrim(sl.hsn_code), ''), 'Unclassified') as hsn_code,
      coalesce(sum(sl.qty), 0)::integer as qty,
      coalesce(sum(sl.taxable_value), 0) as taxable_value,
      coalesce(sum(sl.gst_amount), 0) as gst_amount,
      coalesce(sum(sl.line_total), 0) as gross_value
    from public.sale_lines sl
    join public.sales s on s.id = sl.sale_id
    where s.status = 'completed'
      and s.created_at >= p_from
      and s.created_at < p_to
      and (
        (p_location_id is not null and s.location_id = p_location_id)
        or (p_location_id is null and app.has_location_access(s.location_id))
      )
    group by sl.gst_rate, coalesce(nullif(btrim(sl.hsn_code), ''), 'Unclassified')
    order by sl.gst_rate asc, hsn_code asc
  )
  select coalesce(jsonb_agg(to_jsonb(slabs)), '[]'::jsonb)
  into v_result
  from slabs;

  return v_result;
end;
$$;

revoke all on function public.report_gst_summary(timestamptz, timestamptz, uuid)
  from public, anon, authenticated;
grant execute on function public.report_gst_summary(timestamptz, timestamptz, uuid)
  to authenticated;

create or replace function public.report_tender_mix(
  p_from timestamptz,
  p_to timestamptz,
  p_location_id uuid default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
stable
as $$
declare
  v_methods jsonb;
  v_due_total numeric(14, 2);
begin
  if not app.is_active_user() then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if not (app.has_permission('inventory.read') and (app.has_permission('pos.read') or app.has_permission('pos.sell'))) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if p_location_id is not null and not app.has_location_access(p_location_id) then
    raise exception 'LOCATION_FORBIDDEN' using errcode = 'P0001';
  end if;

  with pay as (
    select
      lower(btrim(t.method)) as method,
      count(*)::integer as payment_count,
      coalesce(sum(t.amount), 0) as collected
    from public.sale_tenders t
    join public.sales s on s.id = t.sale_id
    where s.status = 'completed'
      and s.created_at >= p_from
      and s.created_at < p_to
      and (
        (p_location_id is not null and s.location_id = p_location_id)
        or (p_location_id is null and app.has_location_access(s.location_id))
      )
    group by 1
  ),
  ref as (
    select
      lower(btrim(rt.method)) as method,
      coalesce(sum(rt.amount), 0) as refunded
    from public.sale_return_tenders rt
    join public.sales_returns sr on sr.id = rt.return_id
    where sr.created_at >= p_from
      and sr.created_at < p_to
      and (
        (p_location_id is not null and sr.location_id = p_location_id)
        or (p_location_id is null and app.has_location_access(sr.location_id))
      )
    group by 1
  ),
  combined as (
    select
      coalesce(pay.method, ref.method) as method,
      coalesce(pay.payment_count, 0) as payment_count,
      coalesce(pay.collected, 0) as collected,
      coalesce(ref.refunded, 0) as refunded
    from pay
    full outer join ref on ref.method = pay.method
  )
  select coalesce(jsonb_agg(to_jsonb(combined)), '[]'::jsonb)
  into v_methods
  from combined;

  select coalesce(sum(s.due_total), 0)
  into v_due_total
  from public.sales s
  where s.status = 'completed'
    and s.due_total > 0
    and s.created_at >= p_from
    and s.created_at < p_to
    and (
      (p_location_id is not null and s.location_id = p_location_id)
      or (p_location_id is null and app.has_location_access(s.location_id))
    );

  return jsonb_build_object(
    'methods', v_methods,
    'due_total', v_due_total
  );
end;
$$;

revoke all on function public.report_tender_mix(timestamptz, timestamptz, uuid)
  from public, anon, authenticated;
grant execute on function public.report_tender_mix(timestamptz, timestamptz, uuid)
  to authenticated;
