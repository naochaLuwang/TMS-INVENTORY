-- Phase 1.2 — identity, locations, RBAC, audit.

create table public.profiles (
  id uuid primary key references auth.users (id) on delete cascade,
  full_name text,
  email text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.roles (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  created_at timestamptz not null default now()
);

create table public.permissions (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  description text,
  created_at timestamptz not null default now()
);

create table public.role_permissions (
  role_id uuid not null references public.roles (id) on delete cascade,
  permission_id uuid not null references public.permissions (id) on delete cascade,
  primary key (role_id, permission_id)
);

create table public.user_roles (
  user_id uuid not null references public.profiles (id) on delete cascade,
  role_id uuid not null references public.roles (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, role_id)
);

create table public.locations (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  name text not null,
  type text not null check (
    type in (
      'warehouse',
      'branch',
      'receiving_zone',
      'dispatch_zone',
      'quarantine_zone',
      'in_transit'
    )
  ),
  address text,
  is_active boolean not null default true,
  inventory_frozen boolean not null default false,
  is_system boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index locations_single_in_transit_idx
  on public.locations (type)
  where type = 'in_transit';

create table public.user_locations (
  user_id uuid not null references public.profiles (id) on delete cascade,
  location_id uuid not null references public.locations (id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (user_id, location_id)
);

create table public.storage_bins (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.locations (id) on delete cascade,
  code text not null,
  name text,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (location_id, code)
);

create table public.audit_logs (
  id bigint generated always as identity primary key,
  actor_id uuid references public.profiles (id) on delete set null,
  action text not null,
  entity_type text not null,
  entity_id uuid,
  before jsonb,
  after jsonb,
  reason text,
  correlation_id text,
  created_at timestamptz not null default now()
);

create trigger profiles_set_updated_at
before update on public.profiles
for each row execute function app.set_updated_at();

create trigger locations_set_updated_at
before update on public.locations
for each row execute function app.set_updated_at();

create trigger storage_bins_set_updated_at
before update on public.storage_bins
for each row execute function app.set_updated_at();

create or replace function app.reject_mutation()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  raise exception 'APPEND_ONLY: % is append-only', tg_table_name
    using errcode = 'P0001';
end;
$$;

create trigger audit_logs_append_only
before update or delete on public.audit_logs
for each row execute function app.reject_mutation();

create or replace function app.has_permission(p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles ur
    join public.role_permissions rp on rp.role_id = ur.role_id
    join public.permissions p on p.id = rp.permission_id
    where ur.user_id = auth.uid()
      and p.code = p_permission
  );
$$;

create or replace function app.has_role(p_role text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1
    from public.user_roles ur
    join public.roles r on r.id = ur.role_id
    where ur.user_id = auth.uid()
      and r.code = p_role
  );
$$;

create or replace function app.has_location_access(p_location_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app.has_role('owner')
      or app.has_role('super_admin')
      or exists (
        select 1
        from public.user_locations ul
        where ul.user_id = auth.uid()
          and ul.location_id = p_location_id
      );
$$;

create or replace function app.is_active_user()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.profiles
    where id = auth.uid() and is_active
  );
$$;

grant execute on function app.has_permission(text) to authenticated;
grant execute on function app.has_role(text) to authenticated;
grant execute on function app.has_location_access(uuid) to authenticated;
grant execute on function app.is_active_user() to authenticated;

insert into public.roles (code, name) values
  ('owner', 'Owner'),
  ('super_admin', 'Super Admin'),
  ('inventory_manager', 'Inventory Manager'),
  ('warehouse_manager', 'Warehouse Manager'),
  ('warehouse_associate', 'Warehouse Associate'),
  ('branch_manager', 'Branch Manager'),
  ('branch_associate', 'Branch Associate'),
  ('procurement_officer', 'Procurement Officer'),
  ('auditor', 'Auditor'),
  ('viewer', 'Viewer');

insert into public.permissions (code, description) values
  ('inventory.read', 'Read stock and movements'),
  ('inventory.opening_balance', 'Post opening stock'),
  ('inventory.receive', 'Receive stock'),
  ('inventory.adjust', 'Post stock adjustments'),
  ('inventory.reserve', 'Reserve and release stock'),
  ('inventory.transfer', 'Create and post transfers'),
  ('catalog.read', 'Read catalogue'),
  ('catalog.write', 'Manage catalogue'),
  ('locations.read', 'Read locations'),
  ('locations.write', 'Manage locations'),
  ('audit.read', 'Read audit logs'),
  ('admin.roles', 'Manage roles and assignments');

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
cross join public.permissions p
where r.code in ('owner', 'super_admin');

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.code in (
  'inventory.read', 'inventory.opening_balance', 'inventory.receive',
  'inventory.adjust', 'inventory.reserve', 'inventory.transfer',
  'catalog.read', 'catalog.write', 'locations.read', 'locations.write',
  'audit.read'
)
where r.code = 'inventory_manager';

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.code in (
  'inventory.read', 'inventory.receive', 'inventory.adjust',
  'inventory.reserve', 'inventory.transfer', 'catalog.read', 'locations.read'
)
where r.code = 'warehouse_manager';

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.code in (
  'inventory.read', 'inventory.receive', 'inventory.reserve',
  'catalog.read', 'locations.read'
)
where r.code = 'warehouse_associate';

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.code in (
  'inventory.read', 'inventory.receive', 'inventory.adjust',
  'inventory.reserve', 'catalog.read', 'locations.read'
)
where r.code = 'branch_manager';

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.code in (
  'inventory.read', 'inventory.reserve', 'catalog.read', 'locations.read'
)
where r.code = 'branch_associate';

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.code in (
  'inventory.read', 'inventory.receive', 'catalog.read', 'locations.read'
)
where r.code = 'procurement_officer';

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.code in (
  'inventory.read', 'catalog.read', 'locations.read', 'audit.read'
)
where r.code = 'auditor';

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.code in (
  'inventory.read', 'catalog.read', 'locations.read'
)
where r.code = 'viewer';
