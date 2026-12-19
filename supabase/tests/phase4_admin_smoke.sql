-- Phase 3.6 admin staff provisioning smoke test. Runs inside a transaction and
-- rolls back.
--
--   set -a; source .env.local; set +a
--   psql "$DATABASE_URL" -v ON_ERROR_STOP=1 -f supabase/tests/phase4_admin_smoke.sql

begin;

create temp table results (check_name text, passed boolean, detail text) on commit drop;
grant all on results to authenticated;

insert into auth.users (
  id, instance_id, aud, role, email, encrypted_password,
  email_confirmed_at, created_at, updated_at
) values
  ('a1111111-1111-4111-8111-111111111111', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'p36-admin@test.local', '', now(), now(), now()),
  ('a2222222-2222-4222-8222-222222222222', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'p36-branch@test.local', '', now(), now(), now()),
  ('a3333333-3333-4333-8333-333333333333', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'p36-target@test.local', '', now(), now(), now()),
  ('a4444444-4444-4444-8444-444444444444', '00000000-0000-0000-0000-000000000000',
   'authenticated', 'authenticated', 'p36-owner@test.local', '', now(), now(), now());

insert into public.user_roles (user_id, role_id)
select u.id, r.id
from (values
  ('a1111111-1111-4111-8111-111111111111'::uuid, 'super_admin'),
  ('a2222222-2222-4222-8222-222222222222'::uuid, 'branch_associate')
) as u(id, role_code)
join public.roles r on r.code = u.role_code;

insert into public.locations (id, code, name, type)
values
  ('b1111111-1111-4111-8111-111111111111', 'P36-A', 'Admin Branch A', 'branch'),
  ('b2222222-2222-4222-8222-222222222222', 'P36-B', 'Admin Branch B', 'branch');

insert into public.user_locations (user_id, location_id) values
  ('a1111111-1111-4111-8111-111111111111', 'b1111111-1111-4111-8111-111111111111'),
  ('a2222222-2222-4222-8222-222222222222', 'b1111111-1111-4111-8111-111111111111');

insert into results
select 'anon cannot execute the staff RPC',
  not has_function_privilege(
    'anon',
    'public.admin_upsert_staff(uuid,text,text[],uuid[],boolean)',
    'EXECUTE'
  ),
  'execute granted to authenticated only';

-- A branch associate cannot assign roles.
set local role authenticated;
select set_config('request.jwt.claims',
  '{"sub":"a2222222-2222-4222-8222-222222222222","role":"authenticated"}', true);

do $$
begin
  perform public.admin_upsert_staff(
    'a3333333-3333-4333-8333-333333333333', 'Target', array['viewer'],
    array['b1111111-1111-4111-8111-111111111111'::uuid], true);
  insert into results values ('non-admin cannot provision staff', false, 'no error');
exception when others then
  insert into results values ('non-admin cannot provision staff',
    sqlerrm like 'FORBIDDEN%', sqlerrm);
end $$;

-- Admin creates access for a new profile.
select set_config('request.jwt.claims',
  '{"sub":"a1111111-1111-4111-8111-111111111111","role":"authenticated"}', true);

select public.admin_upsert_staff(
  'a3333333-3333-4333-8333-333333333333', 'Target User', array['branch_associate'],
  array['b1111111-1111-4111-8111-111111111111'::uuid], true);

insert into results
select 'admin assigns role and location',
  exists (
    select 1 from public.user_roles ur
    join public.roles r on r.id = ur.role_id
    where ur.user_id = 'a3333333-3333-4333-8333-333333333333' and r.code = 'branch_associate'
  )
  and exists (
    select 1 from public.user_locations
    where user_id = 'a3333333-3333-4333-8333-333333333333'
      and location_id = 'b1111111-1111-4111-8111-111111111111'
  )
  and (select full_name = 'Target User' from public.profiles
       where id = 'a3333333-3333-4333-8333-333333333333'),
  'role, location and name set';

insert into results
select 'create is audited with the actor',
  exists (
    select 1 from public.audit_logs
    where action = 'staff.create'
      and entity_type = 'profile'
      and entity_id = 'a3333333-3333-4333-8333-333333333333'
      and actor_id = 'a1111111-1111-4111-8111-111111111111'
  ),
  'audit row written';

-- Replacing access removes the previous rows.
select public.admin_upsert_staff(
  'a3333333-3333-4333-8333-333333333333', 'Target User', array['branch_manager'],
  array['b2222222-2222-4222-8222-222222222222'::uuid], true);

insert into results
select 'access replacement is atomic',
  exists (
    select 1 from public.user_roles ur
    join public.roles r on r.id = ur.role_id
    where ur.user_id = 'a3333333-3333-4333-8333-333333333333' and r.code = 'branch_manager'
  )
  and not exists (
    select 1 from public.user_roles ur
    join public.roles r on r.id = ur.role_id
    where ur.user_id = 'a3333333-3333-4333-8333-333333333333' and r.code = 'branch_associate'
  )
  and exists (
    select 1 from public.user_locations
    where user_id = 'a3333333-3333-4333-8333-333333333333'
      and location_id = 'b2222222-2222-4222-8222-222222222222'
  )
  and not exists (
    select 1 from public.user_locations
    where user_id = 'a3333333-3333-4333-8333-333333333333'
      and location_id = 'b1111111-1111-4111-8111-111111111111'
  ),
  'old role and location removed';

-- Unknown role and missing location are rejected.
do $$
begin
  perform public.admin_upsert_staff(
    'a3333333-3333-4333-8333-333333333333', 'Target User', array['not_a_role'],
    array['b1111111-1111-4111-8111-111111111111'::uuid], true);
  insert into results values ('unknown role rejected', false, 'no error');
exception when others then
  insert into results values ('unknown role rejected',
    sqlerrm like 'VALIDATION_FAILED%', sqlerrm);
end $$;

do $$
begin
  perform public.admin_upsert_staff(
    'a3333333-3333-4333-8333-333333333333', 'Target User', array['viewer'],
    array[]::uuid[], true);
  insert into results values ('user needs a location', false, 'no error');
exception when others then
  insert into results values ('user needs a location',
    sqlerrm like 'VALIDATION_FAILED%', sqlerrm);
end $$;

do $$
begin
  perform public.admin_upsert_staff(
    'a3333333-3333-4333-8333-333333333333', 'Target User', array['viewer'],
    array['b1111111-1111-4111-8111-111111111111'::uuid,
          'b2222222-2222-4222-8222-222222222222'::uuid], true);
  insert into results values ('one location per account enforced', false, 'no error');
exception when others then
  insert into results values ('one location per account enforced',
    sqlerrm like 'VALIDATION_FAILED%', sqlerrm);
end $$;

-- Deactivation is reflected on the profile.
select public.admin_upsert_staff(
  'a3333333-3333-4333-8333-333333333333', 'Target User', array['branch_manager'],
  array['b2222222-2222-4222-8222-222222222222'::uuid], false);

insert into results
select 'admin deactivates a staff account',
  (select not is_active from public.profiles
   where id = 'a3333333-3333-4333-8333-333333333333')
  and exists (
    select 1 from public.audit_logs
    where action = 'staff.update'
      and entity_id = 'a3333333-3333-4333-8333-333333333333'
      and after ->> 'is_active' = 'false'
  ),
  'profile inactive and audited';

-- Admin cannot lock themselves out.
do $$
begin
  perform public.admin_upsert_staff(
    'a1111111-1111-4111-8111-111111111111', 'Admin', array['super_admin'],
    array['b1111111-1111-4111-8111-111111111111'::uuid], false);
  insert into results values ('admin cannot deactivate self', false, 'no error');
exception when others then
  insert into results values ('admin cannot deactivate self',
    sqlerrm like 'CONFLICT%', sqlerrm);
end $$;

-- The last owner cannot be deactivated.
select public.admin_upsert_staff(
  'a4444444-4444-4444-8444-444444444444', 'Owner', array['owner'],
  array['b1111111-1111-4111-8111-111111111111'::uuid], true);

-- Make the test owner the only active owner, then try to deactivate them.
reset role;
update public.profiles p
set is_active = false
where p.id <> 'a4444444-4444-4444-8444-444444444444'
  and exists (
    select 1 from public.user_roles ur
    join public.roles r on r.id = ur.role_id
    where ur.user_id = p.id and r.code = 'owner'
  );
set local role authenticated;

do $$
begin
  perform public.admin_upsert_staff(
    'a4444444-4444-4444-8444-444444444444', 'Owner', array['owner'],
    array['b1111111-1111-4111-8111-111111111111'::uuid], false);
  insert into results values ('last owner is protected', false, 'no error');
exception when others then
  insert into results values ('last owner is protected',
    sqlerrm like 'CONFLICT%', sqlerrm);
end $$;

select check_name, passed, detail from results order by check_name;
rollback;
