-- MyBillBook-style invoice theme & content management settings per location.

alter table public.pos_settings
  add column if not exists invoice_theme text not null default 'classic'
    check (invoice_theme in ('classic', 'modern', 'luxury', 'compact')),
  add column if not exists invoice_accent text not null default '#0f172a',
  add column if not exists invoice_title text not null default 'Tax Invoice',
  add column if not exists show_logo boolean not null default true,
  add column if not exists show_mrp_savings boolean not null default true,
  add column if not exists show_gst_split boolean not null default true,
  add column if not exists show_associate boolean not null default true,
  add column if not exists show_amount_words boolean not null default true,
  add column if not exists show_upi_qr boolean not null default true,
  add column if not exists terms_text text,
  add column if not exists bank_details text,
  add column if not exists signature_label text not null default 'Authorised Signatory';
