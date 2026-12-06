-- Phase 1.2 — foundation: extensions, private schemas, helpers.

create extension if not exists pgcrypto with schema extensions;

create schema if not exists app;
create schema if not exists private;

revoke all on schema app from public;
revoke all on schema private from public;
grant usage on schema app to authenticated, service_role;

create or replace function app.set_updated_at()
returns trigger
language plpgsql
set search_path = ''
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

create table private.idempotency_keys (
  id uuid primary key default gen_random_uuid(),
  actor_id uuid not null,
  operation text not null,
  key text not null,
  payload_hash text not null,
  status text not null default 'in_progress'
    check (status in ('in_progress', 'completed', 'failed')),
  result jsonb,
  created_at timestamptz not null default now(),
  completed_at timestamptz,
  unique (actor_id, operation, key)
);

revoke all on private.idempotency_keys from public, anon, authenticated;

create or replace function app.actor_id()
returns uuid
language sql
stable
set search_path = ''
as $$
  select coalesce(auth.uid(), '00000000-0000-0000-0000-000000000000'::uuid);
$$;

-- Returns the existing completed result, or 'new' when the caller may proceed.
create or replace function app.begin_idempotent(
  p_operation text,
  p_key text,
  p_payload jsonb
)
returns table (state text, result jsonb)
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_actor uuid := app.actor_id();
  v_hash text := encode(extensions.digest(p_payload::text, 'sha256'), 'hex');
  v_row private.idempotency_keys%rowtype;
begin
  insert into private.idempotency_keys (actor_id, operation, key, payload_hash)
  values (v_actor, p_operation, p_key, v_hash)
  on conflict (actor_id, operation, key) do nothing;

  select * into v_row
  from private.idempotency_keys
  where actor_id = v_actor and operation = p_operation and key = p_key
  for update;

  if v_row.payload_hash <> v_hash then
    raise exception 'IDEMPOTENCY_MISMATCH'
      using errcode = 'P0001';
  end if;

  if v_row.status = 'completed' then
    return query select 'completed'::text, v_row.result;
  elsif v_row.status = 'failed' then
    return query select 'failed'::text, v_row.result;
  else
    return query select 'new'::text, null::jsonb;
  end if;
end;
$$;

create or replace function app.complete_idempotent(
  p_operation text,
  p_key text,
  p_result jsonb
)
returns void
language sql
security definer
set search_path = ''
as $$
  update private.idempotency_keys
  set status = 'completed', result = p_result, completed_at = now()
  where actor_id = app.actor_id()
    and operation = p_operation
    and key = p_key;
$$;
