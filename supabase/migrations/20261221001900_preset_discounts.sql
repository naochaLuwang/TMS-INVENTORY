-- Preset POS discounts on brands, categories, products and variants.
-- Resolution: variant -> product -> direct category -> brand; NULL inherits, 0 disables.

alter table public.brands
  add column if not exists preset_discount_percent numeric(5, 2);

alter table public.categories
  add column if not exists preset_discount_percent numeric(5, 2);

alter table public.products
  add column if not exists preset_discount_percent numeric(5, 2);

alter table public.product_variants
  add column if not exists preset_discount_percent numeric(5, 2);

alter table public.brands
  drop constraint if exists brands_preset_discount_percent_check;
alter table public.brands
  add constraint brands_preset_discount_percent_check
  check (preset_discount_percent is null or (preset_discount_percent >= 0 and preset_discount_percent <= 100));

alter table public.categories
  drop constraint if exists categories_preset_discount_percent_check;
alter table public.categories
  add constraint categories_preset_discount_percent_check
  check (preset_discount_percent is null or (preset_discount_percent >= 0 and preset_discount_percent <= 100));

alter table public.products
  drop constraint if exists products_preset_discount_percent_check;
alter table public.products
  add constraint products_preset_discount_percent_check
  check (preset_discount_percent is null or (preset_discount_percent >= 0 and preset_discount_percent <= 100));

alter table public.product_variants
  drop constraint if exists product_variants_preset_discount_percent_check;
alter table public.product_variants
  add constraint product_variants_preset_discount_percent_check
  check (preset_discount_percent is null or (preset_discount_percent >= 0 and preset_discount_percent <= 100));

create or replace function app.preset_discount_percent(p_variant_id uuid)
returns numeric
language sql
stable
set search_path = ''
as $$
  select coalesce(
    (
      select coalesce(
        v.preset_discount_percent,
        p.preset_discount_percent,
        c.preset_discount_percent,
        b.preset_discount_percent,
        0
      )
      from public.product_variants v
      join public.products p on p.id = v.product_id
      left join public.categories c on c.id = p.category_id
      left join public.brands b on b.id = p.brand_id
      where v.id = p_variant_id
    ),
    0
  );
$$;

revoke all on function app.preset_discount_percent(uuid)
  from public, anon, authenticated;

create or replace function public.complete_sale(
  p_location_id uuid,
  p_lines jsonb,
  p_tenders jsonb,
  p_customer_name text,
  p_customer_phone text,
  p_customer_gstin text,
  p_notes text,
  p_idempotency_key text,
  p_sales_associate_id uuid default null,
  p_bill_discount_type text default 'none',
  p_bill_discount_value numeric default 0,
  p_extra_charge_amount numeric default 0,
  p_extra_charge_label text default null,
  p_coupon_code text default null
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
  v_associate_name text;
  v_coupon_code text := upper(nullif(btrim(coalesce(p_coupon_code, '')), ''));
  v_coupon public.pos_coupons%rowtype;
  v_coupon_id uuid := null;
  v_bill_disc_type text := coalesce(nullif(trim(coalesce(p_bill_discount_type, '')), ''), 'none');
  v_bill_disc_value numeric(14, 2) := round(coalesce(p_bill_discount_value, 0), 2);
  v_bill_disc_amount numeric(14, 2) := 0;
  v_extra_amount numeric(14, 2) := round(coalesce(p_extra_charge_amount, 0), 2);
  v_extra_label text := nullif(trim(coalesce(p_extra_charge_label, '')), '');
  v_base_subtotal numeric(14, 2) := 0;
  v_eligible_count integer := 0;
  v_eligible_seen integer := 0;
  v_disc_remaining numeric(14, 2) := 0;
  v_disc_share numeric(14, 2);
  v_staged jsonb := '[]'::jsonb;
  v_entry jsonb;
  v_line record;
  v_variant public.product_variants%rowtype;
  v_product public.products%rowtype;
  v_batch public.product_batches%rowtype;
  v_catalog_price numeric(14, 2);
  v_price numeric(14, 2);
  v_preset numeric(14, 2);
  v_discount numeric(14, 2);
  v_total_line_disc numeric(14, 2);
  v_gross numeric(14, 2);
  v_base_net numeric(14, 2);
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
  v_lines_net_total numeric(14, 2) := 0;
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
  if v_bill_disc_type not in ('none', 'amount', 'percent') then
    raise exception 'VALIDATION_FAILED: invalid bill discount type' using errcode = 'P0001';
  end if;
  if v_bill_disc_value < 0 or v_bill_disc_value > 100000000 then
    raise exception 'VALIDATION_FAILED: invalid bill discount value' using errcode = 'P0001';
  end if;
  if v_bill_disc_type = 'percent' and v_bill_disc_value > 100 then
    raise exception 'VALIDATION_FAILED: bill discount percent cannot exceed 100'
      using errcode = 'P0001';
  end if;
  if v_coupon_code is null and v_bill_disc_type <> 'none' and v_bill_disc_value > 0
     and not app.has_permission('pos.discount') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_extra_amount < 0 or v_extra_amount > 100000000 then
    raise exception 'VALIDATION_FAILED: invalid extra charge amount' using errcode = 'P0001';
  end if;
  if v_extra_label is not null and length(v_extra_label) > 80 then
    raise exception 'VALIDATION_FAILED: extra charge label too long' using errcode = 'P0001';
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
      'notes', v_notes,
      'sales_associate_id', p_sales_associate_id,
      'bill_discount_type', v_bill_disc_type,
      'bill_discount_value', v_bill_disc_value,
      'extra_charge_amount', v_extra_amount,
      'extra_charge_label', v_extra_label,
      'coupon_code', v_coupon_code
    )
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  if p_sales_associate_id is not null then
    select name into v_associate_name
    from public.pos_sales_associates
    where id = p_sales_associate_id
      and location_id = p_location_id
      and is_active = true;
    if not found then
      raise exception 'NOT_FOUND: sales associate not active at this location'
        using errcode = 'P0001';
    end if;
  end if;

  for v_line in
    select * from jsonb_to_recordset(p_lines) as x(
      variant_id uuid, batch_id uuid, qty integer, unit_price numeric,
      discount numeric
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

    select * into v_variant from public.product_variants
    where id = v_line.variant_id;
    if not found then
      raise exception 'NOT_FOUND: variant' using errcode = 'P0001';
    end if;
    select * into v_product from public.products where id = v_variant.product_id;
    if not found then
      raise exception 'NOT_FOUND: product' using errcode = 'P0001';
    end if;

    if v_line.batch_id is not null then
      select * into v_batch from public.product_batches
      where id = v_line.batch_id and variant_id = v_variant.id;
      if not found then
        raise exception 'VALIDATION_FAILED: batch not found for %', v_variant.sku
          using errcode = 'P0001';
      end if;
      v_catalog_price := round(
        coalesce(
          v_batch.selling_price, v_variant.selling_price,
          v_product.selling_price, v_variant.mrp, v_product.mrp
        ),
        2
      );
    else
      v_catalog_price := round(
        coalesce(
          v_variant.selling_price, v_product.selling_price,
          v_variant.mrp, v_product.mrp
        ),
        2
      );
    end if;

    v_price := case when v_line.unit_price is null then v_catalog_price
                    else round(v_line.unit_price, 2) end;
    if v_price is null then
      raise exception 'VALIDATION_FAILED: no selling price or MRP for %', v_variant.sku
        using errcode = 'P0001';
    end if;

    v_override := v_price is distinct from v_catalog_price;
    if v_override and not app.has_permission('pos.price_override') then
      raise exception 'FORBIDDEN' using errcode = 'P0001';
    end if;

    v_gross := round(v_line.qty * v_price, 2);
    v_preset := round(coalesce(app.preset_discount_percent(v_variant.id), 0), 2);
    if app.has_permission('pos.discount') then
      if v_line.discount is null then
        v_discount := round(v_gross * v_preset / 100, 2);
      else
        v_discount := round(v_line.discount, 2);
      end if;
    else
      v_discount := round(v_gross * v_preset / 100, 2);
    end if;
    if v_discount > v_gross then
      raise exception 'VALIDATION_FAILED: discount cannot exceed line total'
        using errcode = 'P0001';
    end if;
    v_base_net := v_gross - v_discount;

    v_base_subtotal := v_base_subtotal + v_base_net;
    if v_base_net > 0 then
      v_eligible_count := v_eligible_count + 1;
    end if;

    v_staged := v_staged || jsonb_build_object(
      'variant_id', v_variant.id,
      'batch_id', v_line.batch_id,
      'sku', v_variant.sku,
      'product_name', v_product.name,
      'variant_name', v_variant.name,
      'hsn_code', v_product.hsn_code,
      'gst_rate', v_product.gst_rate,
      'mrp', coalesce(v_variant.mrp, v_product.mrp),
      'qty', v_line.qty,
      'unit_price', v_price,
      'line_discount', v_discount,
      'base_net', v_base_net,
      'override', v_override
    );
  end loop;

  if v_coupon_code is not null then
    select * into v_coupon
    from public.pos_coupons
    where upper(btrim(code)) = v_coupon_code
    for update;

    if not found or not v_coupon.is_active then
      raise exception 'NOT_FOUND: coupon % is invalid or inactive', v_coupon_code
        using errcode = 'P0001';
    end if;
    if v_coupon.location_id is not null and v_coupon.location_id <> p_location_id then
      raise exception 'VALIDATION_FAILED: coupon % is not valid at this branch', v_coupon_code
        using errcode = 'P0001';
    end if;
    if v_coupon.starts_at is not null and v_today < v_coupon.starts_at then
      raise exception 'VALIDATION_FAILED: coupon % starts on %', v_coupon_code, v_coupon.starts_at
        using errcode = 'P0001';
    end if;
    if v_coupon.ends_at is not null and v_today > v_coupon.ends_at then
      raise exception 'VALIDATION_FAILED: coupon % expired on %', v_coupon_code, v_coupon.ends_at
        using errcode = 'P0001';
    end if;
    if v_coupon.max_uses is not null and v_coupon.used_count >= v_coupon.max_uses then
      raise exception 'VALIDATION_FAILED: coupon % has reached its usage limit', v_coupon_code
        using errcode = 'P0001';
    end if;
    if v_base_subtotal < v_coupon.min_bill_amount then
      raise exception 'VALIDATION_FAILED: minimum bill of % required for coupon %',
        v_coupon.min_bill_amount, v_coupon_code using errcode = 'P0001';
    end if;

    v_coupon_id := v_coupon.id;
    v_coupon_code := v_coupon.code;
    v_bill_disc_type := v_coupon.discount_type;
    v_bill_disc_value := v_coupon.discount_value;
    if v_coupon.discount_type = 'percent' then
      v_bill_disc_amount := round(v_base_subtotal * v_coupon.discount_value / 100, 2);
    else
      v_bill_disc_amount := v_coupon.discount_value;
    end if;
    if v_coupon.max_discount_amount is not null then
      v_bill_disc_amount := least(v_bill_disc_amount, v_coupon.max_discount_amount);
    end if;
    v_bill_disc_amount := least(v_bill_disc_amount, v_base_subtotal);
  elsif v_bill_disc_type = 'amount' then
    if v_bill_disc_value > v_base_subtotal then
      raise exception 'VALIDATION_FAILED: bill discount cannot exceed subtotal'
        using errcode = 'P0001';
    end if;
    v_bill_disc_amount := v_bill_disc_value;
  elsif v_bill_disc_type = 'percent' then
    v_bill_disc_amount := round(v_base_subtotal * v_bill_disc_value / 100, 2);
  else
    v_bill_disc_value := 0;
    v_bill_disc_amount := 0;
  end if;

  if v_extra_amount = 0 then
    v_extra_label := null;
  end if;

  select * into v_shift from public.pos_shifts
  where location_id = p_location_id and status = 'open'
  for update;
  if not found then
    raise exception 'NO_OPEN_SHIFT' using errcode = 'P0001';
  end if;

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
    customer_gstin, notes, sold_by, sales_associate_id, sales_associate_name,
    bill_discount_type, bill_discount_value, bill_discount_amount,
    extra_charge_amount, extra_charge_label, coupon_id, coupon_code
  )
  values (
    v_sale_id, v_sale_no, p_location_id, v_shift.id, v_customer_name,
    v_customer_phone, v_customer_gstin, v_notes, app.actor_id(),
    p_sales_associate_id, v_associate_name,
    v_bill_disc_type, v_bill_disc_value, v_bill_disc_amount,
    v_extra_amount, v_extra_label, v_coupon_id, v_coupon_code
  );

  if v_coupon_id is not null then
    update public.pos_coupons
    set used_count = used_count + 1,
        updated_at = now()
    where id = v_coupon_id;
  end if;

  v_disc_remaining := v_bill_disc_amount;

  for v_entry in select * from jsonb_array_elements(v_staged)
  loop
    v_base_net := (v_entry ->> 'base_net')::numeric;
    v_discount := (v_entry ->> 'line_discount')::numeric;
    v_disc_share := 0;

    if v_bill_disc_amount > 0 and v_base_net > 0 and v_base_subtotal > 0 then
      v_eligible_seen := v_eligible_seen + 1;
      if v_eligible_seen = v_eligible_count then
        v_disc_share := least(v_base_net, v_disc_remaining);
      else
        v_disc_share := least(
          v_base_net,
          v_disc_remaining,
          round(v_bill_disc_amount * v_base_net / v_base_subtotal, 2)
        );
      end if;
      v_disc_remaining := v_disc_remaining - v_disc_share;
    end if;

    v_total_line_disc := v_discount + v_disc_share;
    v_net := v_base_net - v_disc_share;

    if (v_entry ->> 'gst_rate')::numeric > 0 then
      v_taxable := round(v_net / (1 + (v_entry ->> 'gst_rate')::numeric / 100), 2);
      v_gst := v_net - v_taxable;
    else
      v_taxable := v_net;
      v_gst := 0;
    end if;

    v_remaining := (v_entry ->> 'qty')::integer;
    v_cost_total := 0;
    v_line_id := gen_random_uuid();

    insert into public.sale_lines (
      id, sale_id, variant_id, sku, product_name, variant_name, hsn_code,
      gst_rate, qty, mrp, unit_price, discount_amount, taxable_value,
      gst_amount, line_total, cost_amount, price_override
    )
    values (
      v_line_id, v_sale_id, (v_entry ->> 'variant_id')::uuid,
      v_entry ->> 'sku', v_entry ->> 'product_name', v_entry ->> 'variant_name',
      nullif(v_entry ->> 'hsn_code', ''), (v_entry ->> 'gst_rate')::numeric,
      v_remaining, nullif(v_entry ->> 'mrp', '')::numeric,
      (v_entry ->> 'unit_price')::numeric, v_total_line_disc, v_taxable,
      v_gst, v_net, 0, (v_entry ->> 'override')::boolean
    );

    for v_alloc in
      select
        b.batch_id, b.bin_id, b.avg_unit_cost,
        b.on_hand_qty - b.reserved_qty as available
      from public.inventory_balances b
      left join public.product_batches pb on pb.id = b.batch_id
      where b.variant_id = (v_entry ->> 'variant_id')::uuid
        and b.location_id = p_location_id
        and b.classification = 'sellable'
        and b.on_hand_qty > b.reserved_qty
        and (pb.expiry_date is null or pb.expiry_date >= v_today)
        and (
          nullif(v_entry ->> 'batch_id', '') is null
          or b.batch_id = (v_entry ->> 'batch_id')::uuid
        )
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
        (v_entry ->> 'variant_id')::uuid, p_location_id, v_alloc.batch_id,
        v_alloc.bin_id, 'sellable', -v_take, v_alloc.avg_unit_cost, 'sale',
        v_group, 'sale', v_sale_id, v_sale_no, null
      );

      insert into public.sale_line_allocations (
        sale_line_id, sale_id, variant_id, batch_id, bin_id, qty, unit_cost
      )
      values (
        v_line_id, v_sale_id, (v_entry ->> 'variant_id')::uuid,
        v_alloc.batch_id, v_alloc.bin_id, v_take, v_alloc.avg_unit_cost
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
    v_discount_total := v_discount_total + v_total_line_disc;
    v_lines_net_total := v_lines_net_total + v_net;
    v_line_count := v_line_count + 1;
  end loop;

  v_grand_total := v_lines_net_total + v_extra_amount;

  for v_tender in
    select * from jsonb_to_recordset(coalesce(p_tenders, '[]'::jsonb)) as x(
      method text, amount numeric, reference text
    )
  loop
    if v_tender.method is null or v_tender.method not in ('cash', 'upi', 'card', 'mwallet', 'mcoins') then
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
      'sales_associate_id', p_sales_associate_id,
      'coupon_code', v_coupon_code,
      'line_count', v_line_count,
      'bill_discount_amount', v_bill_disc_amount,
      'extra_charge_amount', v_extra_amount,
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
    'discount_total', v_discount_total,
    'bill_discount_amount', v_bill_disc_amount,
    'extra_charge_amount', v_extra_amount,
    'sales_associate_id', p_sales_associate_id,
    'coupon_code', v_coupon_code
  );
  perform app.complete_idempotent('complete_sale', p_idempotency_key, v_existing);
  return v_existing;
end;
$$;

create or replace function public.create_catalog_item(
  p_payload jsonb,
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
  v_product jsonb := p_payload -> 'product';
  v_variant jsonb := p_payload -> 'variant';
  v_barcode jsonb := nullif(p_payload -> 'barcode', 'null'::jsonb);
  v_batch jsonb := nullif(p_payload -> 'batch', 'null'::jsonb);
  v_brand_id uuid;
  v_category_id uuid;
  v_product_id uuid;
  v_variant_id uuid;
  v_barcode_id uuid;
  v_batch_id uuid;
  v_brand_name text;
  v_category_name text;
  v_sku text;
  v_track_batches boolean;
  v_track_expiry boolean;
  v_result jsonb;
begin
  if not app.is_active_user() or not app.has_permission('catalog.write') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;
  if v_product is null or v_variant is null then
    raise exception 'VALIDATION_FAILED: product and variant required' using errcode = 'P0001';
  end if;

  select state, result into v_state, v_existing
  from app.begin_idempotent('create_catalog_item', p_idempotency_key, p_payload);

  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  v_track_batches := coalesce((v_product ->> 'track_batches')::boolean, false);
  v_track_expiry := coalesce((v_product ->> 'track_expiry')::boolean, false);

  if v_track_batches and (v_batch is null or nullif(v_batch ->> 'batch_no', '') is null) then
    raise exception 'VALIDATION_FAILED: batch required' using errcode = 'P0001';
  end if;
  if v_track_expiry and (v_batch is null or nullif(v_batch ->> 'expiry_date', '') is null) then
    raise exception 'VALIDATION_FAILED: expiry required' using errcode = 'P0001';
  end if;

  v_sku := nullif(trim(v_variant ->> 'sku'), '');
  if v_sku is null then
    v_sku := 'MUS-' || lpad(nextval('public.product_sku_seq')::text, 6, '0');
  end if;

  v_brand_name := nullif(trim(v_product ->> 'brand_name'), '');
  if v_brand_name is not null then
    insert into public.brands (name) values (v_brand_name)
    on conflict (name) do nothing;
    select id into v_brand_id from public.brands where name = v_brand_name;
  end if;

  v_category_name := nullif(trim(v_product ->> 'category_name'), '');
  if v_category_name is not null then
    insert into public.categories (name) values (v_category_name)
    on conflict (parent_id, name) do nothing;
    select id into v_category_id
    from public.categories
    where name = v_category_name and parent_id is null;
  end if;

  insert into public.products (
    brand_id, category_id, name, hsn_code, gst_rate, mrp, default_cost,
    selling_price, preset_discount_percent, track_batches, track_expiry,
    min_shelf_life_days
  )
  values (
    v_brand_id,
    v_category_id,
    trim(v_product ->> 'name'),
    nullif(trim(v_product ->> 'hsn_code'), ''),
    coalesce((v_product ->> 'gst_rate')::numeric, 0),
    nullif(v_product ->> 'mrp', '')::numeric,
    nullif(v_product ->> 'default_cost', '')::numeric,
    nullif(v_product ->> 'selling_price', '')::numeric,
    nullif(v_product ->> 'preset_discount_percent', '')::numeric,
    v_track_batches,
    v_track_expiry,
    nullif(v_product ->> 'min_shelf_life_days', '')::integer
  )
  returning id into v_product_id;

  insert into public.product_variants (
    product_id, sku, name, shade, size, mrp, default_cost, selling_price,
    preset_discount_percent
  )
  values (
    v_product_id,
    v_sku,
    trim(v_variant ->> 'name'),
    nullif(trim(v_variant ->> 'shade'), ''),
    nullif(trim(v_variant ->> 'size'), ''),
    nullif(v_variant ->> 'mrp', '')::numeric,
    nullif(v_variant ->> 'default_cost', '')::numeric,
    nullif(v_variant ->> 'selling_price', '')::numeric,
    nullif(v_variant ->> 'preset_discount_percent', '')::numeric
  )
  returning id into v_variant_id;

  if v_barcode is not null and nullif(trim(v_barcode ->> 'barcode'), '') is not null then
    insert into public.product_barcodes (variant_id, barcode, kind)
    values (
      v_variant_id,
      trim(v_barcode ->> 'barcode'),
      coalesce(nullif(v_barcode ->> 'kind', ''), 'manufacturer')
    )
    returning id into v_barcode_id;
  end if;

  if v_batch is not null then
    insert into public.product_batches (
      variant_id, batch_no, internal_no, manufactured_on, expiry_date, received_at
    )
    values (
      v_variant_id,
      nullif(trim(v_batch ->> 'batch_no'), ''),
      nullif(trim(v_batch ->> 'internal_no'), ''),
      nullif(v_batch ->> 'manufactured_on', '')::date,
      nullif(v_batch ->> 'expiry_date', '')::date,
      now()
    )
    returning id into v_batch_id;
  end if;

  insert into public.audit_logs (
    actor_id, action, entity_type, entity_id, after
  )
  values (
    app.actor_id(), 'catalog_item.created', 'product_variant', v_variant_id,
    jsonb_build_object(
      'product_id', v_product_id,
      'variant_id', v_variant_id,
      'sku', v_sku,
      'barcode_id', v_barcode_id,
      'batch_id', v_batch_id
    )
  );

  v_result := jsonb_build_object(
    'product_id', v_product_id,
    'variant_id', v_variant_id,
    'barcode_id', v_barcode_id,
    'batch_id', v_batch_id
  );
  perform app.complete_idempotent('create_catalog_item', p_idempotency_key, v_result);
  return v_result;

exception
  when unique_violation then
    raise exception 'CONFLICT: sku or barcode already exists' using errcode = 'P0001';
end;
$$;

create or replace function public.update_catalog_item(
  p_product_id uuid,
  p_variant_id uuid,
  p_payload jsonb,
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
  v_before_product public.products%rowtype;
  v_before_variant public.product_variants%rowtype;
  v_brand_id uuid;
  v_category_id uuid;
  v_brand_name text;
  v_category_name text;
begin
  if not app.is_active_user() or not app.has_permission('catalog.write') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;
  if p_payload is null
     or nullif(trim(p_payload ->> 'name'), '') is null
     or nullif(trim(p_payload ->> 'sku'), '') is null then
    raise exception 'VALIDATION_FAILED: product name and sku required' using errcode = 'P0001';
  end if;

  select * into v_before_product
  from public.products where id = p_product_id for update;
  if not found then
    raise exception 'NOT_FOUND: product' using errcode = 'P0001';
  end if;

  select * into v_before_variant
  from public.product_variants where id = p_variant_id for update;
  if not found or v_before_variant.product_id <> p_product_id then
    raise exception 'NOT_FOUND: variant' using errcode = 'P0001';
  end if;

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'update_catalog_item', p_idempotency_key,
    jsonb_build_object(
      'product_id', p_product_id,
      'variant_id', p_variant_id,
      'payload', p_payload
    )
  );

  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  v_brand_name := nullif(trim(p_payload ->> 'brand_name'), '');
  if v_brand_name is not null then
    insert into public.brands (name) values (v_brand_name)
    on conflict (name) do nothing;
    select id into v_brand_id from public.brands where name = v_brand_name;
  end if;

  v_category_name := nullif(trim(p_payload ->> 'category_name'), '');
  if v_category_name is not null then
    insert into public.categories (name) values (v_category_name)
    on conflict (parent_id, name) do nothing;
    select id into v_category_id
    from public.categories
    where name = v_category_name and parent_id is null;
  end if;

  update public.products
  set brand_id = v_brand_id,
      category_id = v_category_id,
      name = trim(p_payload ->> 'name'),
      description = nullif(trim(p_payload ->> 'description'), ''),
      hsn_code = nullif(trim(p_payload ->> 'hsn_code'), ''),
      gst_rate = coalesce((p_payload ->> 'gst_rate')::numeric, 0),
      mrp = nullif(p_payload ->> 'mrp', '')::numeric,
      default_cost = nullif(p_payload ->> 'default_cost', '')::numeric,
      selling_price = nullif(p_payload ->> 'selling_price', '')::numeric,
      preset_discount_percent = nullif(p_payload ->> 'preset_discount_percent', '')::numeric,
      track_batches = coalesce((p_payload ->> 'track_batches')::boolean, false),
      track_expiry = coalesce((p_payload ->> 'track_expiry')::boolean, false),
      min_shelf_life_days = nullif(p_payload ->> 'min_shelf_life_days', '')::integer
  where id = p_product_id;

  update public.product_variants
  set sku = trim(p_payload ->> 'sku'),
      name = trim(p_payload ->> 'name'),
      shade = nullif(trim(p_payload ->> 'shade'), ''),
      size = nullif(trim(p_payload ->> 'size'), ''),
      mrp = nullif(p_payload ->> 'mrp', '')::numeric,
      default_cost = nullif(p_payload ->> 'default_cost', '')::numeric,
      selling_price = nullif(p_payload ->> 'selling_price', '')::numeric,
      preset_discount_percent = nullif(p_payload ->> 'variant_preset_discount_percent', '')::numeric
  where id = p_variant_id;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, before, after)
  values (
    app.actor_id(), 'product.updated', 'product', p_product_id,
    to_jsonb(v_before_product),
    (select to_jsonb(p) from public.products p where p.id = p_product_id)
  );

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, before, after)
  values (
    app.actor_id(), 'product_variant.updated', 'product_variant', p_variant_id,
    to_jsonb(v_before_variant),
    (select to_jsonb(v) from public.product_variants v where v.id = p_variant_id)
  );

  v_existing := jsonb_build_object(
    'product_id', p_product_id,
    'variant_id', p_variant_id
  );
  perform app.complete_idempotent('update_catalog_item', p_idempotency_key, v_existing);
  return v_existing;

exception
  when unique_violation then
    raise exception 'CONFLICT: sku already exists' using errcode = 'P0001';
end;
$$;

create or replace function public.set_catalog_preset_discount(
  p_entity text,
  p_id uuid,
  p_preset_discount_percent numeric,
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
  v_entity text := lower(btrim(coalesce(p_entity, '')));
  v_percent numeric(5, 2);
  v_before jsonb;
begin
  if not app.is_active_user() or not app.has_permission('catalog.write') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;
  if v_entity not in ('brand', 'category') then
    raise exception 'VALIDATION_FAILED: entity must be brand or category' using errcode = 'P0001';
  end if;
  if p_id is null then
    raise exception 'VALIDATION_FAILED: id required' using errcode = 'P0001';
  end if;
  if p_preset_discount_percent is not null and (
    p_preset_discount_percent < 0
    or p_preset_discount_percent > 100
    or round(p_preset_discount_percent, 2) <> p_preset_discount_percent
  ) then
    raise exception 'VALIDATION_FAILED: preset discount must be between 0 and 100 with at most 2 decimals'
      using errcode = 'P0001';
  end if;
  v_percent := p_preset_discount_percent;

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'set_catalog_preset_discount', p_idempotency_key,
    jsonb_build_object(
      'entity', v_entity,
      'id', p_id,
      'preset_discount_percent', p_preset_discount_percent
    )
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  if v_entity = 'brand' then
    select to_jsonb(b) into v_before
    from public.brands b where b.id = p_id for update;
    if not found then
      raise exception 'NOT_FOUND: brand' using errcode = 'P0001';
    end if;
    update public.brands
    set preset_discount_percent = v_percent
    where id = p_id;
  else
    select to_jsonb(c) into v_before
    from public.categories c where c.id = p_id for update;
    if not found then
      raise exception 'NOT_FOUND: category' using errcode = 'P0001';
    end if;
    update public.categories
    set preset_discount_percent = v_percent
    where id = p_id;
  end if;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, before, after)
  values (
    app.actor_id(),
    'catalog.preset_discount.updated',
    v_entity,
    p_id,
    v_before,
    jsonb_build_object('preset_discount_percent', v_percent)
  );

  v_existing := jsonb_build_object(
    'entity', v_entity,
    'id', p_id,
    'preset_discount_percent', v_percent
  );
  perform app.complete_idempotent(
    'set_catalog_preset_discount', p_idempotency_key, v_existing
  );
  return v_existing;
end;
$$;

revoke all on function public.set_catalog_preset_discount(text, uuid, numeric, text)
  from public, anon;
grant execute on function public.set_catalog_preset_discount(text, uuid, numeric, text)
  to authenticated;
