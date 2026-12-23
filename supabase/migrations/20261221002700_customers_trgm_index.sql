-- Speed up POS customer search (name, phone, email, member_code) with pg_trgm GIN indexes.

create extension if not exists pg_trgm;

create index if not exists customers_name_trgm_idx
  on public.customers using gin (name gin_trgm_ops);

create index if not exists customers_phone_trgm_idx
  on public.customers using gin (phone gin_trgm_ops);

create index if not exists customers_email_trgm_idx
  on public.customers using gin (email gin_trgm_ops);

create index if not exists customers_member_code_trgm_idx
  on public.customers using gin (member_code gin_trgm_ops);
