-- Petty cash / expense categories on pos_cash_movements.

alter table public.pos_cash_movements
  add column if not exists category text null;

create or replace function public.record_pos_cash_movement(
  p_shift_id uuid,
  p_kind text,
  p_amount numeric,
  p_reason text,
  p_idempotency_key text,
  p_category text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_state text;
  v_existing jsonb;
  v_shift public.pos_shifts%rowtype;
  v_amount numeric(14, 2) := round(p_amount, 2);
  v_reason text := nullif(trim(coalesce(p_reason, '')), '');
  v_category text := nullif(trim(coalesce(p_category, '')), '');
  v_id uuid;
begin
  if p_idempotency_key is null or length(p_idempotency_key) = 0 then
    raise exception 'VALIDATION_FAILED: idempotency key required' using errcode = 'P0001';
  end if;
  if p_kind not in ('pay_in', 'pay_out') then
    raise exception 'VALIDATION_FAILED: unknown cash movement' using errcode = 'P0001';
  end if;
  if p_amount is null or p_amount <= 0 or p_amount > 100000000
     or round(p_amount, 2) <> p_amount then
    raise exception 'VALIDATION_FAILED: invalid amount' using errcode = 'P0001';
  end if;
  if v_reason is null or length(v_reason) < 3 then
    raise exception 'VALIDATION_FAILED: reason required' using errcode = 'P0001';
  end if;

  select * into v_shift from public.pos_shifts where id = p_shift_id;
  if not found then
    raise exception 'NOT_FOUND: shift' using errcode = 'P0001';
  end if;
  perform app.assert_pos_permission('pos.shift', v_shift.location_id);

  select state, result into v_state, v_existing
  from app.begin_idempotent(
    'record_pos_cash_movement', p_idempotency_key,
    jsonb_build_object(
      'shift_id', p_shift_id, 'kind', p_kind, 'amount', v_amount,
      'reason', v_reason, 'category', v_category
    )
  );
  if v_state = 'completed' then
    return v_existing;
  elsif v_state <> 'new' then
    raise exception 'CONFLICT' using errcode = 'P0001';
  end if;

  select * into v_shift from public.pos_shifts where id = p_shift_id for update;
  if v_shift.status <> 'open' then
    raise exception 'INVALID_STATE: shift is closed' using errcode = 'P0001';
  end if;

  insert into public.pos_cash_movements (
    shift_id, location_id, kind, amount, reason, category, created_by
  )
  values (
    p_shift_id, v_shift.location_id, p_kind, v_amount, v_reason, v_category, app.actor_id()
  )
  returning id into v_id;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after, reason)
  values (
    app.actor_id(), 'pos.shift.cash_moved', 'pos_shift', p_shift_id,
    jsonb_build_object(
      'movement_id', v_id, 'kind', p_kind, 'amount', v_amount, 'category', v_category
    ),
    v_reason
  );

  v_existing := jsonb_build_object(
    'movement_id', v_id,
    'shift_id', p_shift_id,
    'kind', p_kind,
    'amount', v_amount,
    'category', v_category
  );

  perform app.complete_idempotent(
    'record_pos_cash_movement', p_idempotency_key, v_existing
  );
  return v_existing;
end;
$$;

create or replace function public.pos_record_cash_movement(
  p_station_session_token text,
  p_shift_id uuid,
  p_kind text,
  p_amount numeric,
  p_reason text,
  p_idempotency_key text,
  p_category text default null
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_station public.pos_stations%rowtype;
  v_shift public.pos_shifts%rowtype;
begin
  v_station := app.pos_station_session(p_station_session_token);
  select * into v_shift from public.pos_shifts where id = p_shift_id;
  if not found then
    raise exception 'NOT_FOUND: shift' using errcode = 'P0001';
  end if;
  if v_shift.location_id <> v_station.location_id then
    raise exception 'LOCATION_FORBIDDEN' using errcode = 'P0001';
  end if;
  perform app.assert_pos_permission('pos.shift', v_station.location_id);

  return public.record_pos_cash_movement(
    p_shift_id, p_kind, p_amount, p_reason, p_idempotency_key, p_category
  );
end;
$$;

revoke all on function public.record_pos_cash_movement(uuid, text, numeric, text, text, text)
  from public, anon, authenticated;
grant execute on function public.record_pos_cash_movement(uuid, text, numeric, text, text, text)
  to authenticated;

revoke all on function public.pos_record_cash_movement(text, uuid, text, numeric, text, text, text)
  from public, anon, authenticated;
grant execute on function public.pos_record_cash_movement(text, uuid, text, numeric, text, text, text)
  to authenticated;
