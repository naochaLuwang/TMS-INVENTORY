-- Phase 1.2 — RLS and grants.

alter table public.profiles enable row level security;
alter table public.roles enable row level security;
alter table public.permissions enable row level security;
alter table public.role_permissions enable row level security;
alter table public.user_roles enable row level security;
alter table public.locations enable row level security;
alter table public.user_locations enable row level security;
alter table public.storage_bins enable row level security;
alter table public.audit_logs enable row level security;
alter table public.brands enable row level security;
alter table public.categories enable row level security;
alter table public.products enable row level security;
alter table public.product_variants enable row level security;
alter table public.product_barcodes enable row level security;
alter table public.product_batches enable row level security;
alter table public.inventory_balances enable row level security;
alter table public.inventory_movements enable row level security;
alter table public.stock_reservations enable row level security;

-- Start from nothing, then grant deliberately. Stock tables stay read-only.
revoke all on all tables in schema public from anon, authenticated;

grant select on public.profiles, public.roles, public.permissions,
  public.role_permissions, public.user_roles, public.locations,
  public.user_locations, public.storage_bins, public.audit_logs,
  public.brands, public.categories, public.products, public.product_variants,
  public.product_barcodes, public.product_batches, public.inventory_balances,
  public.inventory_movements, public.stock_reservations
to authenticated;

grant insert, update on public.brands, public.categories, public.products,
  public.product_variants, public.product_barcodes, public.product_batches,
  public.locations, public.storage_bins
to authenticated;

-- Profiles: own row; admins can see all.
create policy profiles_select on public.profiles
for select to authenticated
using (id = auth.uid() or app.has_permission('admin.roles'));

create policy profiles_update_own on public.profiles
for update to authenticated
using (id = auth.uid())
with check (id = auth.uid());

-- RBAC tables readable to authenticated; only admins can mutate.
create policy roles_select on public.roles
for select to authenticated using (true);

create policy permissions_select on public.permissions
for select to authenticated using (true);

create policy role_permissions_select on public.role_permissions
for select to authenticated using (true);

create policy user_roles_select on public.user_roles
for select to authenticated
using (user_id = auth.uid() or app.has_permission('admin.roles'));

create policy user_locations_select on public.user_locations
for select to authenticated
using (user_id = auth.uid() or app.has_permission('admin.roles'));

-- Locations and bins are scoped to the caller's assignments.
create policy locations_select on public.locations
for select to authenticated
using (is_active and app.has_location_access(id));

create policy locations_write on public.locations
for insert to authenticated
with check (app.has_permission('locations.write'));

create policy locations_update on public.locations
for update to authenticated
using (app.has_permission('locations.write'))
with check (app.has_permission('locations.write'));

create policy storage_bins_select on public.storage_bins
for select to authenticated
using (app.has_location_access(location_id));

create policy storage_bins_write on public.storage_bins
for insert to authenticated
with check (
  app.has_permission('locations.write') and app.has_location_access(location_id)
);

create policy storage_bins_update on public.storage_bins
for update to authenticated
using (app.has_permission('locations.write') and app.has_location_access(location_id))
with check (app.has_permission('locations.write') and app.has_location_access(location_id));

-- Catalogue: readable to all staff, writable with permission.
create policy brands_select on public.brands
for select to authenticated using (true);
create policy brands_write on public.brands
for insert to authenticated with check (app.has_permission('catalog.write'));
create policy brands_update on public.brands
for update to authenticated
using (app.has_permission('catalog.write'))
with check (app.has_permission('catalog.write'));

create policy categories_select on public.categories
for select to authenticated using (true);
create policy categories_write on public.categories
for insert to authenticated with check (app.has_permission('catalog.write'));
create policy categories_update on public.categories
for update to authenticated
using (app.has_permission('catalog.write'))
with check (app.has_permission('catalog.write'));

create policy products_select on public.products
for select to authenticated using (true);
create policy products_write on public.products
for insert to authenticated with check (app.has_permission('catalog.write'));
create policy products_update on public.products
for update to authenticated
using (app.has_permission('catalog.write'))
with check (app.has_permission('catalog.write'));

create policy product_variants_select on public.product_variants
for select to authenticated using (true);
create policy product_variants_write on public.product_variants
for insert to authenticated with check (app.has_permission('catalog.write'));
create policy product_variants_update on public.product_variants
for update to authenticated
using (app.has_permission('catalog.write'))
with check (app.has_permission('catalog.write'));

create policy product_barcodes_select on public.product_barcodes
for select to authenticated using (true);
create policy product_barcodes_write on public.product_barcodes
for insert to authenticated with check (app.has_permission('catalog.write'));

create policy product_batches_select on public.product_batches
for select to authenticated using (true);
create policy product_batches_write on public.product_batches
for insert to authenticated with check (app.has_permission('catalog.write'));

-- Inventory: read within location scope, never write directly.
create policy inventory_balances_select on public.inventory_balances
for select to authenticated
using (app.has_location_access(location_id));

create policy inventory_movements_select on public.inventory_movements
for select to authenticated
using (app.has_location_access(location_id));

create policy stock_reservations_select on public.stock_reservations
for select to authenticated
using (app.has_location_access(location_id));

create policy audit_logs_select on public.audit_logs
for select to authenticated
using (app.has_permission('audit.read'));
