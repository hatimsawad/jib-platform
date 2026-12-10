
create table if not exists private.product_image_source_archive (
  product_id uuid primary key references public.products(id) on delete cascade,
  original_image_url text not null,
  original_host text,
  archived_at timestamptz not null default now(),
  archived_reason text not null default 'Competitor-hosted image withheld pending merchant rights verification'
);
alter table private.product_image_source_archive enable row level security;
revoke all on table private.product_image_source_archive from public, anon, authenticated;

alter table public.products
  add column if not exists image_rights_status text not null default 'original_required',
  add column if not exists image_rights_evidence text,
  add column if not exists image_rights_verified_at timestamptz,
  add column if not exists image_rights_verified_by uuid references auth.users(id) on delete set null;

alter table public.products
  drop constraint if exists products_image_rights_status_check;
alter table public.products
  add constraint products_image_rights_status_check
  check (image_rights_status in ('original_required','merchant_supplied','licensed'));

insert into private.product_image_source_archive(product_id,original_image_url,original_host)
select p.id,p.image_url,(regexp_match(p.image_url,'^https?://([^/]+)'))[1]
from public.products p
where p.image_url ~* '^https?://([^/]*\.)?(glovo\.dhmedia\.io|glovoapp\.com|delivery\.yassir\.com|food\.yassir\.io)(/|$)'
on conflict(product_id) do nothing;

update public.products p
set image_url=null,
    image_rights_status='original_required',
    image_rights_evidence=null,
    image_rights_verified_at=null,
    image_rights_verified_by=null
where p.id in (select a.product_id from private.product_image_source_archive a);

create or replace view public.customer_store_products
with (security_invoker = true)
as
select
  p.id,
  p.store_id,
  p.name,
  p.description,
  p.category,
  p.price_mad,
  case
    when p.image_rights_status in ('merchant_supplied','licensed')
      and p.image_rights_evidence is not null
      and p.image_rights_verified_at is not null
      and p.image_rights_verified_by is not null
    then p.image_url
    else null::text
  end as image_url,
  p.status,
  p.is_available,
  p.created_at,
  p.updated_at
from public.products p;

grant select on public.customer_store_products to anon, authenticated;
