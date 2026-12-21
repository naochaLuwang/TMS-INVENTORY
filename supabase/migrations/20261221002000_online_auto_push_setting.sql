-- Integration settings table for gating automatic live stock pushes to the online store.
-- Defaults to false so opening stock can be entered gradually without zeroing online stock.

create table if not exists public.integration_settings (
  key text primary key,
  enabled boolean not null default false,
  updated_at timestamptz not null default now()
);

insert into public.integration_settings (key, enabled)
values ('online_stock_auto_push', false)
on conflict (key) do nothing;

drop trigger if exists integration_settings_set_updated_at on public.integration_settings;
create trigger integration_settings_set_updated_at
before update on public.integration_settings
for each row execute function app.set_updated_at();

alter table public.integration_settings enable row level security;

drop policy if exists integration_settings_select on public.integration_settings;
create policy integration_settings_select on public.integration_settings
for select to authenticated
using (app.is_active_user());

drop policy if exists integration_settings_write on public.integration_settings;
create policy integration_settings_write on public.integration_settings
for all to authenticated
using (
  app.is_active_user()
  and (app.has_permission('catalog.write') or app.has_permission('admin.roles'))
)
with check (
  app.is_active_user()
  and (app.has_permission('catalog.write') or app.has_permission('admin.roles'))
);

revoke all on table public.integration_settings from public, anon, authenticated;
grant select, insert, update on table public.integration_settings to authenticated;
