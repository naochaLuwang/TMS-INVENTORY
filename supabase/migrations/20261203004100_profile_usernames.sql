-- Staff usernames.
--
-- Supabase Auth still stores an email; staff accounts use a synthetic
-- username@STAFF_EMAIL_DOMAIN address. The username is the stable login label
-- shown in the admin console and is unique case-insensitively.

alter table public.profiles add column username text;

update public.profiles
set username = left(
  case
    when length(
      btrim(
        regexp_replace(
          lower(split_part(coalesce(email, ''), '@', 1)),
          '[^a-z0-9._-]', '-', 'g'
        ),
        '._-'
      )
    ) >= 3
    then btrim(
      regexp_replace(
        lower(split_part(coalesce(email, ''), '@', 1)),
        '[^a-z0-9._-]', '-', 'g'
      ),
      '._-'
    )
    else 'user-' || left(id::text, 8)
  end,
  32
)
where username is null;

with ranked as (
  select
    id,
    username,
    row_number() over (
      partition by lower(username)
      order by created_at, id
    ) as position
  from public.profiles
)
update public.profiles p
set username = left(r.username, 23) || '-' || left(p.id::text, 8)
from ranked r
where p.id = r.id and r.position > 1;

alter table public.profiles
  alter column username set not null,
  add constraint profiles_username_format
    check (
      username = lower(username)
      and username ~ '^[a-z0-9._-]{3,32}$'
    );

create unique index profiles_username_key
  on public.profiles (lower(username));

create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_username text;
begin
  v_username := lower(btrim(coalesce(
    new.raw_user_meta_data ->> 'username',
    split_part(coalesce(new.email, new.id::text), '@', 1)
  )));
  v_username := btrim(
    regexp_replace(v_username, '[^a-z0-9._-]', '-', 'g'), '._-'
  );
  if length(v_username) < 3 then
    v_username := 'user-' || left(new.id::text, 8);
  end if;
  v_username := left(v_username, 32);

  insert into public.profiles (id, full_name, email, username)
  values (
    new.id,
    new.raw_user_meta_data ->> 'full_name',
    new.email,
    v_username
  )
  on conflict (id) do nothing;
  return new;
end;
$$;
