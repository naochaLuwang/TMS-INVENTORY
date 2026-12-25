-- POS coupon codes created by Admin and applied at billing (with atomic usage
-- tracking, date/location/min-bill/max-discount/max-uses enforcement).

create table if not exists public.pos_coupons (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  description text null,
  discount_type text not null check (discount_type in ('percent', 'amount')),
  discount_value numeric(14, 2) not null check (discount_value > 0),
  min_bill_amount numeric(14, 2) not null default 0 check (min_bill_amount >= 0),
  max_discount_amount numeric(14, 2) null check (max_discount_amount is null or max_discount_amount >= 0),
  location_id uuid null references public.locations(id),
  starts_at date null,
  ends_at date null,
  max_uses integer null check (max_uses is null or max_uses > 0),
  used_count integer not null default 0 check (used_count >= 0),
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists pos_coupons_code_upper_idx
  on public.pos_coupons (upper(btrim(code)));

alter table public.sales
  add column if not exists coupon_id uuid null references public.pos_coupons(id),
  add column if not exists coupon_code text null;

alter table public.pos_coupons enable row level security;

drop policy if exists pos_coupons_select on public.pos_coupons;
create policy pos_coupons_select on public.pos_coupons
  for select to authenticated
  using (
    app.is_active_user()
    and (
      app.has_permission('admin.roles')
      or (
        (app.has_permission('pos.sell') or app.has_permission('pos.read'))
        and (location_id is null or app.has_location_access(location_id))
      )
    )
  );

create or replace function public.admin_create_pos_coupon(
  p_code text,
  p_description text default null,
  p_discount_type text default 'percent',
  p_discount_value numeric default 0,
  p_min_bill_amount numeric default 0,
  p_max_discount_amount numeric default null,
  p_location_id uuid default null,
  p_starts_at date default null,
  p_ends_at date default null,
  p_max_uses integer default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text := upper(nullif(btrim(coalesce(p_code, '')), ''));
  v_desc text := nullif(btrim(coalesce(p_description, '')), '');
  v_value numeric(14, 2) := round(coalesce(p_discount_value, 0), 2);
  v_min numeric(14, 2) := round(coalesce(p_min_bill_amount, 0), 2);
  v_max numeric(14, 2) := case when p_max_discount_amount is null then null else round(p_max_discount_amount, 2) end;
  v_id uuid;
begin
  if not app.is_active_user() or not app.has_permission('admin.roles') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_code is null or length(v_code) > 40 or v_code !~ '^[A-Z0-9_-]+$' then
    raise exception 'VALIDATION_FAILED: code must be 1-40 uppercase letters, numbers, _ or -'
      using errcode = 'P0001';
  end if;
  if p_discount_type not in ('percent', 'amount') then
    raise exception 'VALIDATION_FAILED: invalid discount type' using errcode = 'P0001';
  end if;
  if v_value <= 0 or (p_discount_type = 'percent' and v_value > 100) then
    raise exception 'VALIDATION_FAILED: invalid discount value' using errcode = 'P0001';
  end if;
  if v_min < 0 or (v_max is not null and v_max < 0) then
    raise exception 'VALIDATION_FAILED: amounts cannot be negative' using errcode = 'P0001';
  end if;
  if p_starts_at is not null and p_ends_at is not null and p_starts_at > p_ends_at then
    raise exception 'VALIDATION_FAILED: start date cannot be after end date' using errcode = 'P0001';
  end if;
  if p_max_uses is not null and p_max_uses <= 0 then
    raise exception 'VALIDATION_FAILED: max uses must be positive' using errcode = 'P0001';
  end if;
  if p_location_id is not null then
    perform 1 from public.locations where id = p_location_id and is_active = true and not is_system;
    if not found then
      raise exception 'NOT_FOUND: location' using errcode = 'P0001';
    end if;
  end if;

  insert into public.pos_coupons (
    code, description, discount_type, discount_value, min_bill_amount,
    max_discount_amount, location_id, starts_at, ends_at, max_uses
  )
  values (
    v_code, v_desc, p_discount_type, v_value, v_min,
    v_max, p_location_id, p_starts_at, p_ends_at, p_max_uses
  )
  returning id into v_id;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after)
  values (
    app.actor_id(), 'pos.coupon.created', 'pos_coupon', v_id,
    jsonb_build_object('code', v_code, 'discount_type', p_discount_type, 'discount_value', v_value)
  );

  return jsonb_build_object('id', v_id, 'code', v_code);
exception
  when unique_violation then
    raise exception 'CONFLICT: coupon code already exists' using errcode = 'P0001';
end;
$$;

create or replace function public.admin_update_pos_coupon(
  p_id uuid,
  p_code text,
  p_description text default null,
  p_discount_type text default 'percent',
  p_discount_value numeric default 0,
  p_min_bill_amount numeric default 0,
  p_max_discount_amount numeric default null,
  p_location_id uuid default null,
  p_starts_at date default null,
  p_ends_at date default null,
  p_max_uses integer default null,
  p_is_active boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text := upper(nullif(btrim(coalesce(p_code, '')), ''));
  v_desc text := nullif(btrim(coalesce(p_description, '')), '');
  v_value numeric(14, 2) := round(coalesce(p_discount_value, 0), 2);
  v_min numeric(14, 2) := round(coalesce(p_min_bill_amount, 0), 2);
  v_max numeric(14, 2) := case when p_max_discount_amount is null then null else round(p_max_discount_amount, 2) end;
begin
  if not app.is_active_user() or not app.has_permission('admin.roles') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if p_id is null then
    raise exception 'VALIDATION_FAILED: coupon required' using errcode = 'P0001';
  end if;
  if v_code is null or length(v_code) > 40 or v_code !~ '^[A-Z0-9_-]+$' then
    raise exception 'VALIDATION_FAILED: code must be 1-40 uppercase letters, numbers, _ or -'
      using errcode = 'P0001';
  end if;
  if p_discount_type not in ('percent', 'amount') then
    raise exception 'VALIDATION_FAILED: invalid discount type' using errcode = 'P0001';
  end if;
  if v_value <= 0 or (p_discount_type = 'percent' and v_value > 100) then
    raise exception 'VALIDATION_FAILED: invalid discount value' using errcode = 'P0001';
  end if;
  if v_min < 0 or (v_max is not null and v_max < 0) then
    raise exception 'VALIDATION_FAILED: amounts cannot be negative' using errcode = 'P0001';
  end if;
  if p_starts_at is not null and p_ends_at is not null and p_starts_at > p_ends_at then
    raise exception 'VALIDATION_FAILED: start date cannot be after end date' using errcode = 'P0001';
  end if;
  if p_max_uses is not null and p_max_uses <= 0 then
    raise exception 'VALIDATION_FAILED: max uses must be positive' using errcode = 'P0001';
  end if;
  if p_location_id is not null then
    perform 1 from public.locations where id = p_location_id and is_active = true and not is_system;
    if not found then
      raise exception 'NOT_FOUND: location' using errcode = 'P0001';
    end if;
  end if;

  update public.pos_coupons
  set code = v_code,
      description = v_desc,
      discount_type = p_discount_type,
      discount_value = v_value,
      min_bill_amount = v_min,
      max_discount_amount = v_max,
      location_id = p_location_id,
      starts_at = p_starts_at,
      ends_at = p_ends_at,
      max_uses = p_max_uses,
      is_active = coalesce(p_is_active, true),
      updated_at = now()
  where id = p_id;
  if not found then
    raise exception 'NOT_FOUND: coupon' using errcode = 'P0001';
  end if;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after)
  values (
    app.actor_id(), 'pos.coupon.updated', 'pos_coupon', p_id,
    jsonb_build_object('code', v_code, 'is_active', coalesce(p_is_active, true))
  );

  return jsonb_build_object('id', p_id, 'code', v_code);
exception
  when unique_violation then
    raise exception 'CONFLICT: coupon code already exists' using errcode = 'P0001';
end;
$$;

create or replace function public.validate_pos_coupon(
  p_location_id uuid,
  p_code text,
  p_subtotal numeric
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
  v_code text := upper(nullif(btrim(coalesce(p_code, '')), ''));
  v_subtotal numeric(14, 2) := round(coalesce(p_subtotal, 0), 2);
  v_coupon public.pos_coupons%rowtype;
  v_discount numeric(14, 2) := 0;
begin
  perform app.assert_stock_permission('pos.sell', p_location_id);

  if v_code is null then
    raise exception 'VALIDATION_FAILED: enter a coupon code' using errcode = 'P0001';
  end if;

  select * into v_coupon
  from public.pos_coupons
  where upper(btrim(code)) = v_code;

  if not found or not v_coupon.is_active then
    raise exception 'NOT_FOUND: coupon % is invalid or inactive', v_code
      using errcode = 'P0001';
  end if;
  if v_coupon.location_id is not null and v_coupon.location_id <> p_location_id then
    raise exception 'VALIDATION_FAILED: coupon % is not valid at this branch', v_code
      using errcode = 'P0001';
  end if;
  if v_coupon.starts_at is not null and v_today < v_coupon.starts_at then
    raise exception 'VALIDATION_FAILED: coupon % starts on %', v_code, v_coupon.starts_at
      using errcode = 'P0001';
  end if;
  if v_coupon.ends_at is not null and v_today > v_coupon.ends_at then
    raise exception 'VALIDATION_FAILED: coupon % expired on %', v_code, v_coupon.ends_at
      using errcode = 'P0001';
  end if;
  if v_coupon.max_uses is not null and v_coupon.used_count >= v_coupon.max_uses then
    raise exception 'VALIDATION_FAILED: coupon % has reached its usage limit', v_code
      using errcode = 'P0001';
  end if;
  if v_subtotal < v_coupon.min_bill_amount then
    raise exception 'VALIDATION_FAILED: minimum bill of % required for coupon %',
      v_coupon.min_bill_amount, v_code using errcode = 'P0001';
  end if;

  if v_coupon.discount_type = 'percent' then
    v_discount := round(v_subtotal * v_coupon.discount_value / 100, 2);
  else
    v_discount := v_coupon.discount_value;
  end if;
  if v_coupon.max_discount_amount is not null then
    v_discount := least(v_discount, v_coupon.max_discount_amount);
  end if;
  v_discount := least(v_discount, v_subtotal);

  return jsonb_build_object(
    'id', v_coupon.id,
    'code', v_coupon.code,
    'description', v_coupon.description,
    'discount_type', v_coupon.discount_type,
    'discount_value', v_coupon.discount_value,
    'min_bill_amount', v_coupon.min_bill_amount,
    'max_discount_amount', v_coupon.max_discount_amount,
    'discount_amount', v_discount
  );
end;
$$;

drop function if exists public.pos_complete_sale_with_customer(
  text, jsonb, jsonb, uuid, text, text, text, text, text, uuid, text, numeric, numeric, text
);
drop function if exists public.complete_sale_with_customer(
  uuid, jsonb, jsonb, uuid, text, text, text, text, text, uuid, text, numeric, numeric, text
);
drop function if exists public.complete_sale(
  uuid, jsonb, jsonb, text, text, text, text, text, uuid, text, numeric, numeric, text
);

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

    v_discount := round(coalesce(v_line.discount, 0), 2);
    if v_discount > 0 and not app.has_permission('pos.discount') then
      raise exception 'FORBIDDEN' using errcode = 'P0001';
    end if;

    v_gross := round(v_line.qty * v_price, 2);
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

  v_sale_no := app.next_doc_no('INV', p_location_id);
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

create or replace function public.complete_sale_with_customer(
  p_location_id uuid,
  p_lines jsonb,
  p_tenders jsonb,
  p_customer_id uuid,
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
  v_input_name text := nullif(btrim(coalesce(p_customer_name, '')), '');
  v_input_phone text := nullif(btrim(coalesce(p_customer_phone, '')), '');
  v_input_gstin text := nullif(btrim(coalesce(p_customer_gstin, '')), '');
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_coupon_code text := upper(nullif(btrim(coalesce(p_coupon_code, '')), ''));
  v_name text;
  v_phone text;
  v_gstin text;
  v_customer public.customers%rowtype;
  v_customer_id uuid;
  v_sale jsonb;
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required'
      using errcode = 'P0001';
  end if;

  perform app.assert_stock_permission('pos.sell', p_location_id);

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'complete_sale_with_customer', p_idempotency_key,
    jsonb_build_object(
      'location_id', p_location_id,
      'lines', p_lines,
      'tenders', coalesce(p_tenders, '[]'::jsonb),
      'customer_id', p_customer_id,
      'customer_name', v_input_name,
      'customer_phone', v_input_phone,
      'customer_gstin', v_input_gstin,
      'notes', v_notes,
      'sales_associate_id', p_sales_associate_id,
      'bill_discount_type', coalesce(nullif(btrim(coalesce(p_bill_discount_type, '')), ''), 'none'),
      'bill_discount_value', round(coalesce(p_bill_discount_value, 0), 2),
      'extra_charge_amount', round(coalesce(p_extra_charge_amount, 0), 2),
      'extra_charge_label', nullif(btrim(coalesce(p_extra_charge_label, '')), ''),
      'coupon_code', v_coupon_code
    )
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  if p_customer_id is not null then
    select * into v_customer
    from public.customers
    where id = p_customer_id;
    if not found then
      raise exception 'NOT_FOUND: customer' using errcode = 'P0001';
    end if;
    v_customer_id := v_customer.id;
    v_name := v_customer.name;
    v_phone := v_customer.phone;
    v_gstin := v_customer.gstin;
  else
    v_name := v_input_name;
    v_phone := v_input_phone;
    v_gstin := v_input_gstin;
    if v_name is null and (v_phone is not null or v_gstin is not null) then
      raise exception 'VALIDATION_FAILED: customer name is required to save this customer'
        using errcode = 'P0001';
    end if;
    if v_name is not null and v_phone is not null then
      select * into v_customer
      from public.customers
      where phone = v_phone
      limit 1;
      if found then
        raise exception 'CONFLICT: customer with this phone already exists; search and select them'
          using errcode = 'P0001';
      end if;
    end if;
  end if;

  v_sale := public.complete_sale(
    p_location_id, p_lines, p_tenders,
    v_name, v_phone, v_gstin, v_notes,
    p_idempotency_key || ':sale',
    p_sales_associate_id,
    p_bill_discount_type,
    p_bill_discount_value,
    p_extra_charge_amount,
    p_extra_charge_label,
    v_coupon_code
  );

  if v_customer_id is null and v_name is not null then
    begin
      insert into public.customers (location_id, name, phone, gstin, created_by)
      values (p_location_id, v_name, v_phone, v_gstin, app.actor_id())
      returning * into v_customer;
    exception when unique_violation then
      raise exception 'CONFLICT: customer with this phone already exists; search and select them'
        using errcode = 'P0001';
    end;
    v_customer_id := v_customer.id;

    insert into public.audit_logs (actor_id, action, entity_type, entity_id, after)
    values (
      app.actor_id(), 'pos.customer.created', 'customer', v_customer_id,
      jsonb_build_object(
        'location_id', p_location_id,
        'name', v_name,
        'phone', v_phone,
        'gstin', v_gstin
      )
    );
  end if;

  if v_customer_id is not null then
    update public.sales
    set customer_id = v_customer_id
    where id = (v_sale ->> 'sale_id')::uuid;
  end if;

  v_existing := v_sale || jsonb_build_object('customer_id', v_customer_id);
  perform app.complete_idempotent(
    'complete_sale_with_customer', p_idempotency_key, v_existing
  );
  return v_existing;
end;
$$;

create or replace function public.pos_complete_sale_with_customer(
  p_station_session_token text,
  p_lines jsonb,
  p_tenders jsonb,
  p_customer_id uuid,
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
  v_station public.pos_stations%rowtype;
  v_state text;
  v_existing jsonb;
  v_input_name text := nullif(btrim(coalesce(p_customer_name, '')), '');
  v_input_phone text := nullif(btrim(coalesce(p_customer_phone, '')), '');
  v_input_gstin text := nullif(btrim(coalesce(p_customer_gstin, '')), '');
  v_notes text := nullif(btrim(coalesce(p_notes, '')), '');
  v_coupon_code text := upper(nullif(btrim(coalesce(p_coupon_code, '')), ''));
  v_inner_key text;
  v_sale jsonb;
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;

  v_station := app.pos_station_session(p_station_session_token);
  perform app.assert_stock_permission('pos.sell', v_station.location_id);

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'pos_complete_sale_with_customer', p_idempotency_key,
    jsonb_build_object(
      'station_id', v_station.id,
      'location_id', v_station.location_id,
      'lines', p_lines,
      'tenders', coalesce(p_tenders, '[]'::jsonb),
      'customer_id', p_customer_id,
      'customer_name', v_input_name,
      'customer_phone', v_input_phone,
      'customer_gstin', v_input_gstin,
      'notes', v_notes,
      'sales_associate_id', p_sales_associate_id,
      'bill_discount_type', coalesce(nullif(btrim(coalesce(p_bill_discount_type, '')), ''), 'none'),
      'bill_discount_value', round(coalesce(p_bill_discount_value, 0), 2),
      'extra_charge_amount', round(coalesce(p_extra_charge_amount, 0), 2),
      'extra_charge_label', nullif(btrim(coalesce(p_extra_charge_label, '')), ''),
      'coupon_code', v_coupon_code
    )
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  v_inner_key := p_idempotency_key || ':' || v_station.id::text;
  v_sale := public.complete_sale_with_customer(
    v_station.location_id,
    p_lines,
    p_tenders,
    p_customer_id,
    p_customer_name,
    p_customer_phone,
    p_customer_gstin,
    p_notes,
    v_inner_key,
    p_sales_associate_id,
    p_bill_discount_type,
    p_bill_discount_value,
    p_extra_charge_amount,
    p_extra_charge_label,
    v_coupon_code
  );

  update public.sales
  set station_id = v_station.id
  where id = (v_sale ->> 'sale_id')::uuid;

  v_existing := v_sale || jsonb_build_object('station_id', v_station.id);
  perform app.complete_idempotent(
    'pos_complete_sale_with_customer', p_idempotency_key, v_existing
  );
  return v_existing;
end;
$$;

revoke all on function public.admin_create_pos_coupon(text, text, text, numeric, numeric, numeric, uuid, date, date, integer)
  from public, anon, authenticated;
revoke all on function public.admin_update_pos_coupon(uuid, text, text, text, numeric, numeric, numeric, uuid, date, date, integer, boolean)
  from public, anon, authenticated;
revoke all on function public.validate_pos_coupon(uuid, text, numeric)
  from public, anon, authenticated;
revoke all on function public.complete_sale(
  uuid, jsonb, jsonb, text, text, text, text, text, uuid, text, numeric, numeric, text, text
) from public, anon, authenticated;
revoke all on function public.complete_sale_with_customer(
  uuid, jsonb, jsonb, uuid, text, text, text, text, text, uuid, text, numeric, numeric, text, text
) from public, anon, authenticated;
revoke all on function public.pos_complete_sale_with_customer(
  text, jsonb, jsonb, uuid, text, text, text, text, text, uuid, text, numeric, numeric, text, text
) from public, anon, authenticated;

grant execute on function public.admin_create_pos_coupon(text, text, text, numeric, numeric, numeric, uuid, date, date, integer)
  to authenticated;
grant execute on function public.admin_update_pos_coupon(uuid, text, text, text, numeric, numeric, numeric, uuid, date, date, integer, boolean)
  to authenticated;
grant execute on function public.validate_pos_coupon(uuid, text, numeric)
  to authenticated;
grant execute on function public.pos_complete_sale_with_customer(
  text, jsonb, jsonb, uuid, text, text, text, text, text, uuid, text, numeric, numeric, text, text
) to authenticated;
