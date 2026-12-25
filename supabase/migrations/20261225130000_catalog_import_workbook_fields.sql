-- Preserve source workbook details without promoting unverified rows.
alter table public.catalog_import_products
  add column if not exists jib_addon_mad numeric(10,2) not null default 0
    check (jib_addon_mad in (0,0.50,1,2,5)),
  add column if not exists observed_price_text text,
  add column if not exists jib_price_text text,
  add column if not exists import_note text;

comment on column public.catalog_import_products.jib_addon_mad is
  'JIB add-on copied from the source workbook; 5 MAD is supported for Maxi Best Of.';
comment on column public.catalog_import_products.observed_price_text is
  'Original reference-price text, preserving ranges that cannot be represented as a single numeric price.';
comment on column public.catalog_import_products.jib_price_text is
  'Original customer-price text, preserving ranges that cannot be represented as a single numeric price.';
comment on column public.catalog_import_products.import_note is
  'Verbatim note from the user-supplied price workbook; not evidence of branch approval.';
