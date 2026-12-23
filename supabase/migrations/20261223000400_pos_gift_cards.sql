-- Gift Cards & Store Credit Vouchers + POS tender support

create table if not exists public.pos_gift_cards (
  id uuid primary key default gen_random_uuid(),
  code text not null,
  initial_amount numeric(12, 2) not null check (initial_amount > 0),
  balance numeric(12, 2) not null check (balance >= 0),
  issued_to_name text null,
  issued_to_phone text null,
  expires_at timestamptz null,
  is_active boolean not null default true,
  created_by uuid null references public.profiles (id) on delete set null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create unique index if not exists pos_gift_cards_code_uidx
  on public.pos_gift_cards (upper(btrim(code)));

drop trigger if exists pos_gift_cards_set_updated_at on public.pos_gift_cards;
create trigger pos_gift_cards_set_updated_at
before update on public.pos_gift_cards
for each row execute function app.set_updated_at();

create table if not exists public.pos_gift_card_txns (
  id uuid primary key default gen_random_uuid(),
  gift_card_id uuid not null references public.pos_gift_cards (id) on delete cascade,
  sale_id uuid null references public.sales (id) on delete set null,
  txn_type text not null check (txn_type in ('issue', 'redeem', 'refund', 'adjust')),
  amount numeric(12, 2) not null,
  balance_after numeric(12, 2) not null,
  note text null,
  created_by uuid null references public.profiles (id) on delete set null,
  created_at timestamptz not null default now()
);

alter table public.pos_gift_cards enable row level security;
alter table public.pos_gift_card_txns enable row level security;

drop policy if exists pos_gift_cards_select on public.pos_gift_cards;
create policy pos_gift_cards_select on public.pos_gift_cards
for select to authenticated
using (
  app.is_active_user()
  and (
    app.has_permission('admin.roles')
    or app.has_permission('pos.sell')
    or app.has_permission('pos.read')
  )
);

drop policy if exists pos_gift_card_txns_select on public.pos_gift_card_txns;
create policy pos_gift_card_txns_select on public.pos_gift_card_txns
for select to authenticated
using (
  app.is_active_user()
  and (
    app.has_permission('admin.roles')
    or app.has_permission('pos.sell')
    or app.has_permission('pos.read')
  )
);

revoke all on table public.pos_gift_cards from public, anon, authenticated;
grant select on table public.pos_gift_cards to authenticated;
revoke all on table public.pos_gift_card_txns from public, anon, authenticated;
grant select on table public.pos_gift_card_txns to authenticated;

create or replace function public.admin_create_gift_card(
  p_code text default null,
  p_initial_amount numeric default 0,
  p_issued_to_name text default null,
  p_issued_to_phone text default null,
  p_expires_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text := upper(nullif(btrim(coalesce(p_code, '')), ''));
  v_amt numeric(12, 2) := round(coalesce(p_initial_amount, 0), 2);
  v_name text := nullif(btrim(coalesce(p_issued_to_name, '')), '');
  v_phone text := nullif(btrim(coalesce(p_issued_to_phone, '')), '');
  v_row public.pos_gift_cards%rowtype;
begin
  if not app.is_active_user() or not app.has_permission('admin.roles') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_amt <= 0 then
    raise exception 'VALIDATION_FAILED: amount must be > 0' using errcode = 'P0001';
  end if;
  if v_code is null then
    v_code := 'GC-' || upper(substr(replace(gen_random_uuid()::text, '-', ''), 1, 8));
  elsif length(v_code) > 32 then
    raise exception 'VALIDATION_FAILED: gift card code must be 32 chars or fewer' using errcode = 'P0001';
  end if;

  insert into public.pos_gift_cards (
    code, initial_amount, balance, issued_to_name, issued_to_phone, expires_at, created_by
  )
  values (
    v_code, v_amt, v_amt, v_name, v_phone, p_expires_at, app.actor_id()
  )
  returning * into v_row;

  insert into public.pos_gift_card_txns (
    gift_card_id, txn_type, amount, balance_after, note, created_by
  )
  values (
    v_row.id, 'issue', v_amt, v_amt, 'Gift card issued', app.actor_id()
  );

  return jsonb_build_object(
    'id', v_row.id,
    'code', v_row.code,
    'balance', v_row.balance
  );
exception
  when unique_violation then
    raise exception 'CONFLICT: gift card code already exists' using errcode = 'P0001';
end;
$$;

revoke all on function public.admin_create_gift_card(text, numeric, text, text, timestamptz) from public;
grant execute on function public.admin_create_gift_card(text, numeric, text, text, timestamptz) to authenticated;

create or replace function public.validate_pos_gift_card(p_code text)
returns jsonb
language plpgsql
security definer
set search_path = ''
stable
as $$
declare
  v_code text := upper(nullif(btrim(coalesce(p_code, '')), ''));
  v_row public.pos_gift_cards%rowtype;
begin
  if not app.is_active_user() or not app.has_permission('pos.sell') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_code is null then
    raise exception 'VALIDATION_FAILED: enter a gift card code' using errcode = 'P0001';
  end if;

  select * into v_row
  from public.pos_gift_cards
  where upper(btrim(code)) = v_code;
  if not found then
    raise exception 'NOT_FOUND: gift card not found' using errcode = 'P0001';
  end if;
  if not v_row.is_active then
    raise exception 'VALIDATION_FAILED: gift card is inactive' using errcode = 'P0001';
  end if;
  if v_row.expires_at is not null and now() > v_row.expires_at then
    raise exception 'VALIDATION_FAILED: gift card has expired' using errcode = 'P0001';
  end if;
  if v_row.balance <= 0 then
    raise exception 'VALIDATION_FAILED: gift card has zero balance' using errcode = 'P0001';
  end if;

  return jsonb_build_object(
    'id', v_row.id,
    'code', v_row.code,
    'balance', v_row.balance,
    'issued_to_name', v_row.issued_to_name
  );
end;
$$;

revoke all on function public.validate_pos_gift_card(text) from public;
grant execute on function public.validate_pos_gift_card(text) to authenticated;

create or replace function public.pos_redeem_gift_card(
  p_gift_card_id uuid,
  p_amount numeric,
  p_sale_id uuid default null,
  p_note text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_amt numeric(12, 2) := round(coalesce(p_amount, 0), 2);
  v_row public.pos_gift_cards%rowtype;
  v_next numeric(12, 2);
begin
  if not app.is_active_user() or not app.has_permission('pos.sell') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_amt <= 0 then
    raise exception 'VALIDATION_FAILED: redemption amount must be > 0' using errcode = 'P0001';
  end if;

  select * into v_row
  from public.pos_gift_cards
  where id = p_gift_card_id
  for update;
  if not found then
    raise exception 'NOT_FOUND: gift card' using errcode = 'P0001';
  end if;
  if not v_row.is_active then
    raise exception 'VALIDATION_FAILED: gift card is inactive' using errcode = 'P0001';
  end if;
  if v_row.expires_at is not null and now() > v_row.expires_at then
    raise exception 'VALIDATION_FAILED: gift card has expired' using errcode = 'P0001';
  end if;
  if v_row.balance < v_amt then
    raise exception 'VALIDATION_FAILED: insufficient gift card balance' using errcode = 'P0001';
  end if;

  v_next := round(v_row.balance - v_amt, 2);
  update public.pos_gift_cards
  set balance = v_next
  where id = p_gift_card_id;

  insert into public.pos_gift_card_txns (
    gift_card_id, sale_id, txn_type, amount, balance_after, note, created_by
  )
  values (
    p_gift_card_id, p_sale_id, 'redeem', -v_amt, v_next, p_note, app.actor_id()
  );

  return jsonb_build_object('balance_after', v_next);
end;
$$;

revoke all on function public.pos_redeem_gift_card(uuid, numeric, uuid, text) from public;
grant execute on function public.pos_redeem_gift_card(uuid, numeric, uuid, text) to authenticated;

alter table public.sale_tenders
  drop constraint if exists sale_tenders_method_check;
alter table public.sale_tenders
  add constraint sale_tenders_method_check
  check (method in ('cash', 'upi', 'card', 'mwallet', 'mcoins', 'gift_card'));

do $$
declare
  v_def text;
begin
  select pg_get_functiondef(p.oid) into v_def
  from pg_proc p
  join pg_namespace n on n.oid = p.pronamespace
  where n.nspname = 'public' and p.proname = 'complete_sale'
  order by p.oid desc
  limit 1;

  if v_def is not null and position('''gift_card''' in v_def) = 0 then
    v_def := replace(
      v_def,
      '(''cash'', ''upi'', ''card'', ''mwallet'', ''mcoins'')',
      '(''cash'', ''upi'', ''card'', ''mwallet'', ''mcoins'', ''gift_card'')'
    );
    execute v_def;
  end if;
end $$;
