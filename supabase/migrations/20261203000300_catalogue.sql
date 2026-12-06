-- Phase 1.2 — catalogue.

create table public.brands (
  id uuid primary key default gen_random_uuid(),
  name text not null unique,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.categories (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  parent_id uuid references public.categories (id) on delete set null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (parent_id, name)
);

create table public.products (
  id uuid primary key default gen_random_uuid(),
  brand_id uuid references public.brands (id) on delete set null,
  category_id uuid references public.categories (id) on delete set null,
  name text not null,
  description text,
  hsn_code text,
  gst_rate numeric(5, 2) not null default 0 check (gst_rate >= 0 and gst_rate <= 100),
  mrp numeric(14, 2) check (mrp >= 0),
  default_cost numeric(14, 4) check (default_cost >= 0),
  track_batches boolean not null default false,
  track_expiry boolean not null default false,
  min_shelf_life_days integer check (min_shelf_life_days >= 0),
  status text not null default 'active' check (status in ('active', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.product_variants (
  id uuid primary key default gen_random_uuid(),
  product_id uuid not null references public.products (id) on delete cascade,
  sku text not null unique,
  name text not null,
  shade text,
  size text,
  mrp numeric(14, 2) check (mrp >= 0),
  default_cost numeric(14, 4) check (default_cost >= 0),
  photo_path text,
  status text not null default 'active' check (status in ('active', 'archived')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index product_variants_product_idx on public.product_variants (product_id);

create table public.product_barcodes (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.product_variants (id) on delete cascade,
  barcode text not null unique,
  kind text not null default 'manufacturer'
    check (kind in ('manufacturer', 'internal', 'legacy')),
  created_at timestamptz not null default now()
);

create index product_barcodes_variant_idx on public.product_barcodes (variant_id);

create table public.product_batches (
  id uuid primary key default gen_random_uuid(),
  variant_id uuid not null references public.product_variants (id) on delete cascade,
  batch_no text,
  internal_no text,
  manufactured_on date,
  expiry_date date,
  received_at timestamptz,
  supplier_reference text,
  original_qty integer check (original_qty >= 0),
  created_at timestamptz not null default now(),
  check (batch_no is not null or internal_no is not null)
);

create unique index product_batches_variant_batch_no_idx
  on public.product_batches (variant_id, batch_no)
  where batch_no is not null;

create unique index product_batches_variant_internal_no_idx
  on public.product_batches (variant_id, internal_no)
  where internal_no is not null;

create trigger brands_set_updated_at
before update on public.brands
for each row execute function app.set_updated_at();

create trigger categories_set_updated_at
before update on public.categories
for each row execute function app.set_updated_at();

create trigger products_set_updated_at
before update on public.products
for each row execute function app.set_updated_at();

create trigger product_variants_set_updated_at
before update on public.product_variants
for each row execute function app.set_updated_at();
