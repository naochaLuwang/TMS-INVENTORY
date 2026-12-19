-- Phase 4.4 — notification centre and approval inbox.
--
-- Per-user notification rows with a dedupe key. Documents are the source of
-- truth; notifications are derived rows written by triggers in the same
-- transaction as the document change, so an approval never happens silently.
-- Delivery adapters (email/WhatsApp/push) are channels, not built here.
--
-- Producers for this slice: stock adjustments and stock conversions.
--   * submitted -> every user who can approve at that location (not the requester)
--   * posted/rejected -> the requester (not the deciding actor)
-- Clients can only read their own rows and mark them read.

-- ---------------------------------------------------------------------------
-- Schema
-- ---------------------------------------------------------------------------

create table public.notifications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  kind text not null,
  title text not null,
  body text,
  href text,
  entity_type text,
  entity_id uuid,
  dedupe_key text not null,
  read_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, dedupe_key)
);

create index idx_notifications_user_created
  on public.notifications (user_id, created_at desc);
create index idx_notifications_user_unread
  on public.notifications (user_id) where read_at is null;

-- ---------------------------------------------------------------------------
-- RLS and grants: own rows only; clients may update read_at and nothing else.
-- Writes come from definer triggers.
-- ---------------------------------------------------------------------------

alter table public.notifications enable row level security;

create policy notifications_select_own on public.notifications
  for select to authenticated
  using (user_id = auth.uid());

create policy notifications_update_own on public.notifications
  for update to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid());

revoke all on public.notifications from public, anon, authenticated;
grant select on public.notifications to authenticated;
grant update (read_at) on public.notifications to authenticated;

-- ---------------------------------------------------------------------------
-- app.notify: deduplicated insert, callable only by definer code (triggers).
-- ---------------------------------------------------------------------------

create or replace function app.notify(
  p_user_id uuid,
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
  values (
    p_user_id, p_kind, p_title, p_body, p_href, p_entity_type, p_entity_id,
    p_dedupe_key
  )
  on conflict (user_id, dedupe_key) do nothing;
$$;

revoke execute on function app.notify(uuid, text, text, text, text, text, uuid, text)
  from public, anon, authenticated;

-- ---------------------------------------------------------------------------
-- Adjustment producers
-- ---------------------------------------------------------------------------

create or replace function app.notify_adjustment_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and new.status = 'submitted' then
    insert into public.notifications (
      user_id, kind, title, body, href, entity_type, entity_id, dedupe_key
    )
    select distinct
      ur.user_id,
      'adjustment.submitted',
      'Adjustment ' || new.adjustment_no || ' needs approval',
      new.reason,
      '/stock/adjustments/' || new.id,
      'stock_adjustment',
      new.id,
      'adjustment.submitted:' || new.id
    from public.user_roles ur
    join public.role_permissions rp on rp.role_id = ur.role_id
    join public.permissions p on p.id = rp.permission_id
    join public.user_locations ul on ul.user_id = ur.user_id
    where p.code = 'inventory.adjust.approve'
      and ul.location_id = new.location_id
      and ur.user_id <> new.requested_by
    on conflict (user_id, dedupe_key) do nothing;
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

revoke execute on function app.notify_adjustment_change()
  from public, anon, authenticated;

create trigger notify_adjustment_change
after insert or update of status on public.stock_adjustments
for each row execute function app.notify_adjustment_change();

-- ---------------------------------------------------------------------------
-- Conversion producers
-- ---------------------------------------------------------------------------

create or replace function app.notify_conversion_change()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'INSERT' and new.status = 'submitted' then
    insert into public.notifications (
      user_id, kind, title, body, href, entity_type, entity_id, dedupe_key
    )
    select distinct
      ur.user_id,
      'conversion.submitted',
      'Conversion ' || new.conversion_no || ' needs approval',
      new.reason,
      '/stock/conversions/' || new.id,
      'stock_conversion',
      new.id,
      'conversion.submitted:' || new.id
    from public.user_roles ur
    join public.role_permissions rp on rp.role_id = ur.role_id
    join public.permissions p on p.id = rp.permission_id
    join public.user_locations ul on ul.user_id = ur.user_id
    where p.code = 'inventory.convert.approve'
      and ul.location_id = new.location_id
      and ur.user_id <> new.requested_by
    on conflict (user_id, dedupe_key) do nothing;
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

revoke execute on function app.notify_conversion_change()
  from public, anon, authenticated;

create trigger notify_conversion_change
after insert or update of status on public.stock_conversions
for each row execute function app.notify_conversion_change();
