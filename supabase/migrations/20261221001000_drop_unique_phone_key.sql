-- Drop the legacy unique index on (location_id, phone) so multiple online accounts sharing a phone can coexist.
drop index if exists public.customers_location_phone_key;
