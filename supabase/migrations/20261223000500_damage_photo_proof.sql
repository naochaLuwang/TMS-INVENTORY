-- Photo proof for Damaged / Breakage stock adjustments

alter table public.stock_adjustments
  add column if not exists proof_image_path text null;

insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'damage-proofs',
  'damage-proofs',
  false,
  5242880,
  array['image/jpeg', 'image/png', 'image/webp']
)
on conflict (id) do nothing;

drop policy if exists damage_proofs_select on storage.objects;
create policy damage_proofs_select on storage.objects
for select to authenticated
using (
  bucket_id = 'damage-proofs'
  and app.is_active_user()
);

drop policy if exists damage_proofs_insert on storage.objects;
create policy damage_proofs_insert on storage.objects
for insert to authenticated
with check (
  bucket_id = 'damage-proofs'
  and app.is_active_user()
  and app.has_permission('inventory.adjust')
);

create or replace function public.set_stock_adjustment_proof(
  p_adjustment_id uuid,
  p_proof_path text
)
returns void
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_path text := nullif(btrim(coalesce(p_proof_path, '')), '');
begin
  if not app.is_active_user() or not app.has_permission('inventory.adjust') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if p_adjustment_id is null or v_path is null then
    return;
  end if;
  update public.stock_adjustments
  set proof_image_path = v_path
  where id = p_adjustment_id
    and app.has_location_access(location_id);
end;
$$;

revoke all on function public.set_stock_adjustment_proof(uuid, text) from public;
grant execute on function public.set_stock_adjustment_proof(uuid, text) to authenticated;

notify pgrst, 'reload schema';
