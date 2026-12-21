-- Direct purchase invoices reuse the goods receipt posting engine.
--
-- A direct invoice is a goods receipt with source = 'direct_invoice' and no PO.
-- Draft creation moves no stock; posting uses the same atomic receipt RPC,
-- ledger, moving-average update, price history, audit and idempotency path.

alter table public.goods_receipts
  add column source text not null default 'po_receipt';

alter table public.goods_receipts
  alter column po_id drop not null;

alter table public.goods_receipt_items
  alter column po_item_id drop not null;

alter table public.purchase_returns
  alter column po_id drop not null;

alter table public.purchase_return_items
  alter column batch_id drop not null;

alter table public.goods_receipts
  add constraint goods_receipts_source_check
    check (source in ('po_receipt', 'direct_invoice')),
  add constraint goods_receipts_source_po_check
    check (
      (source = 'po_receipt' and po_id is not null)
      or (source = 'direct_invoice' and po_id is null)
    ),
  add constraint goods_receipts_direct_invoice_fields_check
    check (
      source <> 'direct_invoice'
      or (
        supplier_invoice_no is not null
        and length(btrim(supplier_invoice_no)) > 0
        and supplier_invoice_date is not null
      )
    );

create unique index goods_receipts_direct_invoice_no_idx
  on public.goods_receipts (
    supplier_id,
    lower(btrim(supplier_invoice_no))
  )
  where source = 'direct_invoice' and status <> 'cancelled';

create index idx_grn_source on public.goods_receipts (source);

-- Direct invoices are written only through the RPCs. Existing PO receipt table
-- writes remain available for the legacy procurement flow.
drop policy grns_insert on public.goods_receipts;
create policy grns_insert on public.goods_receipts
  for insert to authenticated
  with check (
    app.has_permission('procurement.write')
    and app.has_location_access(location_id)
    and source = 'po_receipt'
  );

drop policy grns_update on public.goods_receipts;
create policy grns_update on public.goods_receipts
  for update to authenticated
  using (
    app.has_permission('procurement.write')
    and app.has_location_access(location_id)
    and source = 'po_receipt'
  )
  with check (
    app.has_permission('procurement.write')
    and app.has_location_access(location_id)
    and source = 'po_receipt'
  );

drop policy grn_items_write on public.goods_receipt_items;
create policy grn_items_write on public.goods_receipt_items
  for all to authenticated
  using (
    app.has_permission('procurement.write')
    and exists (
      select 1 from public.goods_receipts g
      where g.id = grn_id
        and g.source = 'po_receipt'
        and app.has_location_access(g.location_id)
    )
  )
  with check (
    app.has_permission('procurement.write')
    and exists (
      select 1 from public.goods_receipts g
      where g.id = grn_id
        and g.source = 'po_receipt'
        and app.has_location_access(g.location_id)
    )
  );

create or replace function public.create_goods_receipt(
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
  v_source text;
  v_location_id uuid;
  v_po_id uuid;
  v_supplier_id uuid;
  v_invoice_no text;
  v_invoice_date date;
  v_items jsonb := p_payload -> 'items';
  v_po public.purchase_orders%rowtype;
  v_grn_id uuid;
  v_no text;
  v_line record;
  v_batch_id uuid;
  v_po_item public.purchase_order_items%rowtype;
  v_total integer;
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;

  v_source := coalesce(nullif(btrim(p_payload ->> 'source'), ''), 'po_receipt');
  if v_source not in ('po_receipt', 'direct_invoice') then
    raise exception 'VALIDATION_FAILED: invalid receipt source' using errcode = 'P0001';
  end if;
  if v_items is null or jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) = 0 then
    raise exception 'VALIDATION_FAILED: items required' using errcode = 'P0001';
  end if;

  if v_source = 'po_receipt' then
    v_po_id := nullif(p_payload ->> 'po_id', '')::uuid;
    if v_po_id is null then
      raise exception 'VALIDATION_FAILED: purchase order required' using errcode = 'P0001';
    end if;
    select * into v_po from public.purchase_orders where id = v_po_id for update;
    if not found then
      raise exception 'NOT_FOUND: purchase order' using errcode = 'P0001';
    end if;
    v_location_id := v_po.location_id;
    v_supplier_id := v_po.supplier_id;
    perform app.assert_procurement_permission('procurement.receive', v_location_id);
  else
    v_location_id := nullif(p_payload ->> 'location_id', '')::uuid;
    v_supplier_id := nullif(p_payload ->> 'supplier_id', '')::uuid;
    if v_location_id is null then
      raise exception 'VALIDATION_FAILED: location required' using errcode = 'P0001';
    end if;
    if v_supplier_id is null then
      raise exception 'VALIDATION_FAILED: supplier required' using errcode = 'P0001';
    end if;
    perform app.assert_procurement_permission('procurement.receive', v_location_id);
  end if;

  select state, result into v_state, v_existing
  from app.begin_idempotent('create_goods_receipt', p_idempotency_key, p_payload);
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  if v_source = 'po_receipt' then
    if v_po.status not in ('approved', 'ordered', 'partially_received') then
      raise exception 'INVALID_STATE: purchase order not receivable' using errcode = 'P0001';
    end if;
  else
    perform 1 from public.suppliers where id = v_supplier_id;
    if not found then
      raise exception 'NOT_FOUND: supplier' using errcode = 'P0001';
    end if;

    v_invoice_no := nullif(btrim(p_payload ->> 'supplier_invoice_no'), '');
    if v_invoice_no is null then
      raise exception 'VALIDATION_FAILED: supplier invoice number required' using errcode = 'P0001';
    end if;
    if length(v_invoice_no) > 80 then
      raise exception 'VALIDATION_FAILED: supplier invoice number too long' using errcode = 'P0001';
    end if;
    if nullif(btrim(p_payload ->> 'supplier_invoice_date'), '') is null then
      raise exception 'VALIDATION_FAILED: supplier invoice date required' using errcode = 'P0001';
    end if;
    begin
      v_invoice_date := (p_payload ->> 'supplier_invoice_date')::date;
    exception when others then
      raise exception 'VALIDATION_FAILED: supplier invoice date invalid' using errcode = 'P0001';
    end;

    if exists (
      select 1 from public.goods_receipts
      where source = 'direct_invoice'
        and status <> 'cancelled'
        and supplier_id = v_supplier_id
        and lower(btrim(supplier_invoice_no)) = lower(v_invoice_no)
    ) then
      raise exception 'CONFLICT: supplier invoice % already recorded', v_invoice_no
        using errcode = 'P0001';
    end if;
  end if;

  v_no := app.next_doc_no(case when v_source = 'direct_invoice' then 'PINV' else 'GRN' end);

  begin
    insert into public.goods_receipts (
      grn_no, source, po_id, location_id, supplier_id, receipt_date,
      supplier_invoice_no, supplier_invoice_date, freight_cost, duty_cost,
      other_charges, landed_cost_method, notes
    ) values (
      v_no, v_source, v_po_id, v_location_id, v_supplier_id,
      coalesce(nullif(p_payload ->> 'receipt_date', '')::date,
               (now() at time zone 'Asia/Kolkata')::date),
      case when v_source = 'direct_invoice' then v_invoice_no
           else nullif(btrim(p_payload ->> 'supplier_invoice_no'), '') end,
      case when v_source = 'direct_invoice' then v_invoice_date
           else nullif(p_payload ->> 'supplier_invoice_date', '')::date end,
      coalesce((p_payload ->> 'freight_cost')::numeric, 0),
      coalesce((p_payload ->> 'duty_cost')::numeric, 0),
      coalesce((p_payload ->> 'other_charges')::numeric, 0),
      coalesce(nullif(p_payload ->> 'landed_cost_method', ''), 'by_value'),
      nullif(btrim(p_payload ->> 'notes'), '')
    )
    returning id into v_grn_id;
  exception when unique_violation then
    if v_source = 'direct_invoice' then
      raise exception 'CONFLICT: supplier invoice % already recorded', v_invoice_no
        using errcode = 'P0001';
    end if;
    raise;
  end;

  for v_line in
    select * from jsonb_to_recordset(v_items) as x(
      po_item_id uuid, variant_id uuid, qty integer,
      accepted_qty integer, damaged_qty integer, rejected_qty integer,
      unit_cost numeric, tax_rate numeric, discount numeric,
      batch_id uuid, batch_no text, expiry_date date, manufactured_on date
    )
    order by variant_id
  loop
    if v_line.variant_id is null then
      raise exception 'VALIDATION_FAILED: variant required' using errcode = 'P0001';
    end if;
    if v_line.qty is null or v_line.qty <= 0 then
      raise exception 'VALIDATION_FAILED: qty must be positive' using errcode = 'P0001';
    end if;
    if coalesce(v_line.accepted_qty, 0) < 0
       or coalesce(v_line.damaged_qty, 0) < 0
       or coalesce(v_line.rejected_qty, 0) < 0 then
      raise exception 'VALIDATION_FAILED: quantities cannot be negative' using errcode = 'P0001';
    end if;

    v_total := coalesce(v_line.accepted_qty, 0)
             + coalesce(v_line.damaged_qty, 0)
             + coalesce(v_line.rejected_qty, 0);
    if v_total <> v_line.qty then
      raise exception 'VALIDATION_FAILED: accepted+damaged+rejected must equal qty'
        using errcode = 'P0001';
    end if;

    if v_source = 'po_receipt' then
      select * into v_po_item from public.purchase_order_items
      where id = v_line.po_item_id for update;
      if not found or v_po_item.po_id <> v_po.id then
        raise exception 'NOT_FOUND: purchase order item' using errcode = 'P0001';
      end if;
      if v_po_item.variant_id <> v_line.variant_id then
        raise exception 'VALIDATION_FAILED: variant does not match PO line' using errcode = 'P0001';
      end if;
    else
      v_po_item := null;
      if v_line.unit_cost is null or v_line.unit_cost < 0 then
        raise exception 'VALIDATION_FAILED: unit cost required' using errcode = 'P0001';
      end if;
      if v_line.tax_rate is not null and v_line.tax_rate < 0 then
        raise exception 'VALIDATION_FAILED: tax rate cannot be negative' using errcode = 'P0001';
      end if;
    end if;

    v_batch_id := app.resolve_grn_batch(
      v_line.variant_id, v_line.batch_id, v_line.batch_no,
      v_line.expiry_date, v_line.manufactured_on
    );

    insert into public.goods_receipt_items (
      grn_id, po_item_id, variant_id, batch_id, ordered_qty,
      accepted_qty, damaged_qty, rejected_qty, unit_cost, tax_rate, discount,
      scheme_type, scheme_qty, scheme_value, quality_status, quality_notes
    ) values (
      v_grn_id,
      case when v_source = 'po_receipt' then v_line.po_item_id else null end,
      v_line.variant_id, v_batch_id, v_line.qty,
      coalesce(v_line.accepted_qty, 0), coalesce(v_line.damaged_qty, 0),
      coalesce(v_line.rejected_qty, 0),
      case when v_source = 'direct_invoice' then v_line.unit_cost
           else coalesce(v_line.unit_cost, v_po_item.unit_cost) end,
      case when v_source = 'direct_invoice' then coalesce(v_line.tax_rate, 0)
           else coalesce(v_line.tax_rate, v_po_item.tax_rate) end,
      case when v_source = 'direct_invoice' then coalesce(v_line.discount, 0)
           else coalesce(v_line.discount, v_po_item.discount) end,
      case when v_source = 'direct_invoice' then 'none'
           else v_po_item.scheme_type end,
      case when v_source = 'direct_invoice' then 0 else v_po_item.scheme_qty end,
      case when v_source = 'direct_invoice' then 0 else v_po_item.scheme_value end,
      'pending', null
    );
  end loop;

  if v_source = 'direct_invoice' then
    insert into public.audit_logs (actor_id, action, entity_type, entity_id, after)
    values (
      app.actor_id(), 'purchase_invoice.created', 'purchase_invoice', v_grn_id,
      jsonb_build_object(
        'invoice_no', v_no,
        'supplier_invoice_no', v_invoice_no,
        'supplier_invoice_date', v_invoice_date,
        'supplier_id', v_supplier_id,
        'location_id', v_location_id
      )
    );
  else
    insert into public.audit_logs (actor_id, action, entity_type, entity_id, after)
    values (
      app.actor_id(), 'goods_receipt.created', 'goods_receipt', v_grn_id,
      jsonb_build_object('grn_no', v_no, 'po_id', v_po.id)
    );
  end if;

  v_existing := jsonb_build_object('grn_id', v_grn_id, 'grn_no', v_no);
  perform app.complete_idempotent('create_goods_receipt', p_idempotency_key, v_existing);
  return v_existing;
end;
$$;

create or replace function public.post_goods_receipt(
  p_grn_id uuid,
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
  v_grn public.goods_receipts%rowtype;
  v_po public.purchase_orders%rowtype;
  v_line record;
  v_po_item public.purchase_order_items%rowtype;
  v_group uuid := gen_random_uuid();
  v_charges numeric;
  v_total_value numeric;
  v_total_accepted numeric;
  v_share numeric;
  v_landed_unit numeric;
  v_lines integer := 0;
  v_all_received boolean;
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;

  select * into v_grn from public.goods_receipts where id = p_grn_id for update;
  if not found then
    raise exception 'NOT_FOUND: goods receipt' using errcode = 'P0001';
  end if;

  perform app.assert_procurement_permission('procurement.receive', v_grn.location_id);

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'post_goods_receipt', p_idempotency_key, jsonb_build_object('grn_id', p_grn_id)
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  if v_grn.status <> 'draft' then
    raise exception 'INVALID_TRANSITION: goods receipt not draft' using errcode = 'P0001';
  end if;

  if v_grn.source = 'po_receipt' then
    select * into v_po from public.purchase_orders where id = v_grn.po_id for update;
    if not found then
      raise exception 'NOT_FOUND: purchase order' using errcode = 'P0001';
    end if;

    -- Validate over-receipt and totals up front (locked counters).
    for v_line in
      select * from public.goods_receipt_items
      where grn_id = p_grn_id order by variant_id, batch_id nulls first
    loop
      select * into v_po_item from public.purchase_order_items
      where id = v_line.po_item_id for update;
      if not found then
        raise exception 'NOT_FOUND: purchase order item' using errcode = 'P0001';
      end if;
      if v_po_item.received_qty + v_line.ordered_qty > v_po_item.ordered_qty then
        raise exception 'OVERRECEIPT: ordered % already received % receiving %',
          v_po_item.ordered_qty, v_po_item.received_qty, v_line.ordered_qty
          using errcode = 'P0001';
      end if;
    end loop;
  end if;

  select coalesce(sum(accepted_qty * unit_cost), 0),
         coalesce(sum(accepted_qty), 0)
  into v_total_value, v_total_accepted
  from public.goods_receipt_items where grn_id = p_grn_id and accepted_qty > 0;

  v_charges := coalesce(v_grn.freight_cost, 0) + coalesce(v_grn.duty_cost, 0)
             + coalesce(v_grn.other_charges, 0);

  for v_line in
    select * from public.goods_receipt_items
    where grn_id = p_grn_id order by variant_id, batch_id nulls first
  loop
    v_share := 0;
    if v_charges > 0 and v_line.accepted_qty > 0 then
      if v_grn.landed_cost_method = 'by_qty' and v_total_accepted > 0 then
        v_share := round(v_charges * v_line.accepted_qty / v_total_accepted, 4);
      elsif v_total_value > 0 then
        v_share := round(v_charges * (v_line.accepted_qty * v_line.unit_cost) / v_total_value, 4);
      end if;
    end if;
    v_landed_unit := round(
      v_line.unit_cost + case when v_line.accepted_qty > 0
        then v_share / v_line.accepted_qty else 0 end, 4);

    if v_line.accepted_qty > 0 then
      perform app.apply_balance_delta(
        v_line.variant_id, v_grn.location_id, v_line.batch_id, null, 'sellable',
        v_line.accepted_qty, v_landed_unit, 'purchase_receipt', v_group,
        'goods_receipt', v_grn.id, v_grn.grn_no, null
      );
    end if;

    if v_line.damaged_qty > 0 then
      perform app.apply_balance_delta(
        v_line.variant_id, v_grn.location_id, v_line.batch_id, null, 'damaged',
        v_line.damaged_qty, v_landed_unit, 'purchase_receipt', v_group,
        'goods_receipt', v_grn.id, v_grn.grn_no, 'Damaged on receipt'
      );
    end if;

    update public.goods_receipt_items
    set landed_cost_share = v_share,
        quality_status = case
          when rejected_qty = ordered_qty then 'rejected'
          when accepted_qty = 0 and damaged_qty > 0 then 'quarantined'
          else 'accepted' end
    where id = v_line.id;

    if v_grn.source = 'po_receipt' then
      update public.purchase_order_items
      set received_qty = received_qty + v_line.ordered_qty,
          accepted_qty = accepted_qty + v_line.accepted_qty,
          damaged_qty = damaged_qty + v_line.damaged_qty,
          rejected_qty = rejected_qty + v_line.rejected_qty
      where id = v_line.po_item_id;
    end if;

    if v_line.accepted_qty > 0 then
      insert into public.price_history (
        variant_id, supplier_id, grn_id, unit_cost, landed_cost, effective_date
      ) values (
        v_line.variant_id, v_grn.supplier_id, v_grn.id, v_line.unit_cost,
        v_landed_unit, v_grn.receipt_date
      );
    end if;

    v_lines := v_lines + 1;
  end loop;

  if v_grn.source = 'po_receipt' then
    -- PO status: received when every line fully received.
    select bool_and(received_qty >= ordered_qty) into v_all_received
    from public.purchase_order_items where po_id = v_po.id;

    update public.purchase_orders
    set status = case when v_all_received then 'received'::public.purchase_order_status
                      else 'partially_received'::public.purchase_order_status end
    where id = v_po.id;

    insert into public.purchase_order_events (po_id, event_type, from_status, to_status, actor_id, notes)
    values (
      v_po.id, 'received', v_po.status,
      case when v_all_received then 'received'::public.purchase_order_status
           else 'partially_received'::public.purchase_order_status end,
      app.actor_id(), v_grn.grn_no
    );
  end if;

  update public.goods_receipts
  set status = 'posted', posted_at = now(), posted_by = app.actor_id()
  where id = p_grn_id;

  if v_grn.source = 'direct_invoice' then
    insert into public.audit_logs (actor_id, action, entity_type, entity_id, after)
    values (
      app.actor_id(), 'purchase_invoice.posted', 'purchase_invoice', p_grn_id,
      jsonb_build_object(
        'invoice_no', v_grn.grn_no,
        'supplier_invoice_no', v_grn.supplier_invoice_no,
        'supplier_id', v_grn.supplier_id,
        'location_id', v_grn.location_id,
        'line_count', v_lines,
        'movement_group_id', v_group,
        'landed_charges', v_charges
      )
    );
  else
    insert into public.audit_logs (actor_id, action, entity_type, entity_id, after)
    values (
      app.actor_id(), 'goods_receipt.posted', 'goods_receipt', p_grn_id,
      jsonb_build_object(
        'grn_no', v_grn.grn_no, 'po_id', v_po.id, 'line_count', v_lines,
        'movement_group_id', v_group, 'landed_charges', v_charges
      )
    );
  end if;

  v_existing := jsonb_build_object(
    'grn_id', p_grn_id, 'movement_group_id', v_group, 'line_count', v_lines
  );
  perform app.complete_idempotent('post_goods_receipt', p_idempotency_key, v_existing);
  return v_existing;
end;
$$;

create or replace function public.create_purchase_return(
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
  v_grn_id uuid := (p_payload ->> 'grn_id')::uuid;
  v_items jsonb := p_payload -> 'items';
  v_grn public.goods_receipts%rowtype;
  v_return_id uuid;
  v_no text;
  v_line record;
  v_grn_item public.goods_receipt_items%rowtype;
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;
  if v_items is null or jsonb_typeof(v_items) <> 'array' or jsonb_array_length(v_items) = 0 then
    raise exception 'VALIDATION_FAILED: items required' using errcode = 'P0001';
  end if;
  if p_payload ->> 'reason' is null or length(btrim(p_payload ->> 'reason')) = 0 then
    raise exception 'VALIDATION_FAILED: reason required' using errcode = 'P0001';
  end if;

  select * into v_grn from public.goods_receipts where id = v_grn_id;
  if not found then
    raise exception 'NOT_FOUND: goods receipt' using errcode = 'P0001';
  end if;

  perform app.assert_procurement_permission('procurement.return', v_grn.location_id);

  select state, result into v_state, v_existing
  from app.begin_idempotent('create_purchase_return', p_idempotency_key, p_payload);
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  if v_grn.status <> 'posted' then
    raise exception 'INVALID_STATE: goods receipt not posted' using errcode = 'P0001';
  end if;

  v_no := app.next_doc_no('PRET');
  insert into public.purchase_returns (
    return_no, grn_id, po_id, supplier_id, location_id, return_date, reason, notes
  ) values (
    v_no, v_grn.id, v_grn.po_id, v_grn.supplier_id, v_grn.location_id,
    coalesce(nullif(p_payload ->> 'return_date', '')::date,
             (now() at time zone 'Asia/Kolkata')::date),
    p_payload ->> 'reason', nullif(p_payload ->> 'notes', '')
  )
  returning id into v_return_id;

  for v_line in
    select * from jsonb_to_recordset(v_items) as x(
      grn_item_id uuid, return_qty integer, unit_cost numeric, reason text
    )
  loop
    if v_line.return_qty is null or v_line.return_qty <= 0 then
      raise exception 'VALIDATION_FAILED: return_qty must be positive' using errcode = 'P0001';
    end if;
    select * into v_grn_item from public.goods_receipt_items
    where id = v_line.grn_item_id for update;
    if not found or v_grn_item.grn_id <> v_grn.id then
      raise exception 'NOT_FOUND: goods receipt item' using errcode = 'P0001';
    end if;
    insert into public.purchase_return_items (
      return_id, grn_item_id, variant_id, batch_id, return_qty, unit_cost, reason
    ) values (
      v_return_id, v_grn_item.id, v_grn_item.variant_id, v_grn_item.batch_id,
      v_line.return_qty, coalesce(v_line.unit_cost, v_grn_item.unit_cost), v_line.reason
    );
  end loop;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after)
  values (
    app.actor_id(), 'purchase_return.created', 'purchase_return', v_return_id,
    jsonb_build_object('return_no', v_no, 'grn_id', v_grn.id)
  );

  v_existing := jsonb_build_object('return_id', v_return_id, 'return_no', v_no);
  perform app.complete_idempotent('create_purchase_return', p_idempotency_key, v_existing);
  return v_existing;
end;
$$;

create or replace function public.cancel_purchase_invoice(
  p_grn_id uuid,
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
  v_grn public.goods_receipts%rowtype;
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;

  select * into v_grn from public.goods_receipts where id = p_grn_id for update;
  if not found then
    raise exception 'NOT_FOUND: purchase invoice' using errcode = 'P0001';
  end if;
  if v_grn.source <> 'direct_invoice' then
    raise exception 'INVALID_STATE: not a purchase invoice' using errcode = 'P0001';
  end if;

  perform app.assert_procurement_permission('procurement.receive', v_grn.location_id);

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'cancel_purchase_invoice', p_idempotency_key, jsonb_build_object('grn_id', p_grn_id)
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  if v_grn.status <> 'draft' then
    raise exception 'INVALID_TRANSITION: only draft purchase invoices can be cancelled'
      using errcode = 'P0001';
  end if;

  update public.goods_receipts
  set status = 'cancelled',
      cancelled_at = now(),
      cancelled_by = app.actor_id(),
      cancelled_reason = 'Cancelled draft purchase invoice'
  where id = p_grn_id;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after)
  values (
    app.actor_id(), 'purchase_invoice.cancelled', 'purchase_invoice', p_grn_id,
    jsonb_build_object(
      'invoice_no', v_grn.grn_no,
      'supplier_invoice_no', v_grn.supplier_invoice_no,
      'status', 'cancelled'
    )
  );

  v_existing := jsonb_build_object('grn_id', p_grn_id, 'status', 'cancelled');
  perform app.complete_idempotent('cancel_purchase_invoice', p_idempotency_key, v_existing);
  return v_existing;
end;
$$;

revoke all on function public.create_goods_receipt(jsonb, text) from public;
revoke all on function public.post_goods_receipt(uuid, text) from public;
revoke all on function public.create_purchase_return(jsonb, text) from public;
revoke all on function public.cancel_purchase_invoice(uuid, text) from public;
grant execute on function public.create_goods_receipt(jsonb, text) to authenticated;
grant execute on function public.post_goods_receipt(uuid, text) to authenticated;
grant execute on function public.create_purchase_return(jsonb, text) to authenticated;
grant execute on function public.cancel_purchase_invoice(uuid, text) to authenticated;
