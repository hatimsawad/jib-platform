-- TEST ONLY. Seed the McDonald's El Menzeh test fixture with choices confirmed
-- by the official McDonald's Morocco Maxi Best Of menu page.
-- McFizz and Milkshake remain disabled because their incremental prices were not stated.
update public.product_option_groups
set title='TEST · حجم الوجبة',
    is_required=true,min_select=1,max_select=1,selection_type='single',
    display_order=1,is_active=true,updated_at=now()
where id='f8c3d412-db8c-4d89-aa94-f5c11c54147c';

update public.product_options
set name='TEST · Best Of',price_delta_mad=0,is_active=true,display_order=1
where id='8db73260-849e-4de1-9cb3-cbeb5c546d8d';

update public.product_options
set name='TEST · Maxi Best Of (+5 DH)',price_delta_mad=5,is_active=true,display_order=2
where id='790cafd9-57c8-4088-a143-68eacc4dc69a';

update public.product_options
set name='DRAFT · خيار حجم احتياطي غير معتمد',price_delta_mad=0,is_active=false,display_order=3
where id='73fdcf58-466a-443b-842d-5ccb81d83bff';

update public.product_option_groups
set title='TEST · اختر الجانب',
    is_required=true,min_select=1,max_select=1,selection_type='single',
    display_order=2,is_active=true,updated_at=now()
where id='edfbcd2f-7a63-4e42-859a-8e61d8964ebf';

update public.product_options
set name='TEST · بطاطس كبيرة',price_delta_mad=0,is_active=true,display_order=1
where id='e7b97524-a4f9-49eb-beb5-62295a46f163';

update public.product_options
set name='TEST · Steakhouse متوسطة',price_delta_mad=0,is_active=true,display_order=2
where id='50c31692-e3da-4437-884f-596f2c42ce0e';

insert into public.product_option_groups(
  product_id,title,selection_type,is_required,min_select,max_select,display_order,is_active
)
values(
  '212f9fe3-38fc-4d5c-b9bf-4f7fb6af163e',
  'TEST · اختر المشروب','single',true,1,1,3,true
);

insert into public.product_options(group_id,name,price_delta_mad,is_active,display_order)
select g.id,v.name,v.delta,v.active,v.position
from public.product_option_groups g
cross join (values
  ('TEST · مشروب غازي كبير',0::numeric,true,1),
  ('TEST · عصير كبير',0::numeric,true,2),
  ('DRAFT · McFizz — سعر الزيادة يحتاج تأكيداً',0::numeric,false,3),
  ('DRAFT · Milkshake — سعر الزيادة يحتاج تأكيداً',0::numeric,false,4)
) as v(name,delta,active,position)
where g.product_id='212f9fe3-38fc-4d5c-b9bf-4f7fb6af163e'
  and g.title='TEST · اختر المشروب';

update public.products
set description='TEST ONLY — السعر الأساسي 70 DH من ملف المستخدم، وليس تأكيد كاشير حقيقياً. الاختيارات: الحجم والجانب والمشروب وفق وصف منيو McDonald''s Maroc الرسمي. كل هذه البيانات للاختبار فقط.',
    updated_at=now()
where id='212f9fe3-38fc-4d5c-b9bf-4f7fb6af163e';
