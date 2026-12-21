-- Open shifts in history use live expected drawer cash.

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
      s.opened_at, s.closed_at, s.counted_cash,
      coalesce(s.expected_cash, app.pos_expected_cash(s.id)) as expected_cash,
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
