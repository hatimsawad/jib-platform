
create or replace view public.customer_store_products
with (security_barrier = true)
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
from public.products p
join public.stores s on s.id=p.store_id
where p.status='approved'
  and p.is_available=true
  and s.status='approved';

revoke all on public.customer_store_products from public;
grant select on public.customer_store_products to anon, authenticated;
