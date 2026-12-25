-- Durable outbox lease-claiming & completion RPCs for integration_outbox.
-- Uses FOR UPDATE SKIP LOCKED + stale-lease recovery so multiple workers never
-- double-process the same outbox event.

create or replace function public.integration_claim_outbox(
  p_limit integer default 50,
  p_lease_seconds integer default 120
)
returns setof public.integration_outbox
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_limit integer := greatest(1, least(coalesce(p_limit, 50), 200));
  v_lease interval := make_interval(secs => greatest(30, coalesce(p_lease_seconds, 120)));
begin
  return query
  with candidates as (
    select o.id
    from public.integration_outbox o
    where (o.status = 'pending' and o.next_attempt_at <= now())
       or (o.status = 'processing' and o.locked_at < now() - v_lease)
    order by o.next_attempt_at asc, o.id asc
    limit v_limit
    for update of o skip locked
  )
  update public.integration_outbox o
  set status = 'processing',
      locked_at = now(),
      attempts = o.attempts + 1
  from candidates c
  where o.id = c.id
  returning o.*;
end;
$$;

revoke all on function public.integration_claim_outbox(integer, integer)
  from public, anon, authenticated;
grant execute on function public.integration_claim_outbox(integer, integer)
  to service_role;

create or replace function public.integration_complete_outbox(
  p_id bigint,
  p_ok boolean,
  p_error text default null,
  p_max_attempts integer default 5
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_max integer := greatest(1, coalesce(p_max_attempts, 5));
begin
  if p_ok then
    update public.integration_outbox
    set status = 'sent',
        sent_at = now(),
        locked_at = null,
        last_error = null
    where id = p_id;
  else
    update public.integration_outbox
    set status = case when attempts >= v_max then 'failed' else 'pending' end,
        locked_at = null,
        last_error = left(coalesce(p_error, 'Unknown error'), 500),
        next_attempt_at = now() + (power(2, least(attempts, 6)) * interval '30 seconds')
    where id = p_id;
  end if;
end;
$$;

revoke all on function public.integration_complete_outbox(bigint, boolean, text, integer)
  from public, anon, authenticated;
grant execute on function public.integration_complete_outbox(bigint, boolean, text, integer)
  to service_role;
