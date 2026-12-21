-- Wire comprehensive role- and location-scoped notifications across all
-- operational modules (inventory, transfers, procurement, POS, online orders).
--
-- Key fix: owners and super_admins receive notifications across all locations
-- even when they have no user_locations row or are pinned to another branch.

create or replace function app.notify_role_at_location(
  p_permission text,
  p_location_id uuid,
  p_exclude_user_id uuid,
  p_kind text,
  p_title text,
  p_body text,
  p_href text,
  p_entity_type text,
  p_entity_id uuid,
  p_dedupe_key text
)
returns void
language sql
security definer
set search_path = ''
as $$
  insert into public.notifications (
    user_id, kind, title, body, href, entity_type, entity_id, dedupe_key
  )
  select distinct
    ur.user_id,
    p_kind,
    p_title,
    p_body,
    p_href,
    p_entity_type,
    p_entity_id,
    p_dedupe_key
  from public.user_roles ur
  join public.roles r on r.id = ur.role_id
  join public.role_permissions rp on rp.role_id = ur.role_id
  join public.permissions p on p.id = rp.permission_id
  left join public.user_locations ul on ul.user_id = ur.user_id
  where p.code = p_permission
    and (
      p_location_id is null
      or ul.location_id = p_location_id
      or r.code in ('owner', 'super_admin')
    )
    and (p_exclude_user_id is null or ur.user_id <> p_exclude_user_id)
  on conflict (user_id, dedupe_key) do nothing;
$$;

revoke execute on function app.notify_role_at_location(
  text, uuid, uuid, text, text, text, text, text, uuid, text
) from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 1. Update Adjustment & Conversion triggers so owners/super_admins are included
-- ---------------------------------------------------------------------------

create or replace function app.notify_adjustment_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and new.status = 'submitted' then
    perform app.notify_role_at_location(
      'inventory.adjust.approve',
      new.location_id,
      new.requested_by,
      'adjustment.submitted',
      'Adjustment ' || new.adjustment_no || ' needs approval',
      new.reason,
      '/stock/adjustments/' || new.id,
      'stock_adjustment',
      new.id,
      'adjustment.submitted:' || new.id
    );
  elsif tg_op = 'UPDATE' and old.status = 'submitted'
        and new.status in ('posted', 'rejected')
        and new.requested_by is distinct from app.actor_id() then
    perform app.notify(
      new.requested_by,
      'adjustment.' || new.status,
      'Adjustment ' || new.adjustment_no
        || case when new.status = 'posted' then ' approved' else ' rejected' end,
      case when new.status = 'rejected' then new.rejected_reason else new.reason end,
      '/stock/adjustments/' || new.id,
      'stock_adjustment',
      new.id,
      'adjustment.' || new.status || ':' || new.id
    );
  end if;
  return new;
end;
$$;

create or replace function app.notify_conversion_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and new.status = 'submitted' then
    perform app.notify_role_at_location(
      'inventory.convert.approve',
      new.location_id,
      new.requested_by,
      'conversion.submitted',
      'Conversion ' || new.conversion_no || ' needs approval',
      new.reason,
      '/stock/conversions/' || new.id,
      'stock_conversion',
      new.id,
      'conversion.submitted:' || new.id
    );
  elsif tg_op = 'UPDATE' and old.status = 'submitted'
        and new.status in ('posted', 'rejected')
        and new.requested_by is distinct from app.actor_id() then
    perform app.notify(
      new.requested_by,
      'conversion.' || new.status,
      'Conversion ' || new.conversion_no
        || case when new.status = 'posted' then ' approved' else ' rejected' end,
      case when new.status = 'rejected' then new.rejected_reason else new.reason end,
      '/stock/conversions/' || new.id,
      'stock_conversion',
      new.id,
      'conversion.' || new.status || ':' || new.id
    );
  end if;
  return new;
end;
$$;

-- ---------------------------------------------------------------------------
-- 2. Stock counts (cycle counts)
-- ---------------------------------------------------------------------------

create or replace function app.notify_stock_count_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_requester uuid := coalesce(new.submitted_by, new.started_by);
begin
  if tg_op = 'UPDATE' and old.status = 'counting' and new.status = 'submitted' then
    perform app.notify_role_at_location(
      'inventory.count.approve',
      new.location_id,
      v_requester,
      'count.submitted',
      'Stock count ' || new.count_no || ' needs approval',
      new.notes,
      '/stock/counts/' || new.id,
      'stock_count_session',
      new.id,
      'count.submitted:' || new.id
    );
  elsif tg_op = 'UPDATE' and old.status = 'submitted'
        and new.status in ('approved', 'cancelled')
        and v_requester is not null
        and v_requester is distinct from app.actor_id() then
    perform app.notify(
      v_requester,
      'count.' || new.status,
      'Stock count ' || new.count_no
        || case when new.status = 'approved' then ' approved' else ' cancelled' end,
      case when new.status = 'cancelled' then new.cancelled_reason else new.notes end,
      '/stock/counts/' || new.id,
      'stock_count_session',
      new.id,
      'count.' || new.status || ':' || new.id
    );
  end if;
  return new;
end;
$$;

revoke execute on function app.notify_stock_count_change()
  from public, anon, authenticated;

drop trigger if exists notify_stock_count_change on public.stock_count_sessions;
create trigger notify_stock_count_change
after update of status on public.stock_count_sessions
for each row execute function app.notify_stock_count_change();

-- ---------------------------------------------------------------------------
-- 3. Inter-branch transfers
-- ---------------------------------------------------------------------------

create or replace function app.notify_transfer_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := app.actor_id();
begin
  if tg_op = 'INSERT' and new.status = 'requested' then
    perform app.notify_role_at_location(
      'transfer.approve',
      new.source_location_id,
      new.created_by,
      'transfer.requested',
      'Transfer request ' || new.transfer_no || ' needs approval',
      new.reason,
      '/transfers/' || new.id,
      'stock_transfer',
      new.id,
      'transfer.requested:' || new.id
    );
  elsif tg_op = 'UPDATE' and new.status is distinct from old.status then
    if new.status = 'approved' then
      perform app.notify_role_at_location(
        'inventory.transfer',
        new.source_location_id,
        v_actor,
        'transfer.approved',
        'Transfer ' || new.transfer_no || ' approved for picking',
        new.reason,
        '/transfers/' || new.id,
        'stock_transfer',
        new.id,
        'transfer.approved:' || new.id
      );
      if new.created_by is not null and new.created_by is distinct from v_actor then
        perform app.notify(
          new.created_by,
          'transfer.approved',
          'Transfer ' || new.transfer_no || ' approved',
          new.reason,
          '/transfers/' || new.id,
          'stock_transfer',
          new.id,
          'transfer.approved:' || new.id
        );
      end if;
    elsif new.status = 'in_transit' then
      perform app.notify_role_at_location(
        'transfer.receive',
        new.destination_location_id,
        v_actor,
        'transfer.in_transit',
        'Transfer ' || new.transfer_no || ' dispatched — ready to receive',
        new.reason,
        '/transfers/' || new.id,
        'stock_transfer',
        new.id,
        'transfer.in_transit:' || new.id
      );
      if new.created_by is not null and new.created_by is distinct from v_actor then
        perform app.notify(
          new.created_by,
          'transfer.in_transit',
          'Transfer ' || new.transfer_no || ' dispatched',
          new.reason,
          '/transfers/' || new.id,
          'stock_transfer',
          new.id,
          'transfer.in_transit:' || new.id
        );
      end if;
    elsif new.status in ('partially_received', 'received', 'cancelled') then
      if new.status = 'partially_received' then
        perform app.notify_role_at_location(
          'transfer.approve',
          new.source_location_id,
          v_actor,
          'transfer.discrepancy',
          'Transfer ' || new.transfer_no || ' received with discrepancy',
          new.reason,
          '/transfers/' || new.id,
          'stock_transfer',
          new.id,
          'transfer.discrepancy:' || new.id
        );
      end if;
      if new.created_by is not null and new.created_by is distinct from v_actor then
        perform app.notify(
          new.created_by,
          'transfer.' || new.status,
          'Transfer ' || new.transfer_no
            || case
                 when new.status = 'received' then ' received'
                 when new.status = 'partially_received' then ' partially received'
                 else ' cancelled'
               end,
          new.reason,
          '/transfers/' || new.id,
          'stock_transfer',
          new.id,
          'transfer.' || new.status || ':' || new.id
        );
      end if;
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function app.notify_transfer_change()
  from public, anon, authenticated;

drop trigger if exists notify_transfer_change on public.stock_transfers;
create trigger notify_transfer_change
after insert or update of status on public.stock_transfers
for each row execute function app.notify_transfer_change();

-- ---------------------------------------------------------------------------
-- 4. Procurement: requisitions & purchase orders
-- ---------------------------------------------------------------------------

create or replace function app.notify_requisition_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.status = 'submitted' and (tg_op = 'INSERT' or old.status is distinct from 'submitted') then
    perform app.notify_role_at_location(
      'procurement.approve',
      new.requested_for_location_id,
      new.requested_by,
      'requisition.submitted',
      'Requisition ' || new.requisition_no || ' needs approval',
      new.notes,
      '/procurement/requisitions',
      'purchase_requisition',
      new.id,
      'requisition.submitted:' || new.id
    );
  elsif tg_op = 'UPDATE' and old.status = 'submitted'
        and new.status in ('approved', 'rejected')
        and new.requested_by is distinct from app.actor_id() then
    perform app.notify(
      new.requested_by,
      'requisition.' || new.status,
      'Requisition ' || new.requisition_no
        || case when new.status = 'approved' then ' approved' else ' rejected' end,
      case when new.status = 'rejected' then new.rejected_reason else new.notes end,
      '/procurement/requisitions',
      'purchase_requisition',
      new.id,
      'requisition.' || new.status || ':' || new.id
    );
  end if;
  return new;
end;
$$;

revoke execute on function app.notify_requisition_change()
  from public, anon, authenticated;

drop trigger if exists notify_requisition_change on public.purchase_requisitions;
create trigger notify_requisition_change
after insert or update of status on public.purchase_requisitions
for each row execute function app.notify_requisition_change();

create or replace function app.notify_po_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and new.status is distinct from old.status then
    if new.status = 'submitted' then
      perform app.notify_role_at_location(
        'procurement.approve',
        new.location_id,
        app.actor_id(),
        'po.submitted',
        'PO ' || new.po_no || ' needs approval',
        new.notes,
        '/procurement/purchase-orders/' || new.id,
        'purchase_order',
        new.id,
        'po.submitted:' || new.id
      );
    elsif new.status in ('approved', 'ordered') then
      perform app.notify_role_at_location(
        'inventory.receive',
        new.location_id,
        app.actor_id(),
        'po.' || new.status,
        'PO ' || new.po_no
          || case when new.status = 'approved' then ' approved' else ' ordered — ready to receive' end,
        new.notes,
        '/procurement/purchase-orders/' || new.id,
        'purchase_order',
        new.id,
        'po.' || new.status || ':' || new.id
      );
    end if;
  end if;
  return new;
end;
$$;

revoke execute on function app.notify_po_change()
  from public, anon, authenticated;

drop trigger if exists notify_po_change on public.purchase_orders;
create trigger notify_po_change
after update of status on public.purchase_orders
for each row execute function app.notify_po_change();

-- ---------------------------------------------------------------------------
-- 5. Quarantine movements
-- ---------------------------------------------------------------------------

create or replace function app.notify_quarantine_movement()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.movement_type = 'quarantine' and new.signed_qty > 0 then
    perform app.notify_role_at_location(
      'inventory.quarantine.resolve',
      new.location_id,
      new.created_by,
      'quarantine.created',
      'Stock quarantined (' || new.signed_qty || ' unit'
        || case when new.signed_qty = 1 then '' else 's' end || ')',
      new.reason,
      '/stock/quarantine',
      'inventory_movement',
      new.id,
      'quarantine.created:' || new.id
    );
  end if;
  return new;
end;
$$;

revoke execute on function app.notify_quarantine_movement()
  from public, anon, authenticated;

drop trigger if exists notify_quarantine_movement on public.inventory_movements;
create trigger notify_quarantine_movement
after insert on public.inventory_movements
for each row execute function app.notify_quarantine_movement();

-- ---------------------------------------------------------------------------
-- 6. POS: shift cash variance, sale voids, sales returns
-- ---------------------------------------------------------------------------

create or replace function app.notify_pos_shift_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and old.status = 'open' and new.status = 'closed'
     and coalesce(new.cash_difference, 0) <> 0 then
    perform app.notify_role_at_location(
      'pos.shift.reconcile',
      new.location_id,
      new.closed_by,
      'pos.shift_variance',
      'Shift ' || new.shift_no || ' closed with cash variance ('
        || case when new.cash_difference > 0 then '+' else '' end
        || new.cash_difference::text || ')',
      new.notes,
      '/pos/shift/' || new.id,
      'pos_shift',
      new.id,
      'pos.shift_variance:' || new.id
    );
  end if;
  return new;
end;
$$;

revoke execute on function app.notify_pos_shift_change()
  from public, anon, authenticated;

drop trigger if exists notify_pos_shift_change on public.pos_shifts;
create trigger notify_pos_shift_change
after update of status on public.pos_shifts
for each row execute function app.notify_pos_shift_change();

create or replace function app.notify_pos_sale_void()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'UPDATE' and old.status <> 'voided' and new.status = 'voided' then
    perform app.notify_role_at_location(
      'pos.shift.reconcile',
      new.location_id,
      new.voided_by,
      'pos.sale_voided',
      'Sale ' || new.sale_no || ' voided (₹' || new.grand_total::text || ')',
      new.void_reason,
      '/pos/sales/' || new.id,
      'sale',
      new.id,
      'pos.sale_voided:' || new.id
    );
  end if;
  return new;
end;
$$;

revoke execute on function app.notify_pos_sale_void()
  from public, anon, authenticated;

drop trigger if exists notify_pos_sale_void on public.sales;
create trigger notify_pos_sale_void
after update of status on public.sales
for each row execute function app.notify_pos_sale_void();

create or replace function app.notify_pos_sale_return()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.notify_role_at_location(
    'pos.shift.reconcile',
    new.location_id,
    new.processed_by,
    'pos.sale_return',
    'Return ' || new.return_no || ' processed (₹' || new.refund_total::text || ')',
    new.reason,
    '/pos/sales/' || new.sale_id,
    'sales_return',
    new.id,
    'pos.sale_return:' || new.id
  );
  return new;
end;
$$;

revoke execute on function app.notify_pos_sale_return()
  from public, anon, authenticated;

drop trigger if exists notify_pos_sale_return on public.sales_returns;
create trigger notify_pos_sale_return
after insert on public.sales_returns
for each row execute function app.notify_pos_sale_return();

-- ---------------------------------------------------------------------------
-- 7. Online orders (BOPIS pickup & delivery)
-- ---------------------------------------------------------------------------

create or replace function app.notify_online_pickup_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.notify_role_at_location(
    'pos.sell',
    new.location_id,
    new.reserved_by,
    'online.pickup_new',
    'New store pickup order ' || new.external_order_id,
    'Prepare items for customer pickup.',
    '/online-orders/' || new.id,
    'online_pickup_fulfillment',
    new.id,
    'online.pickup_new:' || new.id
  );
  return new;
end;
$$;

revoke execute on function app.notify_online_pickup_created()
  from public, anon, authenticated;

drop trigger if exists notify_online_pickup_created on public.online_pickup_fulfillments;
create trigger notify_online_pickup_created
after insert on public.online_pickup_fulfillments
for each row execute function app.notify_online_pickup_created();

create or replace function app.notify_online_delivery_created()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  perform app.notify_role_at_location(
    'pos.sell',
    new.location_id,
    null,
    'online.delivery_new',
    'New online delivery order ' || new.external_order_id,
    'Ready for packing & dispatch.',
    '/online-orders',
    'online_delivery_fulfillment',
    new.id,
    'online.delivery_new:' || new.id
  );
  return new;
end;
$$;

revoke execute on function app.notify_online_delivery_created()
  from public, anon, authenticated;

drop trigger if exists notify_online_delivery_created on public.online_delivery_fulfillments;
create trigger notify_online_delivery_created
after insert on public.online_delivery_fulfillments
for each row execute function app.notify_online_delivery_created();
