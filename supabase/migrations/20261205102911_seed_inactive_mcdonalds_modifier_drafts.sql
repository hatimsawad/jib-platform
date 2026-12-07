-- McDonald's modifier draft based on the owner's uploaded produits_photo_prix.pdf.
-- IMPORTANT: all groups are intentionally inactive until the specific Rabat branch confirms its menu choices and price treatment.
do $$
declare item record; size_group uuid; drink_group uuid; fries_group uuid; drink_name text;
 drinks text[] := array['McFizz BlackBerry','McFizz Mojito','McFizz Pamplemousse','McFizz Piña Colada','Grand Hawaii','McFizz Fruit de la passion','Grand Coca Cola','Grand Sprite','Grand Fanta','Grand Coca Cola Zéro','Grand Jus d''orange','Grand Jus de pomme','MilkShake Vanille','MilkShake Fraise','Eau Sidi Ali'];
begin
 for item in select * from (values
 ('ec785bbb-13dc-4a08-8343-0ac4a33baf24'::uuid,84.00::numeric),
 ('27468803-3d1d-495d-b4b1-e2b9b0cd5c94'::uuid,82.00::numeric),
 ('14f80304-af9d-4a18-9723-8ae39a0cfb59'::uuid,69.00::numeric),
 ('442f4cf4-de64-4bd5-a7cd-9cf7cc667f25'::uuid,63.00::numeric),
 ('4f0e32bc-0033-49f8-b003-4dc07337cede'::uuid,82.00::numeric),
 ('f9b72f24-8996-4145-b010-4c89e0fec07c'::uuid,64.00::numeric),
 ('d1f86e04-5bc3-4a80-a8f3-088aad96e330'::uuid,70.00::numeric),
 ('e52ea11c-4406-4590-890b-d930a8c259ae'::uuid,65.00::numeric),
 ('8aaa6912-bc12-4f68-9155-c9d4ba3a1b74'::uuid,70.00::numeric),
 ('fe2e0780-86a2-4b2a-8272-f6a420d50679'::uuid,68.00::numeric),
 ('2fd06e43-96c7-4e15-884c-3d004cdd3d5a'::uuid,68.00::numeric),
 ('30842f89-986d-4321-8487-dcf17b27f19c'::uuid,67.00::numeric),
 ('2de5c7a0-c953-4809-9af1-beafa972cec9'::uuid,72.00::numeric),
 ('b4804be8-0a96-4b0f-aa4d-96639bb68883'::uuid,74.00::numeric),
 ('8b718bf1-0d7b-42c3-a378-1089f6c44a6b'::uuid,66.00::numeric),
 ('39b5b9e2-32d6-4409-8a1e-9ae8dcaa3a68'::uuid,69.00::numeric)
 ) as menu(product_id,maxi_price)
 loop
  if exists(select 1 from public.products p where p.id=item.product_id and p.status='approved') then
   if not exists(select 1 from public.product_option_groups g where g.product_id=item.product_id and g.title='حجم الوجبة') then
    insert into public.product_option_groups(product_id,title,selection_type,is_required,min_select,max_select,is_active,display_order)
    values(item.product_id,'حجم الوجبة','single',true,1,1,false,10) returning id into size_group;
    insert into public.product_options(group_id,name,price_delta_mad,display_order)
    select size_group,'Best Of',0,1 union all
    select size_group,'Maxi Best Of',greatest(0,item.maxi_price-p.price_mad),2 from public.products p where p.id=item.product_id;
   end if;
   if not exists(select 1 from public.product_option_groups g where g.product_id=item.product_id and g.title='المشروب') then
    insert into public.product_option_groups(product_id,title,selection_type,is_required,min_select,max_select,is_active,display_order)
    values(item.product_id,'المشروب','single',true,1,1,false,20) returning id into drink_group;
    foreach drink_name in array drinks loop
     insert into public.product_options(group_id,name,price_delta_mad,display_order) values(drink_group,drink_name,0,array_position(drinks,drink_name));
    end loop;
   end if;
   if not exists(select 1 from public.product_option_groups g where g.product_id=item.product_id and g.title='البطاطس') then
    insert into public.product_option_groups(product_id,title,selection_type,is_required,min_select,max_select,is_active,display_order)
    values(item.product_id,'البطاطس','single',true,1,1,false,30) returning id into fries_group;
    insert into public.product_options(group_id,name,price_delta_mad,display_order) values(fries_group,'Round Cut Fries Grande',0,1);
   end if;
  end if;
 end loop;
end $$;
