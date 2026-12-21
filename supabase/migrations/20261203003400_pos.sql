-- Phase 6 — native point of sale: shifts, sales, tenders, voids and returns.
--
-- Prices are GST-inclusive: the amount charged per unit is treated as including
-- GST at the product's rate, so taxable value and GST are backed out per line.
-- complete_sale allocates each line from eligible sellable balances at the
-- location in FEFO order (expiry, received, batch, bin) and writes the sale,
-- allocations, tenders and signed ledger rows in one transaction. Completed
-- sales are immutable: a void or customer return posts compensating stock
-- movements to the original batch/bin (expired batches land in 'expired').
-- One open shift per location serialises every POS stock change at that
-- location; balance rows are still locked in the shared deterministic order.

-- ---------------------------------------------------------------------------
-- Permissions and role grants
-- ---------------------------------------------------------------------------

insert into public.permissions (code, description) values
  ('pos.read', 'View POS sales, returns and shifts'),
  ('pos.sell', 'Sell at the POS'),
  ('pos.shift', 'Open and close POS shifts and move cash'),
  ('pos.discount', 'Apply discounts at the POS'),
  ('pos.price_override', 'Override the POS selling price'),
  ('pos.void', 'Void a completed POS sale'),
  ('pos.refund', 'Process POS returns and refunds'),
  ('pos.settings', 'Manage POS receipt settings')
on conflict (code) do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.code like 'pos.%'
where r.code in ('owner', 'super_admin')
on conflict do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.code in (
  'pos.read', 'pos.sell', 'pos.shift', 'pos.discount', 'pos.price_override',
  'pos.void', 'pos.refund', 'pos.settings'
)
where r.code = 'branch_manager'
on conflict do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.code in ('pos.read', 'pos.sell', 'pos.shift')
where r.code = 'branch_associate'
on conflict do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.code = 'pos.read'
where r.code in ('inventory_manager', 'auditor', 'warehouse_manager')
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Schema
-- ---------------------------------------------------------------------------

create table public.pos_settings (
  location_id uuid primary key references public.locations (id) on delete cascade,
  receipt_header text,
  gstin text,
  phone text,
  footer_note text,
  updated_by uuid references public.profiles (id) on delete set null,
  updated_at timestamptz not null default now()
);

create trigger pos_settings_set_updated_at
before update on public.pos_settings
for each row execute function app.set_updated_at();

create table public.pos_shifts (
  id uuid primary key default gen_random_uuid(),
  shift_no text not null unique,
  location_id uuid not null references public.locations (id) on delete restrict,
  status text not null default 'open' check (status in ('open', 'closed')),
  opened_by uuid not null references public.profiles (id) on delete restrict,
  opened_at timestamptz not null default now(),
  opening_float numeric(14, 2) not null default 0 check (opening_float >= 0),
  closed_by uuid references public.profiles (id) on delete restrict,
  closed_at timestamptz,
  counted_cash numeric(14, 2) check (counted_cash >= 0),
  expected_cash numeric(14, 2),
  cash_difference numeric(14, 2),
  notes text,
  check (
    (status = 'open' and closed_at is null)
    or (
      status = 'closed'
      and closed_at is not null
      and closed_by is not null
      and counted_cash is not null
      and expected_cash is not null
      and cash_difference is not null
    )
  )
);

create unique index pos_shifts_one_open_idx
  on public.pos_shifts (location_id)
  where status = 'open';

create index pos_shifts_location_opened_idx
  on public.pos_shifts (location_id, opened_at desc);

create table public.pos_cash_movements (
  id uuid primary key default gen_random_uuid(),
  shift_id uuid not null references public.pos_shifts (id) on delete restrict,
  location_id uuid not null references public.locations (id) on delete restrict,
  kind text not null check (kind in ('pay_in', 'pay_out')),
  amount numeric(14, 2) not null check (amount > 0),
  reason text not null,
  created_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now()
);

create index pos_cash_movements_shift_idx
  on public.pos_cash_movements (shift_id);

create table public.sales (
  id uuid primary key default gen_random_uuid(),
  sale_no text not null unique,
  location_id uuid not null references public.locations (id) on delete restrict,
  shift_id uuid not null references public.pos_shifts (id) on delete restrict,
  status text not null default 'completed'
    check (status in ('completed', 'voided')),
  customer_name text,
  customer_phone text,
  customer_gstin text,
  notes text,
  taxable_total numeric(14, 2) not null default 0 check (taxable_total >= 0),
  gst_total numeric(14, 2) not null default 0 check (gst_total >= 0),
  discount_total numeric(14, 2) not null default 0 check (discount_total >= 0),
  grand_total numeric(14, 2) not null default 0 check (grand_total >= 0),
  sold_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now(),
  voided_by uuid references public.profiles (id) on delete restrict,
  voided_at timestamptz,
  void_reason text,
  check (
    (status = 'completed' and voided_at is null)
    or (
      status = 'voided'
      and voided_at is not null
      and voided_by is not null
      and void_reason is not null
    )
  )
);

create index sales_location_created_idx
  on public.sales (location_id, created_at desc);
create index sales_shift_idx on public.sales (shift_id);
create index sales_created_idx on public.sales (created_at desc);

create table public.sale_lines (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales (id) on delete restrict,
  variant_id uuid not null references public.product_variants (id) on delete restrict,
  sku text not null,
  product_name text not null,
  variant_name text not null,
  hsn_code text,
  gst_rate numeric(5, 2) not null default 0 check (gst_rate >= 0 and gst_rate <= 100),
  qty integer not null check (qty > 0),
  mrp numeric(14, 2) check (mrp >= 0),
  unit_price numeric(14, 2) not null check (unit_price >= 0),
  discount_amount numeric(14, 2) not null default 0 check (discount_amount >= 0),
  taxable_value numeric(14, 2) not null default 0 check (taxable_value >= 0),
  gst_amount numeric(14, 2) not null default 0 check (gst_amount >= 0),
  line_total numeric(14, 2) not null default 0 check (line_total >= 0),
  cost_amount numeric(14, 4) not null default 0 check (cost_amount >= 0),
  price_override boolean not null default false,
  created_at timestamptz not null default now(),
  check (discount_amount <= qty * unit_price)
);

create index sale_lines_sale_idx on public.sale_lines (sale_id);
create index sale_lines_variant_idx on public.sale_lines (variant_id);

create table public.sale_line_allocations (
  id uuid primary key default gen_random_uuid(),
  sale_line_id uuid not null references public.sale_lines (id) on delete restrict,
  sale_id uuid not null references public.sales (id) on delete restrict,
  variant_id uuid not null references public.product_variants (id) on delete restrict,
  batch_id uuid references public.product_batches (id) on delete restrict,
  bin_id uuid references public.storage_bins (id) on delete restrict,
  qty integer not null check (qty > 0),
  returned_qty integer not null default 0
    check (returned_qty >= 0 and returned_qty <= qty),
  unit_cost numeric(14, 4) not null default 0 check (unit_cost >= 0),
  created_at timestamptz not null default now()
);

create index sale_line_allocations_line_idx
  on public.sale_line_allocations (sale_line_id);
create index sale_line_allocations_sale_idx
  on public.sale_line_allocations (sale_id);

create table public.sale_tenders (
  id uuid primary key default gen_random_uuid(),
  sale_id uuid not null references public.sales (id) on delete restrict,
  method text not null check (method in ('cash', 'upi', 'card')),
  amount numeric(14, 2) not null check (amount > 0),
  reference text,
  created_at timestamptz not null default now()
);

create index sale_tenders_sale_idx on public.sale_tenders (sale_id);

create table public.sales_returns (
  id uuid primary key default gen_random_uuid(),
  return_no text not null unique,
  sale_id uuid not null references public.sales (id) on delete restrict,
  location_id uuid not null references public.locations (id) on delete restrict,
  shift_id uuid not null references public.pos_shifts (id) on delete restrict,
  reason text not null,
  refund_total numeric(14, 2) not null default 0 check (refund_total >= 0),
  processed_by uuid not null references public.profiles (id) on delete restrict,
  created_at timestamptz not null default now()
);

create index sales_returns_sale_idx on public.sales_returns (sale_id);
create index sales_returns_location_created_idx
  on public.sales_returns (location_id, created_at desc);
create index sales_returns_shift_idx on public.sales_returns (shift_id);

create table public.sale_return_lines (
  id uuid primary key default gen_random_uuid(),
  return_id uuid not null references public.sales_returns (id) on delete restrict,
  sale_line_id uuid not null references public.sale_lines (id) on delete restrict,
  variant_id uuid not null references public.product_variants (id) on delete restrict,
  qty integer not null check (qty > 0),
  refund_amount numeric(14, 2) not null default 0 check (refund_amount >= 0),
  created_at timestamptz not null default now()
);

create index sale_return_lines_return_idx
  on public.sale_return_lines (return_id);
create index sale_return_lines_sale_line_idx
  on public.sale_return_lines (sale_line_id);

create table public.sale_return_tenders (
  id uuid primary key default gen_random_uuid(),
  return_id uuid not null references public.sales_returns (id) on delete restrict,
  method text not null check (method in ('cash', 'upi', 'card')),
  amount numeric(14, 2) not null check (amount > 0),
  reference text,
  created_at timestamptz not null default now()
);

create index sale_return_tenders_return_idx
  on public.sale_return_tenders (return_id);

-- ---------------------------------------------------------------------------
-- RLS and grants: POS tables are read-only to staff, except pos_settings which
-- staff holding pos.settings may write. All stock and document writes are RPCs.
-- ---------------------------------------------------------------------------

alter table public.pos_settings enable row level security;
alter table public.pos_shifts enable row level security;
alter table public.pos_cash_movements enable row level security;
alter table public.sales enable row level security;
alter table public.sale_lines enable row level security;
alter table public.sale_line_allocations enable row level security;
alter table public.sale_tenders enable row level security;
alter table public.sales_returns enable row level security;
alter table public.sale_return_lines enable row level security;
alter table public.sale_return_tenders enable row level security;

revoke all on public.pos_settings, public.pos_shifts,
  public.pos_cash_movements, public.sales, public.sale_lines,
  public.sale_line_allocations, public.sale_tenders, public.sales_returns,
  public.sale_return_lines, public.sale_return_tenders
from public, anon, authenticated;

grant select on public.pos_settings, public.pos_shifts,
  public.pos_cash_movements, public.sales, public.sale_lines,
  public.sale_line_allocations, public.sale_tenders, public.sales_returns,
  public.sale_return_lines, public.sale_return_tenders
to authenticated;

grant insert, update on public.pos_settings to authenticated;

create policy pos_settings_select on public.pos_settings
for select to authenticated
using (
  app.is_active_user()
  and (app.has_permission('pos.read') or app.has_permission('pos.sell'))
  and app.has_location_access(location_id)
);

create policy pos_settings_insert on public.pos_settings
for insert to authenticated
with check (
  app.is_active_user()
  and app.has_permission('pos.settings')
  and app.has_location_access(location_id)
);

create policy pos_settings_update on public.pos_settings
for update to authenticated
using (
  app.is_active_user()
  and app.has_permission('pos.settings')
  and app.has_location_access(location_id)
)
with check (
  app.is_active_user()
  and app.has_permission('pos.settings')
  and app.has_location_access(location_id)
);

create policy pos_shifts_select on public.pos_shifts
for select to authenticated
using (
  app.is_active_user()
  and (app.has_permission('pos.read') or app.has_permission('pos.sell'))
  and app.has_location_access(location_id)
);

create policy pos_cash_movements_select on public.pos_cash_movements
for select to authenticated
using (
  app.is_active_user()
  and (app.has_permission('pos.read') or app.has_permission('pos.sell'))
  and app.has_location_access(location_id)
);

create policy sales_select on public.sales
for select to authenticated
using (
  app.is_active_user()
  and (app.has_permission('pos.read') or app.has_permission('pos.sell'))
  and app.has_location_access(location_id)
);

create policy sale_lines_select on public.sale_lines
for select to authenticated
using (
  app.is_active_user()
  and exists (select 1 from public.sales s where s.id = sale_id)
);

create policy sale_line_allocations_select on public.sale_line_allocations
for select to authenticated
using (
  app.is_active_user()
  and exists (select 1 from public.sales s where s.id = sale_id)
);

create policy sale_tenders_select on public.sale_tenders
for select to authenticated
using (
  app.is_active_user()
  and exists (select 1 from public.sales s where s.id = sale_id)
);

create policy sales_returns_select on public.sales_returns
for select to authenticated
using (
  app.is_active_user()
  and (app.has_permission('pos.read') or app.has_permission('pos.sell'))
  and app.has_location_access(location_id)
);

create policy sale_return_lines_select on public.sale_return_lines
for select to authenticated
using (
  app.is_active_user()
  and exists (select 1 from public.sales_returns r where r.id = return_id)
);

create policy sale_return_tenders_select on public.sale_return_tenders
for select to authenticated
using (
  app.is_active_user()
  and exists (select 1 from public.sales_returns r where r.id = return_id)
);

-- ---------------------------------------------------------------------------
-- Internal helpers
-- ---------------------------------------------------------------------------

-- Permission + location access check for POS shift/cash operations that do not
-- move stock (a frozen location must still be able to close its shift).
create or replace function app.assert_pos_permission(
  p_permission text,
  p_location_id uuid
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_loc public.locations%rowtype;
begin
  if not app.is_active_user() then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if not app.has_permission(p_permission) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if not app.has_location_access(p_location_id) then
    raise exception 'LOCATION_FORBIDDEN' using errcode = 'P0001';
  end if;
  select * into v_loc from public.locations where id = p_location_id;
  if not found or not v_loc.is_active then
    raise exception 'NOT_FOUND: location' using errcode = 'P0001';
  end if;
end;
$$;

revoke execute on function app.assert_pos_permission(text, uuid)
  from public, anon, authenticated;

-- Expected drawer cash for a shift: opening float + cash sales (voided sales
-- excluded) − cash refunds + pay-ins − pay-outs, rounded to paise.
create or replace function app.pos_expected_cash(p_shift_id uuid)
returns numeric
language sql
stable
security definer
set search_path = ''
as $$
  select round(
    s.opening_float
    + coalesce((
        select sum(t.amount)
        from public.sale_tenders t
        join public.sales sa on sa.id = t.sale_id
        where sa.shift_id = s.id
          and sa.status = 'completed'
          and t.method = 'cash'
      ), 0)
    - coalesce((
        select sum(t.amount)
        from public.sale_return_tenders t
        join public.sales_returns r on r.id = t.return_id
        where r.shift_id = s.id
          and t.method = 'cash'
      ), 0)
    + coalesce((
        select sum(m.amount)
        from public.pos_cash_movements m
        where m.shift_id = s.id and m.kind = 'pay_in'
      ), 0)
    - coalesce((
        select sum(m.amount)
        from public.pos_cash_movements m
        where m.shift_id = s.id and m.kind = 'pay_out'
      ), 0),
    2
  )
  from public.pos_shifts s
  where s.id = p_shift_id;
$$;

revoke execute on function app.pos_expected_cash(uuid)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- open_pos_shift: one open shift per location.
-- ---------------------------------------------------------------------------

create or replace function public.open_pos_shift(
  p_location_id uuid,
  p_opening_float numeric,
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
  v_float numeric(14, 2) := round(coalesce(p_opening_float, 0), 2);
  v_shift_id uuid;
  v_shift_no text;
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;
  if p_opening_float is not null
     and (p_opening_float < 0 or p_opening_float > 100000000
          or round(p_opening_float, 2) <> p_opening_float) then
    raise exception 'VALIDATION_FAILED: invalid opening float' using errcode = 'P0001';
  end if;

  perform app.assert_pos_permission('pos.shift', p_location_id);

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'open_pos_shift', p_idempotency_key,
    jsonb_build_object('location_id', p_location_id, 'opening_float', v_float)
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.pos_shifts
    where location_id = p_location_id and status = 'open'
  ) then
    raise exception 'CONFLICT: an open shift already exists at this location'
      using errcode = 'P0001';
  end if;

  v_shift_no := app.next_doc_no('SHIFT');
  insert into public.pos_shifts (
    shift_no, location_id, opened_by, opening_float
  )
  values (v_shift_no, p_location_id, app.actor_id(), v_float)
  returning id into v_shift_id;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after)
  values (
    app.actor_id(), 'pos.shift.opened', 'pos_shift', v_shift_id,
    jsonb_build_object(
      'shift_no', v_shift_no,
      'location_id', p_location_id,
      'opening_float', v_float
    )
  );

  v_existing := jsonb_build_object(
    'shift_id', v_shift_id,
    'shift_no', v_shift_no,
    'status', 'open',
    'opening_float', v_float
  );
  perform app.complete_idempotent('open_pos_shift', p_idempotency_key, v_existing);
  return v_existing;
exception
  when unique_violation then
    raise exception 'CONFLICT: an open shift already exists at this location'
      using errcode = 'P0001';
end;
$$;

-- ---------------------------------------------------------------------------
-- record_pos_cash_movement: pay-in / pay-out on an open shift.
-- ---------------------------------------------------------------------------

create or replace function public.record_pos_cash_movement(
  p_shift_id uuid,
  p_kind text,
  p_amount numeric,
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
  v_shift public.pos_shifts%rowtype;
  v_amount numeric(14, 2) := round(p_amount, 2);
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_id uuid;
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;
  if p_kind not in ('pay_in', 'pay_out') then
    raise exception 'VALIDATION_FAILED: unknown cash movement' using errcode = 'P0001';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 100000000
     or round(p_amount, 2) <> p_amount then
    raise exception 'VALIDATION_FAILED: invalid amount' using errcode = 'P0001';
  end if;
  if v_reason is null or length(v_reason) < 3 then
    raise exception 'VALIDATION_FAILED: reason required' using errcode = 'P0001';
  end if;

  select * into v_shift from public.pos_shifts where id = p_shift_id;
  if not found then
    raise exception 'NOT_FOUND: shift' using errcode = 'P0001';
  end if;
  perform app.assert_pos_permission('pos.shift', v_shift.location_id);

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'record_pos_cash_movement', p_idempotency_key,
    jsonb_build_object(
      'shift_id', p_shift_id, 'kind', p_kind, 'amount', v_amount,
      'reason', v_reason
    )
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  select * into v_shift from public.pos_shifts where id = p_shift_id for update;
  if v_shift.status <> 'open' then
    raise exception 'INVALID_STATE: shift is closed' using errcode = 'P0001';
  end if;

  insert into public.pos_cash_movements (
    shift_id, location_id, kind, amount, reason, created_by
  )
  values (
    p_shift_id, v_shift.location_id, p_kind, v_amount, v_reason, app.actor_id()
  )
  returning id into v_id;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after, reason)
  values (
    app.actor_id(), 'pos.shift.cash_moved', 'pos_shift', p_shift_id,
    jsonb_build_object(
      'movement_id', v_id, 'kind', p_kind, 'amount', v_amount
    ),
    v_reason
  );

  v_existing := jsonb_build_object(
    'movement_id', v_id,
    'shift_id', p_shift_id,
    'kind', p_kind,
    'amount', v_amount
  );
  perform app.complete_idempotent('record_pos_cash_movement', p_idempotency_key, v_existing);
  return v_existing;
end;
$$;

-- ---------------------------------------------------------------------------
-- close_pos_shift: record counted cash against the expected drawer balance.
-- ---------------------------------------------------------------------------

create or replace function public.close_pos_shift(
  p_shift_id uuid,
  p_counted_cash numeric,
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
  v_shift public.pos_shifts%rowtype;
  v_counted numeric(14, 2);
  v_expected numeric(14, 2);
  v_difference numeric(14, 2);
  v_notes text := nullif(trim(coalesce(p_notes, '')), '');
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;
  if p_counted_cash is null or p_counted_cash < 0 or p_counted_cash > 100000000
     or round(p_counted_cash, 2) <> p_counted_cash then
    raise exception 'VALIDATION_FAILED: invalid counted cash' using errcode = 'P0001';
  end if;

  select * into v_shift from public.pos_shifts where id = p_shift_id;
  if not found then
    raise exception 'NOT_FOUND: shift' using errcode = 'P0001';
  end if;
  perform app.assert_pos_permission('pos.shift', v_shift.location_id);

  v_counted := round(p_counted_cash, 2);

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'close_pos_shift', p_idempotency_key,
    jsonb_build_object(
      'shift_id', p_shift_id, 'counted_cash', v_counted, 'notes', v_notes
    )
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  select * into v_shift from public.pos_shifts where id = p_shift_id for update;
  if v_shift.status <> 'open' then
    raise exception 'INVALID_STATE: shift is closed' using errcode = 'P0001';
  end if;

  v_expected := app.pos_expected_cash(p_shift_id);
  v_difference := round(v_counted - v_expected, 2);

  update public.pos_shifts
  set status = 'closed',
      closed_by = app.actor_id(),
      closed_at = now(),
      counted_cash = v_counted,
      expected_cash = v_expected,
      cash_difference = v_difference,
      notes = v_notes
  where id = p_shift_id;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after)
  values (
    app.actor_id(), 'pos.shift.closed', 'pos_shift', p_shift_id,
    jsonb_build_object(
      'shift_no', v_shift.shift_no,
      'location_id', v_shift.location_id,
      'expected_cash', v_expected,
      'counted_cash', v_counted,
      'cash_difference', v_difference
    )
  );

  v_existing := jsonb_build_object(
    'shift_id', p_shift_id,
    'shift_no', v_shift.shift_no,
    'status', 'closed',
    'expected_cash', v_expected,
    'counted_cash', v_counted,
    'cash_difference', v_difference
  );
  perform app.complete_idempotent('close_pos_shift', p_idempotency_key, v_existing);
  return v_existing;
end;
$$;

-- ---------------------------------------------------------------------------
-- complete_sale: sell stock at a location's open shift.
-- ---------------------------------------------------------------------------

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

  if v_tender_total <> v_grand_total then
    raise exception 'VALIDATION_FAILED: tenders must equal the sale total'
      using errcode = 'P0001';
  end if;

  update public.sales
  set taxable_total = v_taxable_total,
      gst_total = v_gst_total,
      discount_total = v_discount_total,
      grand_total = v_grand_total
  where id = v_sale_id;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after)
  values (
    app.actor_id(), 'pos.sale.completed', 'sale', v_sale_id,
    jsonb_build_object(
      'sale_no', v_sale_no,
      'location_id', p_location_id,
      'shift_id', v_shift.id,
      'line_count', v_line_count,
      'grand_total', v_grand_total
    )
  );

  v_existing := jsonb_build_object(
    'sale_id', v_sale_id,
    'sale_no', v_sale_no,
    'grand_total', v_grand_total,
    'taxable_total', v_taxable_total,
    'gst_total', v_gst_total,
    'discount_total', v_discount_total
  );
  perform app.complete_idempotent('complete_sale', p_idempotency_key, v_existing);
  return v_existing;
end;
$$;

-- ---------------------------------------------------------------------------
-- void_sale: reverse a sale from the currently open shift, before any returns.
-- ---------------------------------------------------------------------------

create or replace function public.void_sale(
  p_sale_id uuid,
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
  v_group uuid := gen_random_uuid();
  v_lock record;
  v_alloc record;
  v_classification text;
  v_count integer := 0;
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;
  if v_reason is null or length(v_reason) < 3 then
    raise exception 'VALIDATION_FAILED: reason required' using errcode = 'P0001';
  end if;

  select * into v_sale from public.sales where id = p_sale_id;
  if not found then
    raise exception 'NOT_FOUND: sale' using errcode = 'P0001';
  end if;

  perform app.assert_stock_permission('pos.void', v_sale.location_id);

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'void_sale', p_idempotency_key,
    jsonb_build_object('sale_id', p_sale_id, 'reason', v_reason)
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  select * into v_sale from public.sales where id = p_sale_id for update;
  if v_sale.status <> 'completed' then
    raise exception 'INVALID_STATE: sale is not completed' using errcode = 'P0001';
  end if;
  if exists (select 1 from public.sales_returns where sale_id = p_sale_id) then
    raise exception 'CONFLICT: a sale with returns cannot be voided' using errcode = 'P0001';
  end if;

  select * into v_shift from public.pos_shifts
  where location_id = v_sale.location_id and status = 'open'
  for update;
  if not found then
    raise exception 'NO_OPEN_SHIFT' using errcode = 'P0001';
  end if;
  if v_sale.shift_id <> v_shift.id then
    raise exception 'CONFLICT: only sales from the open shift can be voided'
      using errcode = 'P0001';
  end if;

  -- Lock every balance this void will credit in the shared deterministic order.
  for v_lock in
    select distinct
      a.variant_id,
      a.batch_id,
      a.bin_id,
      case
        when pb.expiry_date is not null and pb.expiry_date < v_today then 'expired'
        else 'sellable'
      end as classification
    from public.sale_line_allocations a
    left join public.product_batches pb on pb.id = a.batch_id
    where a.sale_id = p_sale_id
    order by a.variant_id, a.batch_id nulls first, a.bin_id nulls first, classification
  loop
    perform app.ensure_balance(
      v_lock.variant_id, v_sale.location_id, v_lock.batch_id, v_lock.bin_id,
      v_lock.classification
    );
  end loop;

  for v_alloc in
    select
      a.variant_id, a.batch_id, a.bin_id, a.qty, a.unit_cost,
      case
        when pb.expiry_date is not null and pb.expiry_date < v_today then 'expired'
        else 'sellable'
      end as classification
    from public.sale_line_allocations a
    left join public.product_batches pb on pb.id = a.batch_id
    where a.sale_id = p_sale_id
    order by a.variant_id,
             coalesce(a.batch_id, '00000000-0000-0000-0000-000000000000'::uuid),
             coalesce(a.bin_id, '00000000-0000-0000-0000-000000000000'::uuid),
             a.id
  loop
    v_classification := v_alloc.classification;
    perform app.assert_stock_line(
      v_alloc.variant_id, v_sale.location_id, v_alloc.batch_id, v_alloc.bin_id,
      v_classification
    );
    perform app.apply_balance_delta(
      v_alloc.variant_id, v_sale.location_id, v_alloc.batch_id, v_alloc.bin_id,
      v_classification, v_alloc.qty, v_alloc.unit_cost, 'reversal', v_group,
      'sale_void', v_sale.id, v_sale.sale_no, v_reason
    );
    v_count := v_count + 1;
  end loop;

  update public.sales
  set status = 'voided',
      voided_by = app.actor_id(),
      voided_at = now(),
      void_reason = v_reason
  where id = p_sale_id;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after, reason)
  values (
    app.actor_id(), 'pos.sale.voided', 'sale', p_sale_id,
    jsonb_build_object(
      'sale_no', v_sale.sale_no,
      'location_id', v_sale.location_id,
      'shift_id', v_shift.id,
      'grand_total', v_sale.grand_total,
      'movement_group_id', v_group
    ),
    v_reason
  );

  v_existing := jsonb_build_object(
    'sale_id', p_sale_id,
    'sale_no', v_sale.sale_no,
    'status', 'voided',
    'movement_group_id', v_group,
    'restored_allocations', v_count
  );
  perform app.complete_idempotent('void_sale', p_idempotency_key, v_existing);
  return v_existing;
end;
$$;

-- ---------------------------------------------------------------------------
-- create_sale_return: refund part or all of a completed sale and restock the
-- original batch/bin (expired batches go to the 'expired' classification).
-- ---------------------------------------------------------------------------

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
    if v_tender.method is null or v_tender.method not in ('cash', 'upi', 'card') then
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
      a.batch_id,
      a.bin_id,
      case
        when pb.expiry_date is not null and pb.expiry_date < v_today then 'expired'
        else 'sellable'
      end as classification
    from public.sale_line_allocations a
    join public.sale_lines sl on sl.id = a.sale_line_id
    left join public.product_batches pb on pb.id = a.batch_id
    where sl.sale_id = p_sale_id
      and a.returned_qty < a.qty
    order by a.variant_id, a.batch_id nulls first, a.bin_id nulls first, classification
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
        a.id, a.variant_id, a.batch_id, a.bin_id,
        a.qty - a.returned_qty as available, a.unit_cost,
        case
          when pb.expiry_date is not null and pb.expiry_date < v_today then 'expired'
          else 'sellable'
        end as classification
      from public.sale_line_allocations a
      left join public.product_batches pb on pb.id = a.batch_id
      where a.sale_line_id = v_sale_line.id
        and a.returned_qty < a.qty
      order by a.variant_id, a.batch_id nulls first, a.bin_id nulls first, a.id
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
    'sales_total', coalesce(s.sales_total, 0),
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
      (select coalesce(sum(sa.grand_total), 0) from public.sales sa
        where sa.shift_id = v_shift.id and sa.status = 'completed') as sales_total,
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

-- ---------------------------------------------------------------------------
-- Function grants: authenticated may call the public RPCs; internal helpers
-- stay private. Every RPC enforces identity, permission and location access.
-- ---------------------------------------------------------------------------

revoke all on function public.open_pos_shift(uuid, numeric, text)
  from public, anon, authenticated;
revoke all on function public.record_pos_cash_movement(uuid, text, numeric, text, text)
  from public, anon, authenticated;
revoke all on function public.close_pos_shift(uuid, numeric, text, text)
  from public, anon, authenticated;
revoke all on function public.complete_sale(uuid, jsonb, jsonb, text, text, text, text, text)
  from public, anon, authenticated;
revoke all on function public.void_sale(uuid, text, text)
  from public, anon, authenticated;
revoke all on function public.create_sale_return(uuid, jsonb, jsonb, text, text)
  from public, anon, authenticated;
revoke all on function public.get_pos_shift_summary(uuid)
  from public, anon, authenticated;

grant execute on function public.open_pos_shift(uuid, numeric, text)
  to authenticated;
grant execute on function public.record_pos_cash_movement(uuid, text, numeric, text, text)
  to authenticated;
grant execute on function public.close_pos_shift(uuid, numeric, text, text)
  to authenticated;
grant execute on function public.complete_sale(uuid, jsonb, jsonb, text, text, text, text, text)
  to authenticated;
grant execute on function public.void_sale(uuid, text, text)
  to authenticated;
grant execute on function public.create_sale_return(uuid, jsonb, jsonb, text, text)
  to authenticated;
grant execute on function public.get_pos_shift_summary(uuid)
  to authenticated;
