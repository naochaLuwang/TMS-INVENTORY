-- Add optional UPI VPA and Payee Name per location for the POS customer-facing display QR.

alter table public.pos_settings
  add column if not exists upi_id text,
  add column if not exists upi_payee_name text;
