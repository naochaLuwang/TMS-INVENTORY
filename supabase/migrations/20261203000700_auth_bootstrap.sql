-- Phase 1.3 — auth bootstrap and permission wrappers for the server layer.

-- Every admin-created auth user gets a profile row.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  insert into public.profiles (id, full_name, email)
  values (
    new.id,
    new.raw_user_meta_data ->> 'full_name',
    new.email
  )
  on conflict (id) do nothing;
  return new;
end;
$$;

create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- Backfill any users that already existed.
insert into public.profiles (id, full_name, email)
select id, raw_user_meta_data ->> 'full_name', email
from auth.users
on conflict (id) do nothing;

-- Public wrappers so the server layer can check the caller's own rights.
-- They expose only the caller's own permissions, never other users' data.
create or replace function public.has_permission(p_permission text)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app.has_permission(p_permission);
$$;

create or replace function public.has_location_access(p_location_id uuid)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select app.has_location_access(p_location_id);
$$;

revoke all on function public.has_permission(text) from public;
revoke all on function public.has_location_access(uuid) from public;
grant execute on function public.has_permission(text) to authenticated;
grant execute on function public.has_location_access(uuid) to authenticated;
