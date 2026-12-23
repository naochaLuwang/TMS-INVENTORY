-- E-commerce style Category Management (hierarchy, slug, sort_order, description, merge)

alter table public.categories
  add column if not exists slug text null,
  add column if not exists sort_order integer not null default 0,
  add column if not exists description text null;

create unique index if not exists categories_slug_uidx
  on public.categories (lower(btrim(slug)))
  where slug is not null and btrim(slug) <> '';

create or replace function public.admin_upsert_category(
  p_id uuid default null,
  p_name text default '',
  p_parent_id uuid default null,
  p_slug text default null,
  p_sort_order integer default 0,
  p_description text default null,
  p_is_active boolean default true
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_name text := nullif(btrim(coalesce(p_name, '')), '');
  v_slug text := lower(nullif(regexp_replace(btrim(coalesce(p_slug, '')), '[^a-zA-Z0-9]+', '-', 'g'), ''));
  v_desc text := nullif(btrim(coalesce(p_description, '')), '');
  v_sort integer := coalesce(p_sort_order, 0);
  v_cursor uuid;
  v_row public.categories%rowtype;
begin
  if not app.is_active_user() or not app.has_permission('catalog.write') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if v_name is null or length(v_name) > 80 then
    raise exception 'VALIDATION_FAILED: category name must be 1 to 80 characters' using errcode = 'P0001';
  end if;

  if v_slug is null then
    v_slug := trim(both '-' from lower(regexp_replace(v_name, '[^a-zA-Z0-9]+', '-', 'g')));
    if v_slug = '' then v_slug := null; end if;
  else
    v_slug := trim(both '-' from v_slug);
    if v_slug = '' then v_slug := null; end if;
  end if;

  if p_id is not null and p_parent_id = p_id then
    raise exception 'VALIDATION_FAILED: a category cannot be its own parent' using errcode = 'P0001';
  end if;

  -- Prevent parent cycles
  if p_id is not null and p_parent_id is not null then
    v_cursor := p_parent_id;
    for _ in 1..20 loop
      exit when v_cursor is null;
      if v_cursor = p_id then
        raise exception 'VALIDATION_FAILED: circular parent category' using errcode = 'P0001';
      end if;
      select parent_id into v_cursor from public.categories where id = v_cursor;
    end loop;
  end if;

  if p_id is null then
    insert into public.categories (
      name, parent_id, slug, sort_order, description, is_active
    )
    values (
      v_name, p_parent_id, v_slug, v_sort, v_desc, coalesce(p_is_active, true)
    )
    returning * into v_row;
  else
    update public.categories
    set name = v_name,
        parent_id = p_parent_id,
        slug = v_slug,
        sort_order = v_sort,
        description = v_desc,
        is_active = coalesce(p_is_active, true)
    where id = p_id
    returning * into v_row;

    if not found then
      raise exception 'NOT_FOUND: category' using errcode = 'P0001';
    end if;
  end if;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after)
  values (
    app.actor_id(),
    case when p_id is null then 'catalog.category.created' else 'catalog.category.updated' end,
    'category',
    v_row.id,
    jsonb_build_object('name', v_row.name, 'parent_id', v_row.parent_id, 'slug', v_row.slug)
  );

  return jsonb_build_object('id', v_row.id, 'name', v_row.name);
exception
  when unique_violation then
    raise exception 'CONFLICT: category name or slug already exists at this level' using errcode = 'P0001';
end;
$$;

revoke all on function public.admin_upsert_category(uuid, text, uuid, text, integer, text, boolean) from public;
grant execute on function public.admin_upsert_category(uuid, text, uuid, text, integer, text, boolean) to authenticated;

create or replace function public.admin_merge_category(
  p_source_id uuid,
  p_target_id uuid
)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_moved_products integer := 0;
begin
  if not app.is_active_user() or not app.has_permission('catalog.write') then
    raise exception 'FORBIDDEN' using errcode = 'P0001';
  end if;
  if p_source_id is null or p_target_id is null or p_source_id = p_target_id then
    raise exception 'VALIDATION_FAILED: choose two different categories' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.categories where id = p_source_id) then
    raise exception 'NOT_FOUND: source category' using errcode = 'P0001';
  end if;
  if not exists (select 1 from public.categories where id = p_target_id) then
    raise exception 'NOT_FOUND: target category' using errcode = 'P0001';
  end if;

  update public.products
  set category_id = p_target_id
  where category_id = p_source_id;
  get diagnostics v_moved_products = row_count;

  update public.categories
  set parent_id = p_target_id
  where parent_id = p_source_id
    and id <> p_target_id;

  delete from public.categories where id = p_source_id;

  insert into public.audit_logs (actor_id, action, entity_type, entity_id, after)
  values (
    app.actor_id(),
    'catalog.category.merged',
    'category',
    p_target_id,
    jsonb_build_object('source_id', p_source_id, 'moved_products', v_moved_products)
  );

  return jsonb_build_object('moved_products', v_moved_products);
end;
$$;

revoke all on function public.admin_merge_category(uuid, uuid) from public;
grant execute on function public.admin_merge_category(uuid, uuid) to authenticated;
