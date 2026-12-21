-- Shift summary and history include completed-sale quantity sold.

create or replace function public.get_pos_shift_summary(p_shift_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
stable
as $$
declare
  v_shift public.pos_shifts%rowtype;
  v_live numeric(14, 2);
  v_result jsonb;
begin
  select * into v_shift from public.pos_shifts where id = p_shift_id;
  if not found then
    raise exception 'NOT_FOUND: shift' using errcode = 'P0001';
  end if;
  if not app.is_active_user() then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if not (app.has_permission('pos.read') or app.has_permission('pos.sell')) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if not app.has_location_access(v_shift.location_id) then
    raise exception 'LOCATION_FORBIDDEN' using errcode = 'P0001';
  end if;

  v_live := app.pos_expected_cash(p_shift_id);

  select jsonb_build_object(
    'shift_id', v_shift.id,
    'shift_no', v_shift.shift_no,
    'location_id', v_shift.location_id,
    'status', v_shift.status,
    'opened_by', v_shift.opened_by,
    'opened_at', v_shift.opened_at,
    'closed_by', v_shift.closed_by,
    'closed_at', v_shift.closed_at,
    'opening_float', v_shift.opening_float,
    'counted_cash', v_shift.counted_cash,
    'expected_cash', coalesce(v_shift.expected_cash, v_live),
    'cash_difference', v_shift.cash_difference,
    'notes', v_shift.notes,
    'sales_count', coalesce(s.sales_count, 0),
    'quantity_sold', coalesce(s.quantity_sold, 0),
    'sales_total', coalesce(s.sales_total, 0),
    'sales_paid', coalesce(s.sales_paid, 0),
    'sales_due', coalesce(s.sales_due, 0),
    'sales_cash', coalesce(s.sales_cash, 0),
    'sales_upi', coalesce(s.sales_upi, 0),
    'sales_card', coalesce(s.sales_card, 0),
    'returns_count', coalesce(r.returns_count, 0),
    'refunds_total', coalesce(r.refunds_total, 0),
    'refunds_cash', coalesce(r.refunds_cash, 0),
    'refunds_upi', coalesce(r.refunds_upi, 0),
    'refunds_card', coalesce(r.refunds_card, 0),
    'pay_in_total', coalesce(m.pay_in_total, 0),
    'pay_out_total', coalesce(m.pay_out_total, 0)
  )
  into v_result
  from (
    select
      (select count(*) from public.sales sa
        where sa.shift_id = v_shift.id and sa.status = 'completed') as sales_count,
      (select coalesce(sum(sl.qty), 0)::integer
        from public.sales sa
        join public.sale_lines sl on sl.sale_id = sa.id
        where sa.shift_id = v_shift.id and sa.status = 'completed') as quantity_sold,
      (select coalesce(sum(sa.grand_total), 0) from public.sales sa
        where sa.shift_id = v_shift.id and sa.status = 'completed') as sales_total,
      (select coalesce(sum(sa.paid_total), 0) from public.sales sa
        where sa.shift_id = v_shift.id and sa.status = 'completed') as sales_paid,
      (select coalesce(sum(sa.due_total), 0) from public.sales sa
        where sa.shift_id = v_shift.id and sa.status = 'completed') as sales_due,
      (select coalesce(sum(t.amount), 0) from public.sale_tenders t
        join public.sales sa on sa.id = t.sale_id
        where sa.shift_id = v_shift.id and sa.status = 'completed'
          and t.method = 'cash') as sales_cash,
      (select coalesce(sum(t.amount), 0) from public.sale_tenders t
        join public.sales sa on sa.id = t.sale_id
        where sa.shift_id = v_shift.id and sa.status = 'completed'
          and t.method = 'upi') as sales_upi,
      (select coalesce(sum(t.amount), 0) from public.sale_tenders t
        join public.sales sa on sa.id = t.sale_id
        where sa.shift_id = v_shift.id and sa.status = 'completed'
          and t.method = 'card') as sales_card
  ) s
  cross join (
    select
      (select count(*) from public.sales_returns sr
        where sr.shift_id = v_shift.id) as returns_count,
      (select coalesce(sum(sr.refund_total), 0) from public.sales_returns sr
        where sr.shift_id = v_shift.id) as refunds_total,
      (select coalesce(sum(t.amount), 0) from public.sale_return_tenders t
        join public.sales_returns sr on sr.id = t.return_id
        where sr.shift_id = v_shift.id and t.method = 'cash') as refunds_cash,
      (select coalesce(sum(t.amount), 0) from public.sale_return_tenders t
        join public.sales_returns sr on sr.id = t.return_id
        where sr.shift_id = v_shift.id and t.method = 'upi') as refunds_upi,
      (select coalesce(sum(t.amount), 0) from public.sale_return_tenders t
        join public.sales_returns sr on sr.id = t.return_id
        where sr.shift_id = v_shift.id and t.method = 'card') as refunds_card
  ) r
  cross join (
    select
      coalesce(sum(m.amount) filter (where m.kind = 'pay_in'), 0) as pay_in_total,
      coalesce(sum(m.amount) filter (where m.kind = 'pay_out'), 0) as pay_out_total
    from public.pos_cash_movements m
    where m.shift_id = v_shift.id
  ) m;

  return v_result;
end;
$$;


revoke all on function public.get_pos_shift_summary(uuid)
  from public, anon, authenticated;
grant execute on function public.get_pos_shift_summary(uuid)
  to authenticated;


create or replace function public.get_pos_shift_history(
  p_location_id uuid,
  p_limit integer default 10
)
returns jsonb
language plpgsql
security definer
set search_path = ''
stable
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 10), 50));
  v_result jsonb;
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

  select coalesce(
    jsonb_agg(
      jsonb_build_object(
        'id', h.id,
        'shift_no', h.shift_no,
        'location_id', h.location_id,
        'status', h.status,
        'opening_float', h.opening_float,
        'opened_at', h.opened_at,
        'closed_at', h.closed_at,
        'counted_cash', h.counted_cash,
        'expected_cash', h.expected_cash,
        'cash_difference', h.cash_difference,
        'notes', h.notes,
        'sales_count', h.sales_count,
        'quantity_sold', h.quantity_sold
      ) order by h.opened_at desc
    ),
    '[]'::jsonb
  )
  into v_result
  from (
    select s.id, s.shift_no, s.location_id, s.status, s.opening_float,
      s.opened_at, s.closed_at, s.counted_cash, s.expected_cash,
      s.cash_difference, s.notes,
      (select count(*)::integer from public.sales sa
        where sa.shift_id = s.id and sa.status = 'completed') as sales_count,
      (select coalesce(sum(sl.qty), 0)::integer
        from public.sales sa
        join public.sale_lines sl on sl.sale_id = sa.id
        where sa.shift_id = s.id and sa.status = 'completed') as quantity_sold
    from public.pos_shifts s
    where s.location_id = p_location_id
    order by s.opened_at desc
    limit v_limit
  ) h;

  return v_result;
end;
$$;

revoke all on function public.get_pos_shift_history(uuid, integer)
  from public, anon, authenticated;
grant execute on function public.get_pos_shift_history(uuid, integer)
  to authenticated;
