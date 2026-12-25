-- Per-location document prefixes (e.g. INV-MUS-W-000001) and a location-aware
-- POS invoice preview that mirrors app.next_doc_no's prefix logic.

drop function if exists app.next_doc_no(text);

create or replace function app.next_doc_no(
  p_prefix text,
  p_location_id uuid default null
)
returns text
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_value bigint;
  v_code text;
  v_prefix text := p_prefix;
begin
  if p_location_id is not null then
    select code into v_code from public.locations where id = p_location_id;
    if v_code is not null and btrim(v_code) <> '' then
      v_prefix := p_prefix || '-' || btrim(v_code);
    end if;
  end if;

  insert into private.document_counters (prefix, value)
  values (v_prefix, 1)
  on conflict (prefix) do update set value = private.document_counters.value + 1
  returning value into v_value;
  return v_prefix || '-' || lpad(v_value::text, 6, '0');
end;
$$;

revoke all on function app.next_doc_no(text, uuid) from public, anon, authenticated;

drop function if exists public.get_next_pos_invoice_preview();

create or replace function public.get_next_pos_invoice_preview(
  p_location_id uuid default null
)
returns text
language plpgsql
security definer
set search_path = ''
stable
as $$
declare
  v_val bigint;
  v_code text;
  v_prefix text := 'INV';
begin
  if not app.is_active_user()
     or not (app.has_permission('pos.read') or app.has_permission('pos.sell')) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  if p_location_id is not null then
    select code into v_code from public.locations where id = p_location_id;
    if v_code is not null and btrim(v_code) <> '' then
      v_prefix := 'INV-' || btrim(v_code);
    end if;
  end if;

  select value into v_val
  from private.document_counters
  where prefix = v_prefix;

  return v_prefix || '-' || lpad((coalesce(v_val, 0) + 1)::text, 6, '0');
end;
$$;

revoke all on function public.get_next_pos_invoice_preview(uuid) from public, anon, authenticated;
grant execute on function public.get_next_pos_invoice_preview(uuid) to authenticated;
