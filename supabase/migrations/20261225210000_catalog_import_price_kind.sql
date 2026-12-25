alter table public.catalog_import_products
  add column if not exists price_kind text not null default 'exact'
  check (price_kind in ('exact','range'));
