-- Include MWallet and MCoins totals in get_pos_shift_summary for shift reconciliation.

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
    'sales_mwallet', coalesce(s.sales_mwallet, 0),
    'sales_mcoins', coalesce(s.sales_mcoins, 0),
    'returns_count', coalesce(r.returns_count, 0),
    'refunds_total', coalesce(r.refunds_total, 0),
    'refunds_cash', coalesce(r.refunds_cash, 0),
    'refunds_upi', coalesce(r.refunds_upi, 0),
    'refunds_card', coalesce(r.refunds_card, 0),
    'refunds_mwallet', coalesce(r.refunds_mwallet, 0),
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
          and t.method = 'card') as sales_card,
      (select coalesce(sum(t.amount), 0) from public.sale_tenders t
        join public.sales sa on sa.id = t.sale_id
        where sa.shift_id = v_shift.id and sa.status = 'completed'
          and t.method = 'mwallet') as sales_mwallet,
      (select coalesce(sum(t.amount), 0) from public.sale_tenders t
        join public.sales sa on sa.id = t.sale_id
        where sa.shift_id = v_shift.id and sa.status = 'completed'
          and t.method = 'mcoins') as sales_mcoins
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
        where sr.shift_id = v_shift.id and t.method = 'card') as refunds_card,
      (select coalesce(sum(t.amount), 0) from public.sale_return_tenders t
        join public.sales_returns sr on sr.id = t.return_id
        where sr.shift_id = v_shift.id and t.method = 'mwallet') as refunds_mwallet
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
