-- Auto-Promotions Engine (BOGO, Threshold, Brand/Category) — non-stacking with coupons

create table if not exists public.pos_promos (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  promo_type text not null
    check (promo_type in ('bogo', 'threshold_amount', 'threshold_percent', 'brand_percent', 'category_percent')),
  buy_qty integer not null default 2 check (buy_qty >= 1),
  get_qty integer not null default 1 check (get_qty >= 1),
  get_discount_pct numeric(5, 2) not null default 100
    check (get_discount_pct >= 0 and get_discount_pct <= 100),
  min_bill_total numeric(12, 2) not null default 0 check (min_bill_total >= 0),
  discount_value numeric(12, 2) not null default 0 check (discount_value >= 0),
  target_brand text null,
  target_category text null,
  location_id uuid null references public.locations (id) on delete cascade,
  starts_at timestamptz null,
  ends_at timestamptz null,
  is_active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists pos_promos_active_idx
  on public.pos_promos (is_active, location_id);

drop trigger if exists pos_promos_set_updated_at on public.pos_promos;
create trigger pos_promos_set_updated_at
before update on public.pos_promos
for each row execute function app.set_updated_at();

alter table public.pos_promos enable row level security;

drop policy if exists pos_promos_select on public.pos_promos;
create policy pos_promos_select on public.pos_promos
for select to authenticated
using (
  app.is_active_user()
  and (
    app.has_permission('admin.roles')
    or (
      (app.has_permission('pos.sell') or app.has_permission('pos.read'))
      and (location_id is null or app.has_location_access(location_id))
    )
  )
);

revoke all on table public.pos_promos from public, anon, authenticated;
grant select on table public.pos_promos to authenticated;

alter table public.sales
  add column if not exists promo_id uuid null references public.pos_promos (id) on delete set null,
  add column if not exists promo_name text null;

create or replace function public.admin_create_pos_promo(
  p_name text,
  p_promo_type text,
  p_buy_qty integer default 2,
  p_get_qty integer default 1,
  p_get_discount_pct numeric default 100,
  p_min_bill_total numeric default 0,
  p_discount_value numeric default 0,
  p_target_brand text default null,
  p_target_category text default null,
  p_location_id uuid default null,
  p_starts_at timestamptz default null,
  p_ends_at timestamptz default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := nullif(btrim(coalesce(p_name, '')), '');
  v_brand text := nullif(btrim(coalesce(p_target_brand, '')), '');
  v_cat text := nullif(btrim(coalesce(p_target_category, '')), '');
  v_row public.pos_promos%rowtype;
begin
  if not app.is_active_user() or not app.has_permission('admin.roles') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_name is null or length(v_name) > 100 then
    raise exception 'VALIDATION_FAILED: promo name must be 1 to 100 characters' using errcode = 'P0001';
  end if;
  if p_promo_type not in ('bogo', 'threshold_amount', 'threshold_percent', 'brand_percent', 'category_percent') then
    raise exception 'VALIDATION_FAILED: invalid promo type' using errcode = 'P0001';
  end if;
  if p_starts_at is not null and p_ends_at is not null and p_ends_at < p_starts_at then
    raise exception 'VALIDATION_FAILED: end time must be after start time' using errcode = 'P0001';
  end if;

  insert into public.pos_promos (
    name, promo_type, buy_qty, get_qty, get_discount_pct,
    min_bill_total, discount_value, target_brand, target_category,
    location_id, starts_at, ends_at
  )
  values (
    v_name, p_promo_type, coalesce(p_buy_qty, 2), coalesce(p_get_qty, 1),
    round(coalesce(p_get_discount_pct, 100), 2),
    round(coalesce(p_min_bill_total, 0), 2),
    round(coalesce(p_discount_value, 0), 2),
    v_brand, v_cat, p_location_id, p_starts_at, p_ends_at
  )
  returning * into v_row;

  return jsonb_build_object('id', v_row.id, 'name', v_row.name);
end;
$$;

revoke all on function public.admin_create_pos_promo(text, text, integer, integer, numeric, numeric, numeric, text, text, uuid, timestamptz, timestamptz) from public;
grant execute on function public.admin_create_pos_promo(text, text, integer, integer, numeric, numeric, numeric, text, text, uuid, timestamptz, timestamptz) to authenticated;

create or replace function public.admin_update_pos_promo(
  p_id uuid,
  p_name text,
  p_promo_type text,
  p_buy_qty integer default 2,
  p_get_qty integer default 1,
  p_get_discount_pct numeric default 100,
  p_min_bill_total numeric default 0,
  p_discount_value numeric default 0,
  p_target_brand text default null,
  p_target_category text default null,
  p_location_id uuid default null,
  p_starts_at timestamptz default null,
  p_ends_at timestamptz default null,
  p_is_active boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := nullif(btrim(coalesce(p_name, '')), '');
  v_brand text := nullif(btrim(coalesce(p_target_brand, '')), '');
  v_cat text := nullif(btrim(coalesce(p_target_category, '')), '');
  v_row public.pos_promos%rowtype;
begin
  if not app.is_active_user() or not app.has_permission('admin.roles') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if p_id is null then
    raise exception 'VALIDATION_FAILED: promo id required' using errcode = 'P0001';
  end if;
  if v_name is null or length(v_name) > 100 then
    raise exception 'VALIDATION_FAILED: promo name must be 1 to 100 characters' using errcode = 'P0001';
  end if;
  if p_promo_type not in ('bogo', 'threshold_amount', 'threshold_percent', 'brand_percent', 'category_percent') then
    raise exception 'VALIDATION_FAILED: invalid promo type' using errcode = 'P0001';
  end if;
  if p_starts_at is not null and p_ends_at is not null and p_ends_at < p_starts_at then
    raise exception 'VALIDATION_FAILED: end time must be after start time' using errcode = 'P0001';
  end if;

  update public.pos_promos
  set name = v_name,
      promo_type = p_promo_type,
      buy_qty = coalesce(p_buy_qty, 2),
      get_qty = coalesce(p_get_qty, 1),
      get_discount_pct = round(coalesce(p_get_discount_pct, 100), 2),
      min_bill_total = round(coalesce(p_min_bill_total, 0), 2),
      discount_value = round(coalesce(p_discount_value, 0), 2),
      target_brand = v_brand,
      target_category = v_cat,
      location_id = p_location_id,
      starts_at = p_starts_at,
      ends_at = p_ends_at,
      is_active = coalesce(p_is_active, true)
  where id = p_id
  returning * into v_row;

  if not found then
    raise exception 'NOT_FOUND: promo' using errcode = 'P0001';
  end if;

  return jsonb_build_object('id', v_row.id, 'name', v_row.name);
end;
$$;

revoke all on function public.admin_update_pos_promo(uuid, text, text, integer, integer, numeric, numeric, numeric, text, text, uuid, timestamptz, timestamptz, boolean) from public;
grant execute on function public.admin_update_pos_promo(uuid, text, text, integer, integer, numeric, numeric, numeric, text, text, uuid, timestamptz, timestamptz, boolean) to authenticated;

create or replace function public.pos_tag_sale_promo(
  p_sale_id uuid,
  p_promo_id uuid,
  p_promo_name text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
begin
  if not app.is_active_user() or not app.has_permission('pos.sell') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  update public.sales
  set promo_id = p_promo_id,
      promo_name = nullif(btrim(coalesce(p_promo_name, '')), '')
  where id = p_sale_id
    and app.has_location_access(location_id);
end;
$$;

revoke all on function public.pos_tag_sale_promo(uuid, uuid, text) from public;
grant execute on function public.pos_tag_sale_promo(uuid, uuid, text) to authenticated;
