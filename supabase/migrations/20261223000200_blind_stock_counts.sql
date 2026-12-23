-- Blind Stock Counts: hide expected quantities while counting

alter table public.stock_count_sessions
  add column if not exists is_blind boolean not null default false;

drop function if exists public.start_stock_count(uuid, text, text);

create or replace function public.start_stock_count(
  p_location_id uuid,
  p_notes text,
  p_idempotency_key text,
  p_is_blind boolean default false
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
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;

  perform app.assert_stock_permission('inventory.count', p_location_id);

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'start_stock_count', p_idempotency_key,
    jsonb_build_object(
      'location_id', p_location_id,
      'notes', p_notes,
      'is_blind', coalesce(p_is_blind, false)
    )
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  if exists (
    select 1 from public.stock_count_sessions
    where location_id = p_location_id and status in ('counting', 'submitted')
  ) then
    raise exception 'VALIDATION_FAILED: an open count already exists for this location'
      using errcode = 'P0001';
  end if;

  v_no := app.next_doc_no('CNT');
  insert into public.stock_count_sessions (
    count_no, location_id, notes, is_blind, started_by
  )
  values (
    v_no,
    p_location_id,
    nullif(trim(p_notes), ''),
    coalesce(p_is_blind, false),
    app.actor_id()
  )
  returning id into v_id;

  insert into public.stock_count_items (
    session_id, variant_id, batch_id, bin_id, classification, expected_qty
  )
  select v_id, b.variant_id, b.batch_id, b.bin_id, b.classification, b.on_hand_qty
  from public.inventory_balances b
  where b.location_id = p_location_id and b.on_hand_qty > 0;
  get diagnostics v_count = row_count;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after)
  values (
    app.actor_id(), 'stock_count.started', 'stock_count_session', v_id,
    jsonb_build_object(
      'count_no', v_no,
      'location_id', p_location_id,
      'line_count', v_count,
      'is_blind', coalesce(p_is_blind, false)
    )
  );

  v_existing := jsonb_build_object(
    'session_id', v_id, 'count_no', v_no, 'line_count', v_count
  );
  perform app.complete_idempotent('start_stock_count', p_idempotency_key, v_existing);
  return v_existing;
end;
$$;

revoke all on function public.start_stock_count(uuid, text, text, boolean)
  from public, anon, authenticated;
grant execute on function public.start_stock_count(uuid, text, text, boolean)
  to authenticated;

notify pgrst, 'reload schema';
