-- Partial and unpaid POS sales.
--
-- A sale keeps its full grand_total, plus paid_total (sum of tenders) and
-- due_total (outstanding balance). Tenders may not exceed the sale total.
-- An unpaid balance requires a customer and blocks returns until it is cleared.

alter table public.sales
  add column paid_total numeric(14, 2),
  add column due_total numeric(14, 2);

update public.sales s
set paid_total = least(
      s.grand_total,
      coalesce(
        (select sum(t.amount) from public.sale_tenders t where t.sale_id = s.id),
        0
      )
    )
where true;

update public.sales
set due_total = grand_total - paid_total;

alter table public.sales
  alter column paid_total set not null,
  alter column paid_total set default 0,
  alter column due_total set not null,
  alter column due_total set default 0,
  add constraint sales_paid_total_check check (paid_total >= 0),
  add constraint sales_due_total_check check (due_total >= 0),
  add constraint sales_payment_total_check
    check (paid_total + due_total = grand_total);

create or replace function public.complete_sale(
  p_location_id uuid,
  p_lines jsonb,
  p_tenders jsonb,
  p_customer_name text,
  p_customer_phone text,
  p_customer_gstin text,
  p_notes text,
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
  v_shift public.pos_shifts%rowtype;
  v_sale_id uuid := gen_random_uuid();
  v_sale_no text;
  v_group uuid := gen_random_uuid();
  v_customer_name text := nullif(trim(coalesce(p_customer_name, '')), '');
  v_customer_phone text := nullif(trim(coalesce(p_customer_phone, '')), '');
  v_customer_gstin text := nullif(trim(coalesce(p_customer_gstin, '')), '');
  v_notes text := nullif(trim(coalesce(p_notes, '')), '');
  v_line record;
  v_variant public.product_variants%rowtype;
  v_product public.products%rowtype;
  v_catalog_price numeric(14, 2);
  v_price numeric(14, 2);
  v_discount numeric(14, 2);
  v_gross numeric(14, 2);
  v_net numeric(14, 2);
  v_taxable numeric(14, 2);
  v_gst numeric(14, 2);
  v_override boolean;
  v_line_id uuid;
  v_remaining integer;
  v_alloc record;
  v_take integer;
  v_cost_total numeric(14, 4);
  v_movement public.inventory_movements%rowtype;
  v_taxable_total numeric(14, 2) := 0;
  v_gst_total numeric(14, 2) := 0;
  v_discount_total numeric(14, 2) := 0;
  v_grand_total numeric(14, 2) := 0;
  v_line_count integer := 0;
  v_tender record;
  v_tender_total numeric(14, 2) := 0;
  v_tender_ref text;
  v_due_total numeric(14, 2);
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;
  if p_lines is null or jsonb_typeof(p_lines) <> 'array'
     or jsonb_array_length(p_lines) = 0 then
    raise exception 'VALIDATION_FAILED: add at least one line' using errcode = 'P0001';
  end if;
  if p_tenders is not null and jsonb_typeof(p_tenders) <> 'array' then
    raise exception 'VALIDATION_FAILED: tenders must be a list' using errcode = 'P0001';
  end if;

  perform app.assert_stock_permission('pos.sell', p_location_id);

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'complete_sale', p_idempotency_key,
    jsonb_build_object(
      'location_id', p_location_id,
      'lines', p_lines,
      'tenders', coalesce(p_tenders, '[]'::jsonb),
      'customer_name', v_customer_name,
      'customer_phone', v_customer_phone,
      'customer_gstin', v_customer_gstin,
      'notes', v_notes
    )
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  -- Validate every line before touching stock or documents.
  for v_line in
    select * from jsonb_to_recordset(p_lines) as x(
      variant_id uuid, qty integer, unit_price numeric, discount numeric
    )
  loop
    if v_line.variant_id is null then
      raise exception 'VALIDATION_FAILED: product required' using errcode = 'P0001';
    end if;
    if v_line.qty is null or v_line.qty <= 0 or v_line.qty > 1000000 then
      raise exception 'VALIDATION_FAILED: quantity must be a positive whole number'
        using errcode = 'P0001';
    end if;
    if v_line.unit_price is not null
       and (v_line.unit_price < 0 or v_line.unit_price > 100000000
            or round(v_line.unit_price, 2) <> v_line.unit_price) then
      raise exception 'VALIDATION_FAILED: invalid unit price' using errcode = 'P0001';
    end if;
    if v_line.discount is not null
       and (v_line.discount < 0 or v_line.discount > 100000000
            or round(v_line.discount, 2) <> v_line.discount) then
      raise exception 'VALIDATION_FAILED: invalid discount' using errcode = 'P0001';
    end if;
  end loop;

  -- One open shift per location serialises POS stock changes at that location.
  select * into v_shift from public.pos_shifts
  where location_id = p_location_id and status = 'open'
  for update;
  if not found then
    raise exception 'NO_OPEN_SHIFT' using errcode = 'P0001';
  end if;

  -- Lock all candidate sellable balances for the cart in the shared lock order
  -- before allocating, so concurrent sales and other stock RPCs cannot deadlock.
  perform b.id
  from public.inventory_balances b
  where b.location_id = p_location_id
    and b.classification = 'sellable'
    and b.variant_id in (
      select (line ->> 'variant_id')::uuid
      from jsonb_array_elements(p_lines) as line
    )
  order by b.variant_id,
           coalesce(b.batch_id, '00000000-0000-0000-0000-000000000000'::uuid),
           coalesce(b.bin_id, '00000000-0000-0000-0000-000000000000'::uuid),
           b.id
  for update;

  v_sale_no := app.next_doc_no('INV');
  insert into public.sales (
    id, sale_no, location_id, shift_id, customer_name, customer_phone,
    customer_gstin, notes, sold_by
  )
  values (
    v_sale_id, v_sale_no, p_location_id, v_shift.id, v_customer_name,
    v_customer_phone, v_customer_gstin, v_notes, app.actor_id()
  );

  for v_line in
    select * from jsonb_to_recordset(p_lines) as x(
      variant_id uuid, qty integer, unit_price numeric, discount numeric
    )
  loop
    select * into v_variant from public.product_variants
    where id = v_line.variant_id;
    if not found then
      raise exception 'NOT_FOUND: variant' using errcode = 'P0001';
    end if;
    select * into v_product from public.products where id = v_variant.product_id;
    if not found then
      raise exception 'NOT_FOUND: product' using errcode = 'P0001';
    end if;

    v_catalog_price := round(
      coalesce(
        v_variant.selling_price, v_product.selling_price,
        v_variant.mrp, v_product.mrp
      ),
      2
    );
    if v_line.unit_price is null then
      v_price := v_catalog_price;
    else
      v_price := round(v_line.unit_price, 2);
    end if;
    if v_price is null then
      raise exception 'VALIDATION_FAILED: no selling price or MRP for %', v_variant.sku
        using errcode = 'P0001';
    end if;

    v_override := v_price is distinct from v_catalog_price;
    if v_override and not app.has_permission('pos.price_override') then
      raise exception 'FORBIDDEN' using errcode = 'P0001';
    end if;

    v_discount := round(coalesce(v_line.discount, 0), 2);
    if v_discount > 0 and not app.has_permission('pos.discount') then
      raise exception 'FORBIDDEN' using errcode = 'P0001';
    end if;

    v_gross := round(v_line.qty * v_price, 2);
    if v_discount > v_gross then
      raise exception 'VALIDATION_FAILED: discount cannot exceed line total'
        using errcode = 'P0001';
    end if;
    v_net := v_gross - v_discount;

    if v_product.gst_rate > 0 then
      v_taxable := round(v_net / (1 + v_product.gst_rate / 100), 2);
      v_gst := v_net - v_taxable;
    else
      v_taxable := v_net;
      v_gst := 0;
    end if;

    v_remaining := v_line.qty;
    v_cost_total := 0;
    v_line_id := gen_random_uuid();

    insert into public.sale_lines (
      id, sale_id, variant_id, sku, product_name, variant_name, hsn_code,
      gst_rate, qty, mrp, unit_price, discount_amount, taxable_value,
      gst_amount, line_total, cost_amount, price_override
    )
    values (
      v_line_id, v_sale_id, v_variant.id, v_variant.sku, v_product.name,
      v_variant.name, v_product.hsn_code, v_product.gst_rate, v_line.qty,
      coalesce(v_variant.mrp, v_product.mrp), v_price, v_discount, v_taxable,
      v_gst, v_net, 0, v_override
    );

    for v_alloc in
      select
        b.batch_id, b.bin_id, b.avg_unit_cost,
        b.on_hand_qty - b.reserved_qty as available
      from public.inventory_balances b
      left join public.product_batches pb on pb.id = b.batch_id
      where b.variant_id = v_variant.id
        and b.location_id = p_location_id
        and b.classification = 'sellable'
        and b.on_hand_qty > b.reserved_qty
        and (pb.expiry_date is null or pb.expiry_date >= v_today)
      order by pb.expiry_date asc nulls last,
               pb.received_at asc nulls last,
               b.batch_id asc nulls last,
               b.bin_id asc nulls last,
               b.id asc
    loop
      exit when v_remaining <= 0;
      v_take := least(v_remaining, v_alloc.available);
      if v_take <= 0 then
        continue;
      end if;

      v_movement := app.apply_balance_delta(
        v_variant.id, p_location_id, v_alloc.batch_id, v_alloc.bin_id,
        'sellable', -v_take, v_alloc.avg_unit_cost, 'sale', v_group,
        'sale', v_sale_id, v_sale_no, null
      );

      insert into public.sale_line_allocations (
        sale_line_id, sale_id, variant_id, batch_id, bin_id, qty, unit_cost
      )
      values (
        v_line_id, v_sale_id, v_variant.id, v_alloc.batch_id, v_alloc.bin_id,
        v_take, v_alloc.avg_unit_cost
      );

      v_cost_total := v_cost_total + (v_take * v_alloc.avg_unit_cost);
      v_remaining := v_remaining - v_take;
    end loop;

    if v_remaining > 0 then
      raise exception 'INSUFFICIENT_STOCK' using errcode = 'P0001';
    end if;

    update public.sale_lines
    set cost_amount = round(v_cost_total, 4)
    where id = v_line_id;

    v_taxable_total := v_taxable_total + v_taxable;
    v_gst_total := v_gst_total + v_gst;
    v_discount_total := v_discount_total + v_discount;
    v_grand_total := v_grand_total + v_net;
    v_line_count := v_line_count + 1;
  end loop;

  for v_tender in
    select * from jsonb_to_recordset(coalesce(p_tenders, '[]'::jsonb)) as x(
      method text, amount numeric, reference text
    )
  loop
    if v_tender.method is null or v_tender.method not in ('cash', 'upi', 'card') then
      raise exception 'VALIDATION_FAILED: unknown tender method' using errcode = 'P0001';
    end if;
    if v_tender.amount is null or v_tender.amount <= 0
       or v_tender.amount > 100000000
       or round(v_tender.amount, 2) <> v_tender.amount then
      raise exception 'VALIDATION_FAILED: invalid tender amount' using errcode = 'P0001';
    end if;
    v_tender_ref := nullif(trim(coalesce(v_tender.reference, '')), '');
    insert into public.sale_tenders (sale_id, method, amount, reference)
    values (v_sale_id, v_tender.method, round(v_tender.amount, 2), v_tender_ref);
    v_tender_total := v_tender_total + round(v_tender.amount, 2);
  end loop;

  if v_tender_total > v_grand_total then
    raise exception 'VALIDATION_FAILED: tenders cannot exceed the sale total'
      using errcode = 'P0001';
  end if;

  v_due_total := v_grand_total - v_tender_total;
  if v_due_total > 0 and v_customer_name is null then
    raise exception 'VALIDATION_FAILED: customer required for an unpaid sale'
      using errcode = 'P0001';
  end if;

  update public.sales
  set taxable_total = v_taxable_total,
      gst_total = v_gst_total,
      discount_total = v_discount_total,
      grand_total = v_grand_total,
      paid_total = v_tender_total,
      due_total = v_due_total
  where id = v_sale_id;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after)
  values (
    app.actor_id(), 'pos.sale.completed', 'sale', v_sale_id,
    jsonb_build_object(
      'sale_no', v_sale_no,
      'location_id', p_location_id,
      'shift_id', v_shift.id,
      'line_count', v_line_count,
      'grand_total', v_grand_total,
      'paid_total', v_tender_total,
      'due_total', v_due_total
    )
  );

  v_existing := jsonb_build_object(
    'sale_id', v_sale_id,
    'sale_no', v_sale_no,
    'grand_total', v_grand_total,
    'paid_total', v_tender_total,
    'due_total', v_due_total,
    'taxable_total', v_taxable_total,
    'gst_total', v_gst_total,
    'discount_total', v_discount_total
  );
  perform app.complete_idempotent('complete_sale', p_idempotency_key, v_existing);
  return v_existing;
end;
$$;

-- Returns stay blocked while a sale has an outstanding balance.
create or replace function app.block_return_with_due()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_due numeric(14, 2);
begin
  select due_total into v_due from public.sales where id = new.sale_id;
  if coalesce(v_due, 0) > 0 then
    raise exception 'CONFLICT: collect the outstanding balance before processing a return'
      using errcode = 'P0001';
  end if;
  return new;
end;
$$;

revoke execute on function app.block_return_with_due()
  from public, anon, authenticated;

drop trigger if exists sales_returns_block_due on public.sales_returns;
create trigger sales_returns_block_due
before insert on public.sales_returns
for each row execute function app.block_return_with_due();
