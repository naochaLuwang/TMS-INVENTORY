-- Read-only preview of the next POS invoice number from private.document_counters.

create or replace function public.get_next_pos_invoice_preview()
returns text
language plpgsql
security definer
set search_path = ''
stable
as $$
declare
  v_val bigint;
begin
  if not app.is_active_user()
     or not (app.has_permission('pos.read') or app.has_permission('pos.sell')) then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;

  select value into v_val
  from private.document_counters
  where prefix = 'INV';

  return 'INV-' || lpad((coalesce(v_val, 0) + 1)::text, 6, '0');
end;
$$;

revoke all on function public.get_next_pos_invoice_preview() from public, anon, authenticated;
grant execute on function public.get_next_pos_invoice_preview() to authenticated;
