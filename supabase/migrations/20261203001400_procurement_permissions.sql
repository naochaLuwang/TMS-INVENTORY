-- Phase 2 — procurement permissions and role grants.

insert into public.permissions (code, description) values
  ('procurement.read', 'Read suppliers, requisitions, POs, GRNs and returns'),
  ('procurement.write', 'Create and edit procurement documents'),
  ('procurement.approve', 'Approve requisitions and purchase orders'),
  ('procurement.receive', 'Post goods receipts'),
  ('procurement.return', 'Post purchase returns')
on conflict (code) do nothing;

-- owner / super_admin: everything
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
cross join public.permissions p
where r.code in ('owner', 'super_admin')
  and p.code like 'procurement.%'
on conflict do nothing;

-- inventory_manager: full procurement
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.code in (
  'procurement.read', 'procurement.write', 'procurement.approve',
  'procurement.receive', 'procurement.return'
)
where r.code = 'inventory_manager'
on conflict do nothing;

-- procurement_officer: full procurement
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.code in (
  'procurement.read', 'procurement.write', 'procurement.approve',
  'procurement.receive', 'procurement.return'
)
where r.code = 'procurement_officer'
on conflict do nothing;

-- warehouse_manager: write + receive + return (no approval)
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.code in (
  'procurement.read', 'procurement.write', 'procurement.receive',
  'procurement.return'
)
where r.code = 'warehouse_manager'
on conflict do nothing;

-- branch_manager: read + receive
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.code in ('procurement.read', 'procurement.receive')
where r.code = 'branch_manager'
on conflict do nothing;

-- auditor / viewer: read only
insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.code = 'procurement.read'
where r.code in ('auditor', 'viewer')
on conflict do nothing;