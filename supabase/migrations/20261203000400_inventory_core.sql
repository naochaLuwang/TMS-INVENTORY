-- Phase 1.2 — inventory core: balances, ledger, reservations.

create table public.inventory_balances (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.product_variants (id),
  location_id uuid not null references public.locations (id),
  batch_id uuid references public.product_batches (id),
  bin_id uuid references public.storage_bins (id),
  classification text not null default 'sellable' check (
    classification in (
      'sellable', 'tester', 'gwp', 'sample', 'damaged', 'expired', 'quarantined'
    )
  ),
  on_hand_qty integer not null default 0 check (on_hand_qty >= 0),
  reserved_qty integer not null default 0
    check (reserved_qty >= 0 and reserved_qty <= on_hand_qty),
  avg_unit_cost numeric(14, 4) not null default 0 check (avg_unit_cost >= 0),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index inventory_balances_identity_idx
  on public.inventory_balances (
    variant_id, location_id, batch_id, bin_id, classification
  )
  nulls not distinct;

create index inventory_balances_location_idx
  on public.inventory_balances (location_id);

create index inventory_balances_variant_idx
  on public.inventory_balances (variant_id);

create table public.inventory_movements (
  id uuid primary key default gen_random_uuid(),
  movement_group_id uuid not null default gen_random_uuid(),
  movement_type text not null check (
    movement_type in (
      'opening_balance', 'purchase_receipt', 'sale', 'disposal',
      'purchase_return', 'sales_return', 'transfer_dispatch', 'transfer_receipt',
      'transfer_reject', 'adjustment', 'conversion', 'reversal'
    )
  ),
  classification text not null default 'sellable' check (
    classification in (
      'sellable', 'tester', 'gwp', 'sample', 'damaged', 'expired', 'quarantined'
    )
  ),
  signed_qty integer not null check (signed_qty <> 0),
  variant_id uuid not null references public.product_variants (id),
  location_id uuid not null references public.locations (id),
  source_location_id uuid references public.locations (id),
  destination_location_id uuid references public.locations (id),
  batch_id uuid references public.product_batches (id),
  bin_id uuid references public.storage_bins (id),
  reference_type text,
  reference_id uuid,
  reference_no text,
  actor_id uuid references public.profiles (id),
  reason text,
  idempotency_key text,
  unit_cost numeric(14, 4) check (unit_cost >= 0),
  reverses_movement_id uuid unique references public.inventory_movements (id),
  created_at timestamptz not null default now()
);

create index inventory_movements_balance_idx
  on public.inventory_movements (
    variant_id, location_id, batch_id, bin_id, classification
  );

create index inventory_movements_location_created_idx
  on public.inventory_movements (location_id, created_at desc);

create index inventory_movements_group_idx
  on public.inventory_movements (movement_group_id);

create table public.stock_reservations (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.product_variants (id),
  location_id uuid not null references public.locations (id),
  batch_id uuid references public.product_batches (id),
  qty integer not null check (qty > 0),
  reference_type text not null,
  reference_id uuid not null,
  status text not null default 'active'
    check (status in ('active', 'consumed', 'released', 'expired')),
  expires_at timestamptz,
  created_by uuid references public.profiles (id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index stock_reservations_active_line_idx
  on public.stock_reservations (
    reference_type, reference_id, variant_id, location_id, batch_id
  )
  nulls not distinct
  where status = 'active';

create index stock_reservations_balance_idx
  on public.stock_reservations (variant_id, location_id, status);

create trigger inventory_balances_set_updated_at
before update on public.inventory_balances
for each row execute function app.set_updated_at();

create trigger stock_reservations_set_updated_at
before update on public.stock_reservations
for each row execute function app.set_updated_at();

create trigger inventory_movements_append_only
before update or delete on public.inventory_movements
for each row execute function app.reject_mutation();
