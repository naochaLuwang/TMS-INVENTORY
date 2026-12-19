-- Phase 4.5 — replenishment.
--
-- Reorder rules per (variant, location) drive a suggestion list: when available
-- sellable stock (non-expired batches, IST date) is at or below the reorder point,
-- the shortfall up to the target quantity is suggested. Acting on a suggestion
-- reuses the existing transfer-request workflow (requested → approved → reserve →
-- pack → dispatch → receive), so no separate replenishment-request document is
-- built: stock_transfers already carries the approval and stock movement.
-- This migration moves no stock.

-- ---------------------------------------------------------------------------
-- Permissions and role grants
-- ---------------------------------------------------------------------------

insert into public.permissions (code, description) values
  ('inventory.replenish', 'Manage reorder rules and view replenishment suggestions')
on conflict (code) do nothing;

insert into public.role_permissions (role_id, permission_id)
select r.id, p.id
from public.roles r
join public.permissions p on p.code = 'inventory.replenish'
where r.code in (
  'owner', 'super_admin', 'inventory_manager', 'warehouse_manager', 'branch_manager'
)
on conflict do nothing;

-- ---------------------------------------------------------------------------
-- Schema
-- ---------------------------------------------------------------------------

create table public.reorder_rules (
  id uuid primary key default gen_random_uuid(),
  location_id uuid not null references public.locations(id),
  variant_id uuid not null references public.product_variants(id) on delete restrict,
  reorder_point integer not null check (reorder_point >= 0),
  target_qty integer not null check (target_qty > 0),
  is_active boolean not null default true,
  created_by uuid not null references public.profiles(id),
  updated_by uuid references public.profiles(id),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint reorder_rules_target_above_point check (target_qty > reorder_point),
  constraint reorder_rules_location_variant_key unique (location_id, variant_id)
);

create trigger set_updated_at
before update on public.reorder_rules
for each row execute function app.set_updated_at();

create index idx_reorder_rules_variant on public.reorder_rules (variant_id);
create index idx_reorder_rules_created_by on public.reorder_rules (created_by);

-- ---------------------------------------------------------------------------
-- RLS and grants: read-only for staff; writes go through set_reorder_rule.
-- ---------------------------------------------------------------------------

alter table public.reorder_rules enable row level security;

create policy reorder_rules_select on public.reorder_rules
  for select to authenticated
  using (
    app.has_permission('inventory.replenish')
    and app.has_location_access(location_id)
  );

revoke all on public.reorder_rules from public, anon, authenticated;
grant select on public.reorder_rules to authenticated;

-- ---------------------------------------------------------------------------
-- set_reorder_rule: create or update the rule for one (location, variant).
-- ---------------------------------------------------------------------------

create or replace function public.set_reorder_rule(
  p_location_id uuid,
  p_variant_id uuid,
  p_reorder_point integer,
  p_target_qty integer,
  p_is_active boolean,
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
  v_old jsonb;
  v_id uuid;
  v_active boolean := coalesce(p_is_active, true);
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;
  if p_location_id is null or p_variant_id is null then
    raise exception 'VALIDATION_FAILED: location and variant required' using errcode = 'P0001';
  end if;
  if p_reorder_point is null or p_reorder_point < 0 then
    raise exception 'VALIDATION_FAILED: reorder point must be zero or more'
      using errcode = 'P0001';
  end if;
  if p_target_qty is null or p_target_qty <= p_reorder_point then
    raise exception 'VALIDATION_FAILED: target must exceed the reorder point'
      using errcode = 'P0001';
  end if;

  if not app.is_active_user() then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if not app.has_permission('inventory.replenish') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if not app.has_location_access(p_location_id) then
    raise exception 'LOCATION_FORBIDDEN' using errcode = 'P0001';
  end if;

  perform 1 from public.locations
  where id = p_location_id
    and is_active
    and not is_system
    and type in ('branch', 'warehouse');
  if not found then
    raise exception 'VALIDATION_FAILED: invalid location' using errcode = 'P0001';
  end if;

  perform 1
  from public.product_variants v
  join public.products p on p.id = v.product_id
  where v.id = p_variant_id
    and v.status = 'active'
    and p.status = 'active';
  if not found then
    raise exception 'NOT_FOUND: variant' using errcode = 'P0001';
  end if;

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'set_reorder_rule',
    p_idempotency_key,
    jsonb_build_object(
      'location_id', p_location_id,
      'variant_id', p_variant_id,
      'reorder_point', p_reorder_point,
      'target_qty', p_target_qty,
      'is_active', v_active
    )
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  select to_jsonb(r) - 'created_at' - 'updated_at' into v_old
  from public.reorder_rules r
  where r.location_id = p_location_id and r.variant_id = p_variant_id;

  insert into public.reorder_rules (
    location_id, variant_id, reorder_point, target_qty, is_active, created_by
  ) values (
    p_location_id, p_variant_id, p_reorder_point, p_target_qty, v_active, app.actor_id()
  )
  on conflict (location_id, variant_id) do update
  set reorder_point = excluded.reorder_point,
      target_qty = excluded.target_qty,
      is_active = excluded.is_active,
      updated_by = app.actor_id()
  returning id into v_id;

  insert into public.audit_logs (
    actor_id, action, entity_type, entity_id, before, after
  ) values (
    app.actor_id(), 'reorder_rule.saved', 'reorder_rule', v_id, v_old,
    jsonb_build_object(
      'location_id', p_location_id,
      'variant_id', p_variant_id,
      'reorder_point', p_reorder_point,
      'target_qty', p_target_qty,
      'is_active', v_active
    )
  );

  v_existing := jsonb_build_object(
    'rule_id', v_id,
    'location_id', p_location_id,
    'variant_id', p_variant_id,
    'reorder_point', p_reorder_point,
    'target_qty', p_target_qty,
    'is_active', v_active
  );
  perform app.complete_idempotent('set_reorder_rule', p_idempotency_key, v_existing);
  return v_existing;
end;
$$;

-- ---------------------------------------------------------------------------
-- list_replenishment_suggestions: active rules at a location whose available
-- sellable stock (non-expired batches, IST date) is at or below the reorder
-- point, with the shortfall up to the target.
-- ---------------------------------------------------------------------------

create or replace function public.list_replenishment_suggestions(
  p_location_id uuid
)
returns table (
  rule_id uuid,
  variant_id uuid,
  sku text,
  product_name text,
  variant_name text,
  available integer,
  reorder_point integer,
  target_qty integer,
  suggested_qty integer
)
language plpgsql
security definer
set search_path = ''
stable
as $$
declare
  v_today date := (now() at time zone 'Asia/Kolkata')::date;
begin
  if not app.is_active_user() then
    raise exception 'UNAUTHENTICATED' using errcode = 'P0001';
  end if;
  if not app.has_permission('inventory.replenish') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if not app.has_location_access(p_location_id) then
    raise exception 'LOCATION_FORBIDDEN' using errcode = 'P0001';
  end if;

  return query
  select
    r.id,
    r.variant_id,
    v.sku,
    p.name,
    v.name,
    coalesce(stock.available, 0)::integer,
    r.reorder_point,
    r.target_qty,
    (r.target_qty - coalesce(stock.available, 0))::integer
  from public.reorder_rules r
  join public.product_variants v on v.id = r.variant_id
  join public.products p on p.id = v.product_id
  left join lateral (
    select sum(b.on_hand_qty - b.reserved_qty) as available
    from public.inventory_balances b
    left join public.product_batches pb on pb.id = b.batch_id
    where b.location_id = p_location_id
      and b.variant_id = r.variant_id
      and b.classification = 'sellable'
      and (pb.expiry_date is null or pb.expiry_date >= v_today)
  ) stock on true
  where r.location_id = p_location_id
    and r.is_active
    and v.status = 'active'
    and p.status = 'active'
    and coalesce(stock.available, 0) <= r.reorder_point
  order by v.sku;
end;
$$;

-- ---------------------------------------------------------------------------
-- Grants
-- ---------------------------------------------------------------------------

revoke all on function public.set_reorder_rule(uuid, uuid, integer, integer, boolean, text)
  from public, anon, authenticated;
revoke all on function public.list_replenishment_suggestions(uuid)
  from public, anon, authenticated;

grant execute on function public.set_reorder_rule(uuid, uuid, integer, integer, boolean, text)
  to authenticated;
grant execute on function public.list_replenishment_suggestions(uuid)
  to authenticated;
