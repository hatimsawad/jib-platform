-- Draft option catalogue for manager review. None of these drafts are customer-visible.
create table if not exists public.catalog_import_option_drafts (
  id uuid primary key default gen_random_uuid(),
  import_product_id uuid not null references public.catalog_import_products(id) on delete cascade,
  group_key text not null,
  group_title text not null,
  option_name text not null,
  selection_type text not null default 'single'
    check(selection_type in ('single','multiple')),
  is_required boolean not null default false,
  min_select integer not null default 0 check(min_select>=0),
  max_select integer not null default 1 check(max_select>=1),
  display_order integer not null default 1,
  price_delta_mad numeric(10,2),
  review_status text not null default 'draft'
    check(review_status in ('draft','needs_confirmation','needs_price','approved','rejected')),
  source_url text,
  source_note text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint catalog_import_option_drafts_min_max_check check(min_select<=max_select),
  constraint catalog_import_option_drafts_unique unique(import_product_id,group_key,option_name)
);

create index if not exists catalog_import_option_drafts_status_idx
  on public.catalog_import_option_drafts(review_status,group_key);
create index if not exists catalog_import_option_drafts_product_idx
  on public.catalog_import_option_drafts(import_product_id);

alter table public.catalog_import_option_drafts enable row level security;
drop policy if exists catalog_import_option_drafts_admin_manage on public.catalog_import_option_drafts;
create policy catalog_import_option_drafts_admin_manage
on public.catalog_import_option_drafts
for all to authenticated
using((select private.is_admin()))
with check((select private.is_admin()));

revoke all on public.catalog_import_option_drafts from public,anon;
grant select,insert,update,delete on public.catalog_import_option_drafts to authenticated;

-- McDonald's Best Of choices: user-confirmed Maxi +5; official menu choices remain drafts
-- until branch-by-branch availability is checked.
with bestof as (
 select p.id
 from public.catalog_import_products p
 join public.catalog_import_stores s on s.id=p.import_store_id
 where s.batch_id='472c0420-8074-4a13-ab0f-b13d77962e53'
   and s.store_name='McDonald''s'
   and p.category='وجبات Best Of'
),
items as (
 select * from (values
  ('maxi_upgrade','ترقية الحجم','Maxi Best Of (+5 DH)','single',false,0,1,1,5::numeric,'approved','https://www.mcdonalds.ma/notre-menu/nos-produits/menus/maxi-best-of-big-mac','إضافة +5 DH حسب قاعدة تسعير JIB التي اعتمدها المستخدم.'),
  ('maxi_side','جانب الوجبة (Maxi)','بطاطس كبيرة','single',true,1,1,1,0::numeric,'needs_confirmation','https://www.mcdonalds.ma/notre-menu/nos-produits/menus/maxi-best-of-big-mac','المنيو الرسمي يذكر البطاطس الكبيرة كخيار؛ يلزم تأكيد توفرها في فرع الرباط.'),
  ('maxi_side','جانب الوجبة (Maxi)','Steakhouse متوسطة','single',true,1,1,2,0::numeric,'needs_confirmation','https://www.mcdonalds.ma/notre-menu/nos-produits/menus/maxi-best-of-big-mac','المنيو الرسمي يذكر Steakhouse متوسطة كخيار؛ يلزم تأكيد توفرها في الفرع.'),
  ('maxi_drink','مشروب الوجبة (Maxi)','مشروب غازي كبير','single',true,1,1,1,0::numeric,'needs_confirmation','https://www.mcdonalds.ma/notre-menu/nos-produits/menus/maxi-best-of-big-mac','المنيو الرسمي يذكر مشروباً غازياً كبيراً؛ الأنواع الدقيقة حسب الفرع لم تُثبت.'),
  ('maxi_drink','مشروب الوجبة (Maxi)','عصير كبير','single',true,1,1,2,0::numeric,'needs_confirmation','https://www.mcdonalds.ma/notre-menu/nos-produits/menus/maxi-best-of-big-mac','المنيو الرسمي يذكر عصيراً كبيراً؛ النوع الدقيق حسب الفرع لم يُثبت.'),
  ('maxi_drink','مشروب الوجبة (Maxi)','McFizz (السعر الإضافي يحتاج تأكيداً)','single',true,1,1,3,null::numeric,'needs_price','https://www.mcdonalds.ma/notre-menu/nos-produits/menus/maxi-best-of-big-mac','المنيو يقول بمقابل إضافي ولا يذكر قيمة الزيادة.'),
  ('maxi_drink','مشروب الوجبة (Maxi)','Milkshake (السعر الإضافي يحتاج تأكيداً)','single',true,1,1,4,null::numeric,'needs_price','https://www.mcdonalds.ma/notre-menu/nos-produits/menus/maxi-best-of-big-mac','المنيو يقول بمقابل إضافي ولا يذكر قيمة الزيادة.')
 ) as v(group_key,group_title,option_name,selection_type,is_required,min_select,max_select,display_order,price_delta_mad,review_status,source_url,source_note)
)
insert into public.catalog_import_option_drafts(
 import_product_id,group_key,group_title,option_name,selection_type,is_required,min_select,max_select,display_order,price_delta_mad,review_status,source_url,source_note
)
select b.id,i.group_key,i.group_title,i.option_name,i.selection_type,i.is_required,i.min_select,i.max_select,i.display_order,i.price_delta_mad,i.review_status,i.source_url,
       i.source_note || ' لا تُنشر قبل ربط السعر والفرع.'
from bestof b cross join items i
on conflict(import_product_id,group_key,option_name) do nothing;

-- McDonald's add-on candidates copied from the workbook; these remain review-only
-- because the workbook lists them as standalone products, not proven modifiers for every sandwich.
with mcd_addons as (
 select p.product_name,p.jib_price_mad::numeric as price
 from public.catalog_import_products p
 join public.catalog_import_stores s on s.id=p.import_store_id
 where s.batch_id='472c0420-8074-4a13-ab0f-b13d77962e53'
  and s.store_name='McDonald''s'
  and p.category in ('تخصيص/صلصات','تخصيص/تتبيلة','إضافة خبز','تخصيص/مشروبات')
),
bestof as (
 select p.id from public.catalog_import_products p
 join public.catalog_import_stores s on s.id=p.import_store_id
 where s.batch_id='472c0420-8074-4a13-ab0f-b13d77962e53'
  and s.store_name='McDonald''s' and p.category='وجبات Best Of'
)
insert into public.catalog_import_option_drafts(
 import_product_id,group_key,group_title,option_name,selection_type,is_required,min_select,max_select,display_order,price_delta_mad,review_status,source_url,source_note
)
select b.id,'possible_addons','إضافات محتملة — تحتاج ربطاً بالطبق',a.product_name,'multiple',false,0,5,
       row_number() over(partition by b.id order by a.product_name),a.price,'needs_confirmation',
       'user-supplied-workbook:jib_prices_v3.xlsx-prix.xlsx',
       'الملف يدرج هذا كسطر منتج مستقل؛ لم يؤكد أنه modifier متاح لكل Best Of. المبلغ هو سعر JIB من الورقة، وليس فرقاً منشوراً.'
from bestof b cross join mcd_addons a
on conflict(import_product_id,group_key,option_name) do nothing;

-- Pizza Hut: Cheezy Crust appears as a separate add-on row in the workbook.
-- Propose it as a modifier for pizza products, but do not enable it until the store confirms.
with pizzas as (
 select p.id
 from public.catalog_import_products p
 join public.catalog_import_stores s on s.id=p.import_store_id
 where s.batch_id='472c0420-8074-4a13-ab0f-b13d77962e53'
   and s.store_name='Pizza Hut'
   and p.category in ('بيتزا خاصة','بيتزا فاخرة')
)
insert into public.catalog_import_option_drafts(
 import_product_id,group_key,group_title,option_name,selection_type,is_required,min_select,max_select,display_order,price_delta_mad,review_status,source_url,source_note
)
select p.id,'crust','نوع الحافة','Cheezy Crust (+13 DH حسب ملف Excel)','single',false,0,1,1,13,'needs_confirmation',
       'user-supplied-workbook:jib_prices_v3.xlsx-prix.xlsx',
       'سطر الإضافة في الملف سعره المرجعي 12 + إضافة JIB 1 = 13. يحتاج تأكيد أن الفرع يتيح اختيارها على هذه البيتزات.'
from pizzas p
on conflict(import_product_id,group_key,option_name) do nothing;

-- Babek French tacos: derive candidate deltas from the listed Solo/Menu and size price rows.
-- These are drafts because the file does not prove the modifier structure or branch approval.
with base as (
 select p.id
 from public.catalog_import_products p
 join public.catalog_import_stores s on s.id=p.import_store_id
 where s.batch_id='472c0420-8074-4a13-ab0f-b13d77962e53'
   and s.store_name='Babek'
   and p.product_name='Taille L (أساسي Seul)'
),
items as (
 select * from (values
  ('size','حجم التاكو','L',0::numeric,1),
  ('size','حجم التاكو','XL',9::numeric,2),
  ('size','حجم التاكو','XXL',20::numeric,3),
  ('meal','نوع الطلب','Seul',0::numeric,1),
  ('meal','نوع الطلب','Menu',14::numeric,2),
  ('extra_cheese','إضافة اختيارية','Vache qui rit / Dinde / Cheddar / Mozzarella',4::numeric,1),
  ('extra_cheese','إضافة اختيارية','Chèvre',6::numeric,2),
  ('extra_cheese','إضافة اختيارية','Supplement Maxi',15::numeric,3)
 ) as v(group_key,group_title,option_name,price_delta_mad,display_order)
)
insert into public.catalog_import_option_drafts(
 import_product_id,group_key,group_title,option_name,selection_type,is_required,min_select,max_select,display_order,price_delta_mad,review_status,source_url,source_note
)
select b.id,i.group_key,i.group_title,i.option_name,
       case when i.group_key in ('size','meal') then 'single' else 'multiple' end,
       i.group_key in ('size','meal'),
       case when i.group_key in ('size','meal') then 1 else 0 end,
       case when i.group_key='extra_cheese' then 3 else 1 end,
       i.display_order,i.price_delta_mad,'needs_confirmation',
       'user-supplied-workbook:jib_prices_v3.xlsx-prix.xlsx',
       'فرق السعر مشتق من أسعار بابك المدرجة في الملف نسبةً إلى Taille L Seul (48 DH للزبون). يحتاج تأكيد تركيبة المنتج وحدود الاختيارات قبل النشر.'
from base b cross join items i
on conflict(import_product_id,group_key,option_name) do nothing;

-- PAUL flavours have no per-variant mapping in the price range; no price is fabricated.
insert into public.catalog_import_option_drafts(
 import_product_id,group_key,group_title,option_name,selection_type,is_required,min_select,max_select,display_order,price_delta_mad,review_status,source_url,source_note
)
select p.id,'entremets_flavour','نوع Entremets (8 أشخاص)','Framboisier','single',true,1,1,1,null,'needs_price',
       'user-supplied-workbook:jib_prices_v3.xlsx-prix.xlsx',
       'النطاق الإجمالي 297–312 DH في الورقة لا يحدد سعر هذا النوع.'
from public.catalog_import_products p
join public.catalog_import_stores s on s.id=p.import_store_id
where s.batch_id='472c0420-8074-4a13-ab0f-b13d77962e53' and s.store_name='PAUL'
  and p.product_name='Entremets 8 pers. (Framboisier / Fraisier)'
on conflict(import_product_id,group_key,option_name) do nothing;

insert into public.catalog_import_option_drafts(
 import_product_id,group_key,group_title,option_name,selection_type,is_required,min_select,max_select,display_order,price_delta_mad,review_status,source_url,source_note
)
select p.id,'entremets_flavour','نوع Entremets (8 أشخاص)','Fraisier','single',true,1,1,2,null,'needs_price',
       'user-supplied-workbook:jib_prices_v3.xlsx-prix.xlsx',
       'النطاق الإجمالي 297–312 DH في الورقة لا يحدد سعر هذا النوع.'
from public.catalog_import_products p
join public.catalog_import_stores s on s.id=p.import_store_id
where s.batch_id='472c0420-8074-4a13-ab0f-b13d77962e53' and s.store_name='PAUL'
  and p.product_name='Entremets 8 pers. (Framboisier / Fraisier)'
on conflict(import_product_id,group_key,option_name) do nothing;

-- Pizza Hut price range is branch-dependent and the workbook gives no variants or mapping.
insert into public.catalog_import_option_drafts(
 import_product_id,group_key,group_title,option_name,selection_type,is_required,min_select,max_select,display_order,price_delta_mad,review_status,source_url,source_note
)
select p.id,'pepperoni_variant','اختيار سعر Pepperoni Lovers','اسم الخيار/الحجم الأول غير محدد في الملف','single',true,1,1,1,null,'needs_price',
       'user-supplied-workbook:jib_prices_v3.xlsx-prix.xlsx',
       'النطاق 60–65 DH حسب الفرع. أحتاج أسماء الخيارين وسعر كل خيار على حدة قبل ضبطهما.'
from public.catalog_import_products p
join public.catalog_import_stores s on s.id=p.import_store_id
where s.batch_id='472c0420-8074-4a13-ab0f-b13d77962e53' and s.store_name='Pizza Hut'
  and p.product_name='Sandwich Pepperoni Lovers'
on conflict(import_product_id,group_key,option_name) do nothing;

insert into public.catalog_import_option_drafts(
 import_product_id,group_key,group_title,option_name,selection_type,is_required,min_select,max_select,display_order,price_delta_mad,review_status,source_url,source_note
)
select p.id,'pepperoni_variant','اختيار سعر Pepperoni Lovers','اسم الخيار/الحجم الثاني غير محدد في الملف','single',true,1,1,2,null,'needs_price',
       'user-supplied-workbook:jib_prices_v3.xlsx-prix.xlsx',
       'النطاق 60–65 DH حسب الفرع. أحتاج أسماء الخيارين وسعر كل خيار على حدة قبل ضبطهما.'
from public.catalog_import_products p
join public.catalog_import_stores s on s.id=p.import_store_id
where s.batch_id='472c0420-8074-4a13-ab0f-b13d77962e53' and s.store_name='Pizza Hut'
  and p.product_name='Sandwich Pepperoni Lovers'
on conflict(import_product_id,group_key,option_name) do nothing;
