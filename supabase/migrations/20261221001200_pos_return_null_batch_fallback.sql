-- Fallback to latest batch when returning a line originally sold before track_batches was enabled.

begin;

create or replace function public.create_sale_return(
  p_sale_id uuid,
  p_lines jsonb,
  p_tenders jsonb,
  p_reason text,
  p_idempotency_key text
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_state text;
  v_existing jsonb;
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_sale public.sales%rowtype;
  v_shift public.pos_shifts%rowtype;
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_return_id uuid := gen_random_uuid();
  v_return_no text;
  v_group uuid := gen_random_uuid();
  v_line record;
  v_sale_line public.sale_lines%rowtype;
  v_remaining integer;
  v_prior_refund numeric(14, 2);
  v_refund numeric(14, 2);
  v_refund_total numeric(14, 2) := 0;
  v_line_count integer := 0;
  v_tender record;
  v_tender_total numeric(14, 2) := 0;
  v_tender_ref text;
  v_alloc record;
  v_to_restock integer;
  v_take integer;
  v_classification text;
  v_lock record;
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;
  if v_reason is null or length(v_reason) < 3 then
    raise exception 'VALIDATION_FAILED: reason required' using errcode = 'P0001';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array'
     or jsonb_array_length(p_lines) = 0 then
    raise exception 'VALIDATION_FAILED: add at least one return line' using errcode = 'P0001';
  end if;
  if p_tenders is not null and jsonb_typeof(p_tenders) <> 'array' then
    raise exception 'VALIDATION_FAILED: tenders must be a list' using errcode = 'P0001';
  end if;
  if exists (
    select 1
    from jsonb_to_recordset(p_lines) as x(sale_line_id uuid, qty integer)
    group by sale_line_id
    having count(*) > 1
  ) then
    raise exception 'VALIDATION_FAILED: duplicate sale line' using errcode = 'P0001';
  end if;

  select * into v_sale from public.sales where id = p_sale_id;
  if not found then
    raise exception 'NOT_FOUND: sale' using errcode = 'P0001';
  end if;

  perform app.assert_stock_permission('pos.refund', v_sale.location_id);

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'create_sale_return', p_idempotency_key,
    jsonb_build_object(
      'sale_id', p_sale_id,
      'lines', p_lines,
      'tenders', coalesce(p_tenders, '[]'::jsonb),
      'reason', v_reason
    )
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  select * into v_sale from public.sales where id = p_sale_id for update;
  if v_sale.status <> 'completed' then
    raise exception 'INVALID_STATE: sale is voided' using errcode = 'P0001';
  end if;

  select * into v_shift from public.pos_shifts
  where location_id = v_sale.location_id and status = 'open'
  for update;
  if not found then
    raise exception 'NO_OPEN_SHIFT' using errcode = 'P0001';
  end if;

  -- Validate quantities and compute each line's refund before writing anything.
  for v_line in
    select * from jsonb_to_recordset(p_lines) as x(
      sale_line_id uuid, qty integer
    )
  loop
    if v_line.sale_line_id is null then
      raise exception 'VALIDATION_FAILED: sale line required' using errcode = 'P0001';
    end if;
    if v_line.qty is null or v_line.qty <= 0 then
      raise exception 'VALIDATION_FAILED: return quantity must be positive'
        using errcode = 'P0001';
    end if;

    select * into v_sale_line
    from public.sale_lines
    where id = v_line.sale_line_id and sale_id = p_sale_id;
    if not found then
      raise exception 'NOT_FOUND: sale line' using errcode = 'P0001';
    end if;

    select
      v_sale_line.qty - coalesce(sum(rl.qty), 0)::integer,
      coalesce(sum(rl.refund_amount), 0)
    into v_remaining, v_prior_refund
    from public.sale_return_lines rl
    where rl.sale_line_id = v_sale_line.id;

    if v_line.qty > v_remaining then
      raise exception 'VALIDATION_FAILED: return exceeds remaining quantity'
        using errcode = 'P0001';
    end if;

    if v_line.qty = v_remaining then
      v_refund := round(v_sale_line.line_total - v_prior_refund, 2);
    else
      v_refund := round(v_sale_line.line_total * v_line.qty / v_sale_line.qty, 2);
    end if;
    if v_refund < 0 then
      v_refund := 0;
    end if;

    v_refund_total := v_refund_total + v_refund;
    v_line_count := v_line_count + 1;
  end loop;

  for v_tender in
    select * from jsonb_to_recordset(coalesce(p_tenders, '[]'::jsonb)) as x(
      method text, amount numeric, reference text
    )
  loop
    if v_tender.method is null or v_tender.method not in ('cash', 'upi', 'card', 'mwallet') then
      raise exception 'VALIDATION_FAILED: unknown tender method' using errcode = 'P0001';
    end if;
    if v_tender.amount is null or v_tender.amount <= 0
       or v_tender.amount > 100000000
       or round(v_tender.amount, 2) <> v_tender.amount then
      raise exception 'VALIDATION_FAILED: invalid refund amount' using errcode = 'P0001';
    end if;
    v_tender_ref := nullif(trim(coalesce(v_tender.reference, '')), '');
    v_tender_total := v_tender_total + round(v_tender.amount, 2);
  end loop;

  if v_tender_total <> v_refund_total then
    raise exception 'VALIDATION_FAILED: refund tenders must equal the refund total'
      using errcode = 'P0001';
  end if;

  v_return_no := app.next_doc_no('RET');
  insert into public.sales_returns (
    id, return_no, sale_id, location_id, shift_id, reason, refund_total,
    processed_by
  )
  values (
    v_return_id, v_return_no, p_sale_id, v_sale.location_id, v_shift.id,
    v_reason, v_refund_total, app.actor_id()
  );

  for v_tender in
    select * from jsonb_to_recordset(coalesce(p_tenders, '[]'::jsonb)) as x(
      method text, amount numeric, reference text
    )
  loop
    v_tender_ref := nullif(trim(coalesce(v_tender.reference, '')), '');
    insert into public.sale_return_tenders (
      return_id, method, amount, reference
    )
    values (
      v_return_id, v_tender.method, round(v_tender.amount, 2), v_tender_ref
    );
  end loop;

  -- Lock every balance this return will credit in the shared deterministic order.
  for v_lock in
    select distinct
      a.variant_id,
      coalesce(
        a.batch_id,
        case
          when p.track_batches then (
            select pb2.id from public.product_batches pb2
            where pb2.variant_id = a.variant_id
            order by pb2.created_at desc
            limit 1
          )
          else null
        end
      ) as batch_id,
      a.bin_id,
      case
        when pb.expiry_date is not null and pb.expiry_date < v_today then 'expired'
        else 'sellable'
      end as classification
    from public.sale_line_allocations a
    join public.sale_lines sl on sl.id = a.sale_line_id
    join public.product_variants pv on pv.id = a.variant_id
    join public.products p on p.id = pv.product_id
    left join public.product_batches pb on pb.id = coalesce(
      a.batch_id,
      case
        when p.track_batches then (
          select pb2.id from public.product_batches pb2
          where pb2.variant_id = a.variant_id
          order by pb2.created_at desc
          limit 1
        )
        else null
      end
    )
    where sl.sale_id = p_sale_id
      and a.returned_qty < a.qty
    order by a.variant_id, 2 nulls first, a.bin_id nulls first, classification
  loop
    perform app.ensure_balance(
      v_lock.variant_id, v_sale.location_id, v_lock.batch_id, v_lock.bin_id,
      v_lock.classification
    );
  end loop;

  for v_line in
    select * from jsonb_to_recordset(p_lines) as x(
      sale_line_id uuid, qty integer
    )
  loop
    select * into v_sale_line
    from public.sale_lines
    where id = v_line.sale_line_id and sale_id = p_sale_id;

    select
      v_sale_line.qty - coalesce(sum(rl.qty), 0)::integer,
      coalesce(sum(rl.refund_amount), 0)
    into v_remaining, v_prior_refund
    from public.sale_return_lines rl
    where rl.sale_line_id = v_sale_line.id;

    if v_line.qty = v_remaining then
      v_refund := round(v_sale_line.line_total - v_prior_refund, 2);
    else
      v_refund := round(v_sale_line.line_total * v_line.qty / v_sale_line.qty, 2);
    end if;
    if v_refund < 0 then
      v_refund := 0;
    end if;

    insert into public.sale_return_lines (
      return_id, sale_line_id, variant_id, qty, refund_amount
    )
    values (
      v_return_id, v_sale_line.id, v_sale_line.variant_id, v_line.qty, v_refund
    );

    v_to_restock := v_line.qty;
    for v_alloc in
      select
        a.id,
        a.variant_id,
        coalesce(
          a.batch_id,
          case
            when p.track_batches then (
              select pb2.id from public.product_batches pb2
              where pb2.variant_id = a.variant_id
              order by pb2.created_at desc
              limit 1
            )
            else null
          end
        ) as batch_id,
        a.bin_id,
        a.qty - a.returned_qty as available,
        a.unit_cost,
        case
          when pb.expiry_date is not null and pb.expiry_date < v_today then 'expired'
          else 'sellable'
        end as classification
      from public.sale_line_allocations a
      join public.product_variants pv on pv.id = a.variant_id
      join public.products p on p.id = pv.product_id
      left join public.product_batches pb on pb.id = coalesce(
        a.batch_id,
        case
          when p.track_batches then (
            select pb2.id from public.product_batches pb2
            where pb2.variant_id = a.variant_id
            order by pb2.created_at desc
            limit 1
          )
          else null
        end
      )
      where a.sale_line_id = v_sale_line.id
        and a.returned_qty < a.qty
      order by a.variant_id, 3 nulls first, a.bin_id nulls first, a.id
    loop
      exit when v_to_restock <= 0;
      v_take := least(v_to_restock, v_alloc.available);
      if v_take <= 0 then
        continue;
      end if;

      v_classification := v_alloc.classification;
      perform app.assert_stock_line(
        v_alloc.variant_id, v_sale.location_id, v_alloc.batch_id,
        v_alloc.bin_id, v_classification
      );
      perform app.apply_balance_delta(
        v_alloc.variant_id, v_sale.location_id, v_alloc.batch_id,
        v_alloc.bin_id, v_classification, v_take, v_alloc.unit_cost,
        'sales_return', v_group, 'sale_return', v_return_id, v_return_no,
        v_reason
      );
      update public.sale_line_allocations
      set returned_qty = returned_qty + v_take
      where id = v_alloc.id;

      v_to_restock := v_to_restock - v_take;
    end loop;

    if v_to_restock > 0 then
      raise exception 'CONFLICT: sale allocations do not cover this return'
        using errcode = 'P0001';
    end if;
  end loop;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after, reason)
  values (
    app.actor_id(), 'pos.sale.returned', 'sales_return', v_return_id,
    jsonb_build_object(
      'return_no', v_return_no,
      'sale_id', p_sale_id,
      'sale_no', v_sale.sale_no,
      'location_id', v_sale.location_id,
      'shift_id', v_shift.id,
      'line_count', v_line_count,
      'refund_total', v_refund_total,
      'movement_group_id', v_group
    ),
    v_reason
  );

  v_existing := jsonb_build_object(
    'return_id', v_return_id,
    'return_no', v_return_no,
    'sale_id', p_sale_id,
    'refund_total', v_refund_total,
    'movement_group_id', v_group
  );
  perform app.complete_idempotent('create_sale_return', p_idempotency_key, v_existing);
  return v_existing;
end;
$$;

-- ---------------------------------------------------------------------------
-- get_pos_shift_summary: read-only shift totals for the drawer screen.
-- ---------------------------------------------------------------------------



commit;
