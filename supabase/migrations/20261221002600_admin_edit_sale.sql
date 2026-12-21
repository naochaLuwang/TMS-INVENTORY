-- Admin-only post-sale bill editor RPC.
-- Allows owner / super_admin (admin.roles) to correct sales associate,
-- customer details, notes, and cash/UPI/card payment tenders after checkout,
-- with full audit logging.

create or replace function public.admin_update_sale(
  p_sale_id uuid,
  p_sales_associate_id uuid default null,
  p_customer_name text default null,
  p_customer_phone text default null,
  p_customer_gstin text default null,
  p_notes text default null,
  p_tenders jsonb default null,
  p_reason text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_sale public.sales%rowtype;
  v_assoc_name text;
  v_has_returns boolean;
  v_loyalty_paid numeric(14, 2) := 0;
  v_new_tender_paid numeric(14, 2) := 0;
  v_paid_total numeric(14, 2);
  v_due_total numeric(14, 2);
  v_t record;
  v_before jsonb;
  v_after jsonb;
begin
  if not app.has_permission('admin.roles') then
    raise exception 'FORBIDDEN: admin.roles required' using errcode = 'P0001';
  end if;

  if p_reason is null or length(trim(p_reason)) < 3 then
    raise exception 'VALIDATION_FAILED: Edit reason is required (min 3 characters).' using errcode = 'P0001';
  end if;

  select * into v_sale
  from public.sales
  where id = p_sale_id
  for update;

  if not found then
    raise exception 'NOT_FOUND: Sale not found.' using errcode = 'P0001';
  end if;

  if p_sales_associate_id is not null then
    select name into v_assoc_name
    from public.pos_sales_associates
    where id = p_sales_associate_id
      and location_id = v_sale.location_id;

    if v_assoc_name is null then
      raise exception 'VALIDATION_FAILED: Sales associate not found at this branch.' using errcode = 'P0001';
    end if;
  else
    v_assoc_name := null;
  end if;

  v_before := jsonb_build_object(
    'sales_associate_id', v_sale.sales_associate_id,
    'sales_associate_name', v_sale.sales_associate_name,
    'customer_name', v_sale.customer_name,
    'customer_phone', v_sale.customer_phone,
    'customer_gstin', v_sale.customer_gstin,
    'notes', v_sale.notes,
    'paid_total', v_sale.paid_total,
    'due_total', v_sale.due_total
  );

  update public.sales
  set sales_associate_id = p_sales_associate_id,
      sales_associate_name = v_assoc_name,
      customer_name = nullif(trim(coalesce(p_customer_name, '')), ''),
      customer_phone = nullif(trim(coalesce(p_customer_phone, '')), ''),
      customer_gstin = nullif(upper(trim(coalesce(p_customer_gstin, ''))), ''),
      notes = nullif(trim(coalesce(p_notes, '')), '')
  where id = p_sale_id;

  if p_tenders is not null then
    if v_sale.status <> 'completed' then
      raise exception 'VALIDATION_FAILED: Cannot edit tenders on a voided sale.' using errcode = 'P0001';
    end if;

    select exists (
      select 1 from public.sales_returns where sale_id = p_sale_id
    ) into v_has_returns;

    if v_has_returns then
      raise exception 'VALIDATION_FAILED: Cannot edit tenders after a return has been processed.' using errcode = 'P0001';
    end if;

    select coalesce(sum(amount), 0) into v_loyalty_paid
    from public.sale_tenders
    where sale_id = p_sale_id
      and method in ('mwallet', 'mcoins');

    delete from public.sale_tenders
    where sale_id = p_sale_id
      and method in ('cash', 'upi', 'card');

    for v_t in
      select
        lower(trim(x.method)) as method,
        round(coalesce(x.amount, 0)::numeric, 2) as amount,
        nullif(trim(coalesce(x.reference, '')), '') as reference
      from jsonb_to_recordset(p_tenders) as x(
        method text,
        amount numeric,
        reference text
      )
    loop
      if v_t.method not in ('cash', 'upi', 'card') then
        raise exception 'VALIDATION_FAILED: Only cash, upi, or card tenders can be edited here.' using errcode = 'P0001';
      end if;
      if v_t.amount <= 0 then
        continue;
      end if;

      insert into public.sale_tenders (sale_id, method, amount, reference)
      values (p_sale_id, v_t.method, v_t.amount, v_t.reference);

      v_new_tender_paid := v_new_tender_paid + v_t.amount;
    end loop;

    v_paid_total := round(v_loyalty_paid + v_new_tender_paid, 2);
    if v_paid_total > v_sale.grand_total + 0.01 then
      raise exception 'VALIDATION_FAILED: Paid total cannot exceed bill grand total.' using errcode = 'P0001';
    end if;

    v_due_total := greatest(0, round(v_sale.grand_total - v_paid_total, 2));

    update public.sales
    set paid_total = v_paid_total,
        due_total = v_due_total
    where id = p_sale_id;
  end if;

  select jsonb_build_object(
    'sales_associate_id', s.sales_associate_id,
    'sales_associate_name', s.sales_associate_name,
    'customer_name', s.customer_name,
    'customer_phone', s.customer_phone,
    'customer_gstin', s.customer_gstin,
    'notes', s.notes,
    'paid_total', s.paid_total,
    'due_total', s.due_total
  )
  into v_after
  from public.sales s
  where s.id = p_sale_id;

  insert into public.audit_logs (
    actor_id, action, entity_type, entity_id, before, after, reason
  )
  values (
    app.actor_id(),
    'sale.admin_updated',
    'sale',
    p_sale_id,
    v_before,
    v_after,
    trim(p_reason)
  );

  return jsonb_build_object('ok', true, 'sale_id', p_sale_id);
end;
$$;

revoke all on function public.admin_update_sale(
  uuid, uuid, text, text, text, text, jsonb, text
) from public, anon, authenticated;

grant execute on function public.admin_update_sale(
  uuid, uuid, text, text, text, text, jsonb, text
) to authenticated;
