-- Allow assigning stock counts to specific associates, sections/aisles, and brands.
-- Supports multiple concurrent open counts at the same location when scoped by section or brand.

alter table public.stock_count_sessions
  add column if not exists assigned_to uuid null,
  add column if not exists section_label text null,
  add column if not exists brand_filter text null;

alter table public.stock_count_sessions
  drop constraint if exists stock_count_sessions_assigned_to_fkey;

alter table public.stock_count_sessions
  add constraint stock_count_sessions_assigned_to_fkey
  foreign key (assigned_to)
  references public.pos_sales_associates (id)
  on delete set null;

create index if not exists stock_count_sessions_assigned_idx
  on public.stock_count_sessions (assigned_to, status)
  where assigned_to is not null;

drop function if exists public.start_stock_count(uuid, text, text, boolean);

create or replace function public.start_stock_count(
  p_location_id uuid,
  p_notes text,
  p_idempotency_key text,
  p_is_blind boolean default false,
  p_assigned_to uuid default null,
  p_section_label text default null,
  p_brand_filter text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_state text;
  v_existing jsonb;
  v_id uuid;
  v_no text;
  v_count integer := 0;
  v_section text := nullif(btrim(coalesce(p_section_label, '')), '');
  v_brand text := nullif(btrim(coalesce(p_brand_filter, '')), '');
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;
  if v_section is not null and char_length(v_section) > 80 then
    raise exception 'VALIDATION_FAILED: section label max 80 characters' using errcode = 'P0001';
  end if;
  if v_brand is not null and char_length(v_brand) > 100 then
    raise exception 'VALIDATION_FAILED: brand filter max 100 characters' using errcode = 'P0001';
  end if;

  perform app.assert_stock_permission('inventory.count', p_location_id);

  if p_assigned_to is not null then
    if not exists (
      select 1 from public.pos_sales_associates a
      where a.id = p_assigned_to
        and a.location_id = p_location_id
        and a.is_active = true
    ) then
      raise exception 'NOT_FOUND: sales associate not active at this location' using errcode = 'P0001';
    end if;
  end if;

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'start_stock_count', p_idempotency_key,
    jsonb_build_object(
      'location_id', p_location_id,
      'notes', p_notes,
      'is_blind', coalesce(p_is_blind, false),
      'assigned_to', p_assigned_to,
      'section_label', v_section,
      'brand_filter', v_brand
    )
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  -- Block only if an un-scoped full-location count is already open, OR if
  -- an identical scoped (section + brand) count is already open at this location.
  if v_section is null and v_brand is null then
    if exists (
      select 1 from public.stock_count_sessions
      where location_id = p_location_id
        and status in ('counting', 'submitted')
    ) then
      raise exception 'VALIDATION_FAILED: an open count already exists for this location'
        using errcode = 'P0001';
    end if;
  else
    if exists (
      select 1 from public.stock_count_sessions
      where location_id = p_location_id
        and status in ('counting', 'submitted')
        and (
          (section_label is null and brand_filter is null)
          or (
            coalesce(lower(section_label), '') = coalesce(lower(v_section), '')
            and coalesce(lower(brand_filter), '') = coalesce(lower(v_brand), '')
          )
        )
    ) then
      raise exception 'VALIDATION_FAILED: an open count for this section/brand already exists at this location'
        using errcode = 'P0001';
    end if;
  end if;

  v_no := app.next_doc_no('CNT');
  insert into public.stock_count_sessions (
    count_no, location_id, notes, is_blind, started_by,
    assigned_to, section_label, brand_filter
  )
  values (
    v_no,
    p_location_id,
    nullif(trim(p_notes), ''),
    coalesce(p_is_blind, false),
    app.actor_id(),
    p_assigned_to,
    v_section,
    v_brand
  )
  returning id into v_id;

  insert into public.stock_count_items (
    session_id, variant_id, batch_id, bin_id, classification, expected_qty
  )
  select v_id, b.variant_id, b.batch_id, b.bin_id, b.classification, b.on_hand_qty
  from public.inventory_balances b
  join public.product_variants pv on pv.id = b.variant_id
  join public.products p on p.id = pv.product_id
  left join public.brands br on br.id = p.brand_id
  where b.location_id = p_location_id
    and b.on_hand_qty > 0
    and (v_brand is null or lower(btrim(coalesce(br.name, ''))) = lower(v_brand));
  get diagnostics v_count = row_count;

  if v_count = 0 and v_brand is not null then
    raise exception 'VALIDATION_FAILED: no positive stock found for brand "%" at this location', v_brand
      using errcode = 'P0001';
  end if;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after)
  values (
    app.actor_id(), 'stock_count.started', 'stock_count_session', v_id,
    jsonb_build_object(
      'count_no', v_no,
      'location_id', p_location_id,
      'line_count', v_count,
      'is_blind', coalesce(p_is_blind, false),
      'assigned_to', p_assigned_to,
      'section_label', v_section,
      'brand_filter', v_brand
    )
  );

  v_existing := jsonb_build_object(
    'session_id', v_id, 'count_no', v_no, 'line_count', v_count
  );
  perform app.complete_idempotent('start_stock_count', p_idempotency_key, v_existing);
  return v_existing;
end;
$$;

revoke all on function public.start_stock_count(uuid, text, text, boolean, uuid, text, text)
  from public, anon, authenticated;
grant execute on function public.start_stock_count(uuid, text, text, boolean, uuid, text, text)
  to authenticated;

notify pgrst, 'reload schema';
