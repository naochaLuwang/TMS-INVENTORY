-- End-of-Day (EOD) Owner Digest notification generator + optional nightly pg_cron

create or replace function public.generate_eod_digest_notifications(
  p_day date default ((now() at time zone 'Asia/Kolkata')::date)
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_start timestamptz := (p_day::timestamp at time zone 'Asia/Kolkata');
  v_end timestamptz := ((p_day + 1)::timestamp at time zone 'Asia/Kolkata');
  v_bills integer := 0;
  v_sales numeric(14, 2) := 0;
  v_returns numeric(14, 2) := 0;
  v_voids integer := 0;
  v_net numeric(14, 2) := 0;
  v_href text := '/reports/eod?day=' || to_char(p_day, 'YYYY-MM-DD');
  v_title text := 'EOD Digest · ' || to_char(p_day, 'DD Mon YYYY');
  v_body text;
  v_inserted integer := 0;
  v_user record;
begin
  -- Allow pg_cron / postgres superuser, or an authenticated admin/owner
  if auth.uid() is not null then
    if not app.is_active_user() or not app.has_permission('admin.roles') then
      raise exception 'FORBIDDEN' using errcode = 'P0001';
    end if;
  end if;

  select
    count(*)::integer,
    coalesce(sum(s.grand_total), 0)::numeric(14, 2)
  into v_bills, v_sales
  from public.sales s
  where s.status = 'completed'
    and s.created_at >= v_start
    and s.created_at < v_end;

  select coalesce(sum(r.refund_total), 0)::numeric(14, 2)
  into v_returns
  from public.sales_returns r
  where r.created_at >= v_start
    and r.created_at < v_end;

  select count(*)::integer
  into v_voids
  from public.sales s
  where s.status = 'voided'
    and s.voided_at >= v_start
    and s.voided_at < v_end;

  v_net := greatest(0, v_sales - v_returns);
  v_body := format(
    '%s bills · Gross ₹%s · Returns ₹%s · Net ₹%s · %s void(s)',
    v_bills,
    to_char(v_sales, 'FM999999990.00'),
    to_char(v_returns, 'FM999999990.00'),
    to_char(v_net, 'FM999999990.00'),
    v_voids
  );

  for v_user in
    select distinct p.id
    from public.profiles p
    join public.roles r on r.id = p.role_id
    where p.is_active = true
      and r.code in ('owner', 'admin')
  loop
    if not exists (
      select 1
      from public.notifications n
      where n.user_id = v_user.id
        and n.kind = 'eod_digest'
        and n.href = v_href
    ) then
      insert into public.notifications (user_id, kind, title, body, href)
      values (v_user.id, 'eod_digest', v_title, v_body, v_href);
      v_inserted := v_inserted + 1;
    end if;
  end loop;

  return jsonb_build_object(
    'day', to_char(p_day, 'YYYY-MM-DD'),
    'bills', v_bills,
    'net_sales', v_net,
    'notifications_sent', v_inserted
  );
end;
$$;

revoke all on function public.generate_eod_digest_notifications(date) from public;
grant execute on function public.generate_eod_digest_notifications(date) to authenticated;

do $$
begin
  if exists (select 1 from pg_extension where extname = 'pg_cron') then
    perform cron.unschedule('tms-nightly-eod-digest')
    where exists (
      select 1 from cron.job where jobname = 'tms-nightly-eod-digest'
    );
    -- 16:30 UTC = 22:00 IST nightly
    perform cron.schedule(
      'tms-nightly-eod-digest',
      '30 16 * * *',
      $cron$select public.generate_eod_digest_notifications();$cron$
    );
  end if;
exception
  when others then
    null;
end $$;
