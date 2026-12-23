-- Storage bins management RPC

create or replace function public.upsert_storage_bin(
  p_location_id uuid,
  p_code text,
  p_name text default null,
  p_is_active boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_code text := upper(nullif(btrim(coalesce(p_code, '')), ''));
  v_name text := nullif(btrim(coalesce(p_name, '')), '');
  v_row public.storage_bins%rowtype;
begin
  if p_location_id is null then
    raise exception 'VALIDATION_FAILED: location required' using errcode = 'P0001';
  end if;
  perform app.assert_stock_permission('inventory.adjust', p_location_id);

  if v_code is null or length(v_code) > 40 then
    raise exception 'VALIDATION_FAILED: bin code must be 1 to 40 characters' using errcode = 'P0001';
  end if;

  insert into public.storage_bins (location_id, code, name, is_active)
  values (p_location_id, v_code, v_name, coalesce(p_is_active, true))
  on conflict (location_id, code) do update
    set name = excluded.name,
        is_active = excluded.is_active,
        updated_at = now()
  returning * into v_row;

  return jsonb_build_object('id', v_row.id, 'code', v_row.code);
end;
$$;

revoke all on function public.upsert_storage_bin(uuid, text, text, boolean)
  from public, anon, authenticated;
grant execute on function public.upsert_storage_bin(uuid, text, text, boolean)
  to authenticated;
