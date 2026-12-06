-- Phase 2 — Procurement: suppliers, requisitions, POs, GRNs, returns, landed cost, price history.

create extension if not exists pgcrypto with schema extensions;

-- Suppliers
create table public.suppliers (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  contact_name text,
  email text,
  phone text,
  address text,
  gstin text,
  payment_terms text,
  lead_time_days integer default 0,
  is_active boolean not null default true,
  archived_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger set_updated_at
before update on public.suppliers
for each row execute function app.set_updated_at();

-- Supplier product catalog (pricing, lead time, MOQ)
create table public.supplier_products (
  id uuid primary key default gen_random_uuid(),
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  supplier_sku text,
  last_cost numeric(14,4),
  lead_time_days integer default 0,
  moq integer default 1,
  is_preferred boolean not null default false,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (supplier_id, variant_id)
);

create trigger set_updated_at
before update on public.supplier_products
for each row execute function app.set_updated_at();

-- Purchase Requisitions
create type public.requisition_status as enum (
  'draft', 'submitted', 'approved', 'rejected', 'converted', 'closed'
);

create table public.purchase_requisitions (
  id uuid primary key default gen_random_uuid(),
  requisition_no text not null unique,
  requested_by uuid not null references public.profiles(id),
  requested_for_location_id uuid not null references public.locations(id),
  supplier_id uuid references public.suppliers(id),
  status public.requisition_status not null default 'draft',
  notes text,
  submitted_at timestamptz,
  approved_at timestamptz,
  approved_by uuid references public.profiles(id),
  rejected_at timestamptz,
  rejected_by uuid references public.profiles(id),
  rejected_reason text,
  converted_at timestamptz,
  closed_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger set_updated_at
before update on public.purchase_requisitions
for each row execute function app.set_updated_at();

create table public.purchase_requisition_items (
  id uuid primary key default gen_random_uuid(),
  requisition_id uuid not null references public.purchase_requisitions(id) on delete cascade,
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  qty integer not null check (qty > 0),
  unit_cost numeric(14,4),
  notes text,
  created_at timestamptz not null default now()
);

-- Purchase Orders
create type public.purchase_order_status as enum (
  'draft', 'submitted', 'approved', 'ordered', 'partially_received',
  'received', 'closed', 'cancelled', 'rejected'
);

create table public.purchase_orders (
  id uuid primary key default gen_random_uuid(),
  po_no text not null unique,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  location_id uuid not null references public.locations(id),
  requisition_id uuid references public.purchase_requisitions(id),
  status public.purchase_order_status not null default 'draft',
  order_date date not null default (now() at time zone 'Asia/Kolkata')::date,
  expected_date date,
  terms text,
  notes text,
  submitted_at timestamptz,
  approved_at timestamptz,
  approved_by uuid references public.profiles(id),
  ordered_at timestamptz,
  ordered_by uuid references public.profiles(id),
  closed_at timestamptz,
  closed_by uuid references public.profiles(id),
  cancelled_at timestamptz,
  cancelled_by uuid references public.profiles(id),
  cancelled_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger set_updated_at
before update on public.purchase_orders
for each row execute function app.set_updated_at();

create table public.purchase_order_items (
  id uuid primary key default gen_random_uuid(),
  po_id uuid not null references public.purchase_orders(id) on delete cascade,
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  supplier_product_id uuid references public.supplier_products(id) on delete set null,
  ordered_qty integer not null check (ordered_qty > 0),
  received_qty integer not null default 0,
  accepted_qty integer not null default 0,
  damaged_qty integer not null default 0,
  rejected_qty integer not null default 0,
  unit_cost numeric(14,4) not null,
  tax_rate numeric(5,2) default 0,
  discount numeric(14,4) default 0,
  scheme_type text check (scheme_type in ('none', 'free_qty', 'free_amount', 'discount')),
  scheme_qty integer default 0,
  scheme_value numeric(14,4) default 0,
  notes text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger set_updated_at
before update on public.purchase_order_items
for each row execute function app.set_updated_at();

-- Goods Receipts (GRN)
create type public.grn_status as enum ('draft', 'posted', 'cancelled');

create table public.goods_receipts (
  id uuid primary key default gen_random_uuid(),
  grn_no text not null unique,
  po_id uuid not null references public.purchase_orders(id) on delete restrict,
  location_id uuid not null references public.locations(id),
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  status public.grn_status not null default 'draft',
  receipt_date date not null default (now() at time zone 'Asia/Kolkata')::date,
  supplier_invoice_no text,
  supplier_invoice_date date,
  freight_cost numeric(14,2) default 0,
  duty_cost numeric(14,2) default 0,
  other_charges numeric(14,2) default 0,
  landed_cost_method text not null default 'by_value'
    check (landed_cost_method in ('by_value', 'by_qty')),
  notes text,
  posted_at timestamptz,
  posted_by uuid references public.profiles(id),
  cancelled_at timestamptz,
  cancelled_by uuid references public.profiles(id),
  cancelled_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger set_updated_at
before update on public.goods_receipts
for each row execute function app.set_updated_at();

create table public.goods_receipt_items (
  id uuid primary key default gen_random_uuid(),
  grn_id uuid not null references public.goods_receipts(id) on delete cascade,
  po_item_id uuid not null references public.purchase_order_items(id) on delete restrict,
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  batch_id uuid references public.product_batches(id) on delete set null,
  ordered_qty integer not null,
  accepted_qty integer not null default 0,
  damaged_qty integer not null default 0,
  rejected_qty integer not null default 0,
  unit_cost numeric(14,4) not null,
  tax_rate numeric(5,2) default 0,
  discount numeric(14,4) default 0,
  landed_cost_share numeric(14,4) default 0,
  scheme_type text check (scheme_type in ('none', 'free_qty', 'free_amount', 'discount')),
  scheme_qty integer default 0,
  scheme_value numeric(14,4) default 0,
  quality_status text not null default 'pending'
    check (quality_status in ('pending', 'accepted', 'rejected', 'quarantined')),
  quality_notes text,
  inspected_by uuid references public.profiles(id),
  inspected_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (accepted_qty + damaged_qty + rejected_qty <= ordered_qty)
);

create trigger set_updated_at
before update on public.goods_receipt_items
for each row execute function app.set_updated_at();

-- Purchase Returns
create type public.return_status as enum ('draft', 'posted', 'cancelled');

create table public.purchase_returns (
  id uuid primary key default gen_random_uuid(),
  return_no text not null unique,
  grn_id uuid not null references public.goods_receipts(id) on delete restrict,
  po_id uuid not null references public.purchase_orders(id) on delete restrict,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  location_id uuid not null references public.locations(id),
  status public.return_status not null default 'draft',
  return_date date not null default (now() at time zone 'Asia/Kolkata')::date,
  reason text not null,
  supplier_credit_note_no text,
  notes text,
  posted_at timestamptz,
  posted_by uuid references public.profiles(id),
  cancelled_at timestamptz,
  cancelled_by uuid references public.profiles(id),
  cancelled_reason text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create trigger set_updated_at
before update on public.purchase_returns
for each row execute function app.set_updated_at();

create table public.purchase_return_items (
  id uuid primary key default gen_random_uuid(),
  return_id uuid not null references public.purchase_returns(id) on delete cascade,
  grn_item_id uuid not null references public.goods_receipt_items(id) on delete restrict,
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  batch_id uuid not null references public.product_batches(id) on delete restrict,
  return_qty integer not null check (return_qty > 0),
  unit_cost numeric(14,4) not null,
  reason text,
  created_at timestamptz not null default now()
);

-- Purchase Order Events (audit trail for PO lifecycle)
create table public.purchase_order_events (
  id uuid primary key default gen_random_uuid(),
  po_id uuid not null references public.purchase_orders(id) on delete cascade,
  event_type text not null,
  from_status public.purchase_order_status,
  to_status public.purchase_order_status,
  actor_id uuid references public.profiles(id),
  notes text,
  created_at timestamptz not null default now()
);

-- Price history (from accepted GRN items)
create table public.price_history (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  supplier_id uuid not null references public.suppliers(id) on delete restrict,
  grn_id uuid not null references public.goods_receipts(id) on delete restrict,
  unit_cost numeric(14,4) not null,
  landed_cost numeric(14,4) not null,
  effective_date date not null,
  created_at timestamptz not null default now()
);

create index idx_price_history_variant_date
  on public.price_history (variant_id, effective_date desc);

-- Indexes for procurement
create index idx_supplier_products_variant on public.supplier_products (variant_id);
create index idx_requisition_requested_by on public.purchase_requisitions (requested_by);
create index idx_requisition_location on public.purchase_requisitions (requested_for_location_id);
create index idx_requisition_status on public.purchase_requisitions (status);
create index idx_po_supplier on public.purchase_orders (supplier_id);
create index idx_po_location on public.purchase_orders (location_id);
create index idx_po_status on public.purchase_orders (status);
create index idx_po_requisition on public.purchase_orders (requisition_id);
create index idx_po_items_po on public.purchase_order_items (po_id);
create index idx_grn_po on public.goods_receipts (po_id);
create index idx_grn_location on public.goods_receipts (location_id);
create index idx_grn_supplier on public.goods_receipts (supplier_id);
create index idx_grn_status on public.goods_receipts (status);
create index idx_grn_items_grn on public.goods_receipt_items (grn_id);
create index idx_grn_items_po_item on public.goods_receipt_items (po_item_id);
create index idx_return_grn on public.purchase_returns (grn_id);
create index idx_return_po on public.purchase_returns (po_id);
create index idx_po_events_po on public.purchase_order_events (po_id);

-- RLS
alter table public.suppliers enable row level security;
alter table public.supplier_products enable row level security;
alter table public.purchase_requisitions enable row level security;
alter table public.purchase_requisition_items enable row level security;
alter table public.purchase_orders enable row level security;
alter table public.purchase_order_items enable row level security;
alter table public.goods_receipts enable row level security;
alter table public.goods_receipt_items enable row level security;
alter table public.purchase_returns enable row level security;
alter table public.purchase_return_items enable row level security;
alter table public.purchase_order_events enable row level security;
alter table public.price_history enable row level security;

-- Suppliers: staff with procurement.read can view; procurement.write can manage
create policy suppliers_select on public.suppliers
  for select to authenticated
  using (app.has_permission('procurement.read'));

create policy suppliers_insert on public.suppliers
  for insert to authenticated
  with check (app.has_permission('procurement.write'));

create policy suppliers_update on public.suppliers
  for update to authenticated
  using (app.has_permission('procurement.write'))
  with check (app.has_permission('procurement.write'));

create policy suppliers_delete on public.suppliers
  for delete to authenticated
  using (app.has_permission('procurement.write'));

-- Supplier products
create policy supplier_products_select on public.supplier_products
  for select to authenticated
  using (app.has_permission('procurement.read'));

create policy supplier_products_write on public.supplier_products
  for all to authenticated
  using (app.has_permission('procurement.write'))
  with check (app.has_permission('procurement.write'));

-- Requisitions
create policy requisitions_select on public.purchase_requisitions
  for select to authenticated
  using (
    app.has_permission('procurement.read') and
    app.has_location_access(requested_for_location_id)
  );

create policy requisitions_insert on public.purchase_requisitions
  for insert to authenticated
  with check (
    app.has_permission('procurement.write') and
    app.has_location_access(requested_for_location_id)
  );

create policy requisitions_update on public.purchase_requisitions
  for update to authenticated
  using (
    app.has_permission('procurement.write') and
    app.has_location_access(requested_for_location_id)
  )
  with check (
    app.has_permission('procurement.write') and
    app.has_location_access(requested_for_location_id)
  );

-- Requisition items
create policy req_items_select on public.purchase_requisition_items
  for select to authenticated
  using (app.has_permission('procurement.read'));

create policy req_items_write on public.purchase_requisition_items
  for all to authenticated
  using (app.has_permission('procurement.write'))
  with check (app.has_permission('procurement.write'));

-- Purchase Orders
create policy pos_select on public.purchase_orders
  for select to authenticated
  using (
    app.has_permission('procurement.read') and
    app.has_location_access(location_id)
  );

create policy pos_insert on public.purchase_orders
  for insert to authenticated
  with check (
    app.has_permission('procurement.write') and
    app.has_location_access(location_id)
  );

create policy pos_update on public.purchase_orders
  for update to authenticated
  using (
    app.has_permission('procurement.write') and
    app.has_location_access(location_id)
  )
  with check (
    app.has_permission('procurement.write') and
    app.has_location_access(location_id)
  );

-- PO Items
create policy po_items_select on public.purchase_order_items
  for select to authenticated
  using (app.has_permission('procurement.read'));

create policy po_items_write on public.purchase_order_items
  for all to authenticated
  using (app.has_permission('procurement.write'))
  with check (app.has_permission('procurement.write'));

-- GRNs
create policy grns_select on public.goods_receipts
  for select to authenticated
  using (
    app.has_permission('procurement.read') and
    app.has_location_access(location_id)
  );

create policy grns_insert on public.goods_receipts
  for insert to authenticated
  with check (
    app.has_permission('procurement.write') and
    app.has_location_access(location_id)
  );

create policy grns_update on public.goods_receipts
  for update to authenticated
  using (
    app.has_permission('procurement.write') and
    app.has_location_access(location_id)
  )
  with check (
    app.has_permission('procurement.write') and
    app.has_location_access(location_id)
  );

-- GRN Items
create policy grn_items_select on public.goods_receipt_items
  for select to authenticated
  using (app.has_permission('procurement.read'));

create policy grn_items_write on public.goods_receipt_items
  for all to authenticated
  using (app.has_permission('procurement.write'))
  with check (app.has_permission('procurement.write'));

-- Purchase Returns
create policy returns_select on public.purchase_returns
  for select to authenticated
  using (
    app.has_permission('procurement.read') and
    app.has_location_access(location_id)
  );

create policy returns_insert on public.purchase_returns
  for insert to authenticated
  with check (
    app.has_permission('procurement.write') and
    app.has_location_access(location_id)
  );

create policy returns_update on public.purchase_returns
  for update to authenticated
  using (
    app.has_permission('procurement.write') and
    app.has_location_access(location_id)
  )
  with check (
    app.has_permission('procurement.write') and
    app.has_location_access(location_id)
  );

-- Return Items
create policy return_items_select on public.purchase_return_items
  for select to authenticated
  using (app.has_permission('procurement.read'));

create policy return_items_write on public.purchase_return_items
  for all to authenticated
  using (app.has_permission('procurement.write'))
  with check (app.has_permission('procurement.write'));

-- PO Events
create policy po_events_select on public.purchase_order_events
  for select to authenticated
  using (app.has_permission('procurement.read'));

create policy po_events_insert on public.purchase_order_events
  for insert to authenticated
  with check (app.has_permission('procurement.write'));

-- Price History
create policy price_history_select on public.price_history
  for select to authenticated
  using (app.has_permission('procurement.read'));

-- Grants
revoke all on public.suppliers from public, anon, authenticated;
revoke all on public.supplier_products from public, anon, authenticated;
revoke all on public.purchase_requisitions from public, anon, authenticated;
revoke all on public.purchase_requisition_items from public, anon, authenticated;
revoke all on public.purchase_orders from public, anon, authenticated;
revoke all on public.purchase_order_items from public, anon, authenticated;
revoke all on public.goods_receipts from public, anon, authenticated;
revoke all on public.goods_receipt_items from public, anon, authenticated;
revoke all on public.purchase_returns from public, anon, authenticated;
revoke all on public.purchase_return_items from public, anon, authenticated;
revoke all on public.purchase_order_events from public, anon, authenticated;
revoke all on public.price_history from public, anon, authenticated;

grant select, insert, update on public.suppliers to authenticated;
grant select, insert, update, delete on public.supplier_products to authenticated;
grant select, insert, update on public.purchase_requisitions to authenticated;
grant select, insert, update, delete on public.purchase_requisition_items to authenticated;
grant select, insert, update on public.purchase_orders to authenticated;
grant select, insert, update, delete on public.purchase_order_items to authenticated;
grant select, insert, update on public.goods_receipts to authenticated;
grant select, insert, update, delete on public.goods_receipt_items to authenticated;
grant select, insert, update on public.purchase_returns to authenticated;
grant select, insert, update, delete on public.purchase_return_items to authenticated;
grant select, insert on public.purchase_order_events to authenticated;
grant select on public.price_history to authenticated;