# JIB — التقرير التنفيذي والهندسي لتجهيز تجربة الرباط
**تاريخ المراجعة:** 11 ديسمبر 2026  
**المستودع:** https://github.com/hatimsawad/jib-platform  
**فرع التكامل:** `release/jib-pilot`  
**الحالة:** **NO-GO للتجربة التجارية حالياً** — يوجد تقدم فعلي على فرع معزول، لكن دورة الطلب/الدفع والتوزيع لم تُختبر على قاعدة منفصلة.

> التقرير مبني على قراءة مباشرة للمستودع وطلبات GitHub وعمليات Actions وVercel وقراءة SQL فقط من Supabase. لا يمثل تقرير 11 ديسمبر القديم وحده. لم يتغير `main`، ولم تُنفذ migrations على Supabase الحقيقية، ولم يحدث Production deployment أو ترقية مدفوعة أو حذف بيانات/مشاريع.

## 1. الملخص التنفيذي

أنشأنا فرع تكامل مستقل `release/jib-pilot` انطلاقاً من `jib-v2-clean`، وأدخلنا إليه 9 PRs/سلاسل تغييرات أساسية (5،7،8،12،9،10،11،13،14). عالجنا تعارض PR7 بالاحتفاظ بتاريخ الفرعين عبر merge commit ثنائي الوالدين بدلاً من فرض إعادة كتابة التاريخ. كما أضفنا حواجز برمجية تمنع عرض دليل مستورد غير مرتبط بفرع تشغيلي، وأسعار عامة غير معتمدة، وصور لا تمر بمراجعة الحقوق/المطابقة، وجعلنا طلبات `catalog_orders` القديمة للقراءة فقط في الواجهة.

تم أيضاً تقييد متغيري Supabase في Vercel `jib-platform-web` إلى Production فقط؛ لا يصل عنوان أو مفتاح Supabase الحقيقي إلى بيئات Preview وDevelopment بعد التغيير. وحُولت Workflows Cloudflare وAndroid إلى نسخ واجهة غير متصلة بالقاعدة الحية.

لكن يوجد مانع كبير: مشروع Supabase الحالي لا يملك Development Branch، وطلبات الكتالوج لا تتحول إلى `orders`، ولا يوجد مندوب اختبار، ولا طلبات تشغيلية. لذلك لا يمكن إثبات رحلة تسليم وCOD وتسوية حقيقية بأمان حتى الآن.

## 2. تغييرات نُفذت فعلياً على GitHub (فرع الإصدار فقط)

| التغيير | النتيجة |
|---|---|
| إنشاء `release/jib-pilot` | تم، من `jib-v2-clean` |
| PR #5 | دُمجت قاعدة تجربة الزبون والتاجر والمندوب والمدير، ساعات العمل، وبعض التشغيل |
| PR #7 | دُمج تصميم دليل العلامات والكتالوج الموحد |
| PR #8 | دُمجت تجربة الزبون والكتالوج وميزات GPS/الواجهة |
| PR #12 | استعيدت 30 ملف ترحيل كانت موجودة في سجل Supabase البعيد دون نسخها إلى القاعدة الحية |
| PR #9 | أُدخل إصلاح حجب الصور غير المثبتة الحقوق في الكود |
| PR #10 | أُدخل إصلاح View الفروع في مصدر SQL |
| PR #11 | أُدخل إلغاء RPC القديم ذو الخمسة معاملات في مصدر SQL |
| PR #13 | أُضيفت وثائق وأسعار/تخصيصات McDonald's Rabat كسياسة عمل تحتاج اعتماداً تشغيلياً |
| PR #14 | أُدخلت سياسة مراجعة الصورة والبديل البصري وواجهة المدير |

### PRs التي بقيت خارج فرع الإصدار

| PR | القرار | السبب |
|---|---|---|
| #1 MCP + PostHog | مؤجل | ليس ضرورياً للتجربة الأولى، والنشر الحالي للمكون تعطل بسبب مسار الجذر/البيئة |
| #2 Android البديل | لم يُدمج كما هو | اعتمدنا workflow البناء في فرع الإصدار وتجنبنا تداخل التاريخ |
| #3 أجرة المندوب | مستبعد | يقدم شرائح سابقة/مختلفة عن 10/20/25 DH المعتمدة حالياً |
| #4 staging import | مستبعد كترحيل جديد | #12 أعاد ملفات الترحيلات من المصدر البعيد؛ لا نكرر ترحيلاً |
| #6 catalog linking | مؤجل/بديل | يتداخل مع تصميم #7 والأحدث منه |

جميع هذه PRs الخمسة ما زالت مفتوحة في GitHub. لم تُحذف فروع أو PRs.

## 3. GitHub CI والاختبارات

- Workflow `JIB build verification`: Node.js 22، `npm install`، `npm test`، `vite build`، Playwright Chromium و`npm run test:e2e`.
- Workflow Android: Java 21 وAndroid SDK 36 وCapacitor 8؛ ثلاث حزم فقط: Customer/Merchant/Courier. Manager ويب فقط.
- Workflow Cloudflare: يبني ويعرض Worker Preview باسم مشتق من الفرع؛ لا يستخدم `wrangler deploy`.
- أُضيفت اختبارات وحدات لحواجز الكتالوج، وأسعار المالك، ومنع اعتبار موافقة الاستيراد شراكة تشغيلية.

### نتائج CI الموثقة
- تشغيل سابق `48795145714` على commit `e0303a44...` نجح في فحص الوحدة والبناء.
- تشغيل سابق `48795145755` على نفس commit نجح في Cloudflare Preview.
- تشغيل Android `48793187866` بنى Customer وMerchant وCourier بنجاح، لكن هذا البناء أقدم من تعديلات الكتالوج الأخيرة وكان متصلاً بقاعدة Supabase الحقيقية؛ لذلك لا يُوصى بتثبيته لاختبار طلبات ميدانية.
- تشغيلات على commits بينية فشلت في اختبارات تسميات/تصفية الأسعار القديمة؛ عُدلت الاختبارات وفق السياسة الجديدة. يجب اعتماد آخر تشغيل بعد تحديث workflow المنفصل قبل إعلان نجاح النسخة النهائية.
- آخر commit معروف عند كتابة هذا التقرير: `24dfdea64f704795a04cd1ea25104f5583299407`. تحقق من صفحة Actions لنتيجة التشغيل بعده: https://github.com/hatimsawad/jib-platform/actions

**مهم:** نجاح CI لا يثبت المصادقة الفعلية أو RLS أو التوزيع أو GPS في هاتف حقيقي.

## 4. اللغات والتقنيات المستخدمة

| التقنية/اللغة | الاستخدام في JIB |
|---|---|
| JavaScript ES Modules | منطق الواجهة، إدارة السلة، حساب العرض، التتبع، الاختبارات |
| React 19 + JSX | تطبيقات Customer/Merchant/Courier/Manager في مساحة كود مشتركة |
| CSS | الهوية البصرية والتخطيط المتجاوب وRTL |
| SQL / PostgreSQL | الجداول، القيود، RLS، RPC، Triggers، التسعير، COD والتوزيع |
| TypeScript | Supabase Edge Functions |
| Deno/Supabase Edge Runtime | تشغيل وظائف Edge المكتوبة بـTypeScript |
| JSON / JSONC | إعدادات التطبيق والسياسات وتهيئة Wrangler/Capacitor حيث تستخدم |
| YAML | GitHub Actions CI/CD |
| HTML / Web Manifest / SVG | صفحة الويب، PWA، الأيقونات والشعار |
| Java 21 + Gradle (بيئة بناء) | تجميع Android من خلال Capacitor؛ لم أجد ملفات تطبيق Kotlin/Java أصلية محفوظة في مصدر المستودع الحالي |

### الإصدارات الأساسية في package.json
- Node.js 22
- React 19.3.1
- Vite 8.4.1
- TypeScript 5.9.3
- Supabase JS 2.120.0
- Capacitor 8.6.3
- Capacitor Geolocation 8.2.6
- Background Geolocation 8.6.5
- Playwright 1.65.2
- Android SDK 36 + Java 21 في CI

### طريقة التنفيذ المعتمدة
1. React/Vite يبني الويب وواجهات المساحات الأربعة.
2. Supabase Auth/PostgreSQL/RLS/RPC ينفذ التحقق من الصلاحيات وحساب الأسعار وإنشاء الطلبات.
3. Triggers في PostgreSQL تدير AUTO ASSIGN بعد قبول التاجر.
4. Capacitor يغلّف الواجهة في APK مستقل لكل مساحة مخصصة.
5. GitHub Actions يفحص الاختبارات والبناء، ويصنع Debug APK، ويرسل Cloudflare Preview.
6. Vercel يستضيف النسخة الأساسية والـPreviews المرتبطة بالمستودع.
7. Cloudflare Worker Preview للمراجعة المعزولة للواجهة؛ لا يُعتبر نشر Production.

## 5. Vercel — التدقيق والإجراء الوقائي

### المشاريع التي ظهرت
| المشروع | الحالة/الدور | القرار |
|---|---|---|
| `jib-platform-web` | مشروع Vite مربوط بالمستودع؛ المرشح الرسمي للويب | أبقِه كالمشروع الموحد |
| `jib` | مشروع قديم مع نطاق `jib-v2-web.vercel.app` وPreviews سابقة | لا تحذف؛ أرشفة بعد تحويل النطاقات وAuth redirects |
| `jib-platform` | فارغ/لا توجد وجهة نشر واضحة | لا تحذف؛ مرشح للأرشفة |
| `jib-mcp-server` | مشروع MCP منفصل وآخر نشر له ERROR بسبب root directory | يؤجل |

### إنتاج Vercel
- آخر Production معروف في `jib-platform-web` مبني من `main`، وليس من فرع الإصدار.
- لا يوجد نشر Production من `release/jib-pilot` في هذا العمل.
- مشروع الفريق على Hobby؛ لم تتم ترقية الخطة.
- النطاقات المولدة محمية بـSSO بحسب إعدادات المشروع الظاهرة، لكن يلزم اختبار روابط الدخول والاسترجاع والنطاق النهائي قبل التجربة.

### تغيير حماية قاعدة الإنتاج
المتغيران:
- `VITE_SUPABASE_URL`
- `VITE_SUPABASE_PUBLISHABLE_KEY`

كانا مستهدفين إلى Production وPreview وDevelopment. عُدّل الاستهداف في `jib-platform-web` إلى Production فقط. أعاد فحص المتغيرات تأكيد target=[production] لكليهما، مع إبقاء قيم Production دون تغيير. لذلك Previews الجديدة لا تنشئ Supabase client بسبب غياب متغيري البيئة.

### روابط فحص
- Vercel project: https://vercel.com/hatilswad-7642/jib-platform-web
- سجل النشر: https://vercel.com/hatilswad-7642/jib-platform-web

لم تُحذف المشاريع القديمة ولم تُعدّل Production أو نطاقات DNS.

## 6. Cloudflare — ما تحقق وما لم يتحقق

- لا يوجد موصل مباشر لقراءة لوحة Cloudflare من هذه الجلسة؛ اعتمدت على GitHub Actions وسجل Wrangler.
- workflow المسمى `JIB Cloudflare Preview Deploy` يقوم بـ:
  1. تثبيت Node 22 والحزم.
  2. تشغيل اختبارات الوحدات.
  3. بناء Vite.
  4. التحقق من بيانات اعتماد Cloudflare.
  5. `wrangler whoami`.
  6. `wrangler preview` لإنشاء Worker Preview.
- تم تغيير اسم Preview ليُشتق من اسم فرع Git بدلاً من إعادة استعمال اسم ثابت.
- تم إلغاء تمرير متغيرات Supabase الحقيقية إلى Cloudflare Preview؛ workflow الجديد يتحقق أن Supabase client غير مهيأ قبل البناء.
- لا توجد خطوة `wrangler deploy` في مسار الإصدار، ولم يُنفذ نشر Production.

توثيق Cloudflare يميز بين `wrangler preview` للمعاينة و`wrangler deploy` للنشر. 
راجع: https://developers.cloudflare.com/workers/wrangler/commands/#deploy

**ما لم أتحقق منه مباشرة:** DNS، النطاق المخصص، Worker Secrets في Dashboard، حالة Workers/Pages الأخرى، إعدادات Cache أو routes. لذلك لا أصف إعداد Cloudflare كله بأنه مدقق.

## 7. Supabase — فحص قاعدة البيانات الحقيقية

### الحالة العامة
- المشروع `eqktaqqkyubsiikelagl` نشط وصحي.
- المنطقة EU West.
- سجل الترحيلات الحي 79 سجلاً، وآخر نسخة `20261209110054`.
- لا توجد Development Branches.
- جميع الجداول العامة الـ21 التي فُحصت لديها RLS enabled.
- Edge Functions:
  - `courier-location` v3، JWT مطلوب.
  - `admin-invite-courier` v2، JWT مطلوب.
- مخزن KYC خاص، JPG/PNG/PDF حتى 5MB.
- لا توجد بيانات طلبات أو مندوبين فعلية تسمح بإثبات رحلة توصيل.

### أعداد السجلات الحية
| الجدول | العدد |
|---|---:|
| auth.users | 2 |
| profiles | 2 |
| stores | 1 |
| store_branches | 1 |
| products | 180 |
| courier_profiles | 0 |
| orders | 0 |
| catalog_orders | 0 |
| catalog_order_items | 0 |
| courier_location_events | 0 |
| courier_wallet_ledger | 0 |
| courier_settlements | 0 |
| catalog_import_stores | 340 |
| catalog_import_products | 823 |
| product_option_groups | 48 |
| product_options | 288 |

من المنتجات التشغيلية: 179 معتمدة ومتاحة وواحد معلق وغير متاح. يوجد متجر تشغيلي واحد وفرع واحد فعلي في الرباط، وهو McDonald's El Menzeh.

### الكتالوج المستورد
- 302 من 340 مصنفة `verified_listing`، و38 `brand_list_only`.
- كلمة `authorized` لا تعني عقد شراكة أو أن الفرع يستقبل طلبات.
- 820 من 823 سعراً من النوع `public_listing`؛ هذه أسعار مرجعية عامة فقط.
- 3 سجلات `not_public`.
- جميع صور المنتجات المستوردة الـ823 تحمل `original_required`، ولا يوجد دليل حقوق معتمد.
- مجموعات الخيارات الـ48 كلها غير نشطة، والـ288 خياراً لا تشكل تخصيصات مفعّلة للمستخدم.

### فجوات المخطط الحي
- لا يوجد `catalog_regions`.
- لا يوجد `featured_offers`.
- لا يوجد `brand_id` أو `markup_dh` في بنية الكتالوج التي فحصناها.
- لا توجد معرفات slug/code فريدة مطبقة على الكيانات المطلوبة.
- Views العامة لا تحتوي حقول ربط العلامة والفرع والسعر الموافق عليها التي يحتاجها النموذج الجديد.
- View `customer_store_branches` لا يزال SECURITY DEFINER ويعرض أعمدة فرع حساسة؛ إصلاح PR10 موجود في مصدر الفرع فقط ولم يطبق على القاعدة.
- دالة عرض الكتالوج الحية ما زالت تكشف روابط HTTPS حتى عندما لا يوجد دليل حقوق؛ إصلاح PR9/PR14 موجود في ملفات الترحيل/الكود، وليس في قاعدة الإنتاج.
- Migration مراجعة الصور v1.2 غير مطبقة.

## 8. الطلبات والتسعير والتوزيع

### مسار الطلب التشغيلي
- `create_order_idempotent` -> `orders` و`order_items`.
- `private.order_request_keys` يستعمل المفتاح المركب (user_id,request_id) ويضمن ارتباط مفتاح الطلب بمعرف طلب فريد.
- التاجر يقبل الطلب عبر `merchant_accept_order`.
- Trigger `orders_auto_dispatch_after_accept` يشغّل `private.dispatch_after_order_accepted()` ثم `private.auto_dispatch_accepted_orders()`.
- التعيين يبحث عن مندوب معتمد ومتصل وGPS حديث خلال 60 ثانية، والمدينة نفسها، وأقل من 3 مهام نشطة، ثم يختار الأقرب بحسب المسافة/المسار.

### مسار الكتالوج القديم
- `create_catalog_order` له نسختان حيتان: 5 معاملات دون GPS، و7 معاملات مع GPS.
- النسخة ذات 7 معاملات ما زالت تسمح بمصدر سعر `public_listing`.
- الطلب ينشأ في `catalog_orders` ولا يتحول إلى `orders`; لا يوجد courier_id أو customer delivery fee أو total COD في جدول الكتالوج.
- لذلك لا يصل إلى AUTO ASSIGN.
- في فرع الإصدار أصبح هذا المسار محجوباً في الواجهة، وأصبحت شاشة الطلبات القديمة قراءة فقط. لكن صلاحيات RPC في قاعدة الإنتاج لم تتغير.
- الملف القديم `docs/proposals/catalog_fulfillment_bridge_review.sql` يعرض أسلوب تحويل catalog_orders إلى orders، وقد أصبح قديماً بالنسبة لقرار إنشاء الطلبات الجديدة مباشرة في orders. حُفظ للتاريخ، ويجب عدم تطبيقه.

### التسعير الفعلي الذي قرأته من تعريفات الدوال
| المسافة المستقيمة | رسوم الزبون | ربح المندوب |
|---|---:|---:|
| حتى 5 كلم | 12 DH | 10 DH |
| أكثر من 5 إلى 13 كلم | 22 DH | 20 DH |
| أكثر من 13 إلى 20 كلم | 30 DH | 25 DH |
| أكثر من 20 كلم | 50 DH | 25 DH |

الدالة تستخدم Haversine بخط مستقيم، لا طريقاً حقيقياً؛ هذا الحد موثق ومقبول للتجربة.

### أشياء لم تُنفذ بعد
- الربط الموحد Brand -> Merchant Store -> Branch.
- ربط Product -> Operational Product -> Branch-specific price.
- `markup_dh` وتطبيقه مرة واحدة من الخادم.
- جسر الطلب الموحد؛ المقترح الجديد يتجه إلى كتابة طلبات جديدة مباشرة في orders مع ترك catalog_orders تاريخياً فقط.
- ترتيب أقرب فرع مفتوح حسب GPS في الخادم.
- إدخال عنوان/حي عند رفض GPS، دون اختراع مسافة؛ يحتاج مسار مراجعة موقع قبل التعيين.
- جدول وعملية إدارة `featured_offers`.
- خريطة مدير للمندوبين؛ الموجود حالياً قائمة وحالة GPS وروابط إلى Google Maps، وليس خريطة موحدة حيّة.
- Push notifications غير منفذة؛ الاعتماد المؤقت على تحديث الحالة/Realtime.
- الترجمة الفرنسية المتكاملة غير مثبتة؛ الواجهة ما زالت غالباً نصوصاً عربية ثابتة.

## 9. الأمان: الوضع الحالي

### مشاكل ذات أولوية
1. View `customer_store_branches` SECURITY DEFINER؛ يجب تطبيق A2 بعد اختبار PostgreSQL مستقل، وعدم كشف الإحداثيات الدقيقة علناً.
2. `create_catalog_order` ذو الخمسة معاملات ما زال متاحاً للمستخدم الموثق في القاعدة، وكذلك 7 معاملات. PR11 migration لم تطبق.
3. `get_delivery_quote` متاح لـanon؛ قد يكون مقصوداً لتقديم quote قبل تسجيل الدخول، لكنه يحتاج مراجعة حد المعدل والبيانات المرجعة.
4. توجد 26 تحذيراً تقريباً للدوال SECURITY DEFINER المتاحة للمستخدم الموثق حسب Advisor؛ تمت قراءة قائمة الدوال وEXECUTE grants، لكن اختبارات عدم الوصول بأدوار منفصلة لم تُجر.
5. Leaked Password Protection معطلة؛ لا أستطيع إثبات أنها مجانية في خطة المشروع، ولم أفعّلها.
6. جميع public tables RLS enabled، لكن ذلك لا يغني عن مراجعة كل function/view وصلاحيات EXECUTE.

### سياسة الصلاحيات المطلوبة قبل Go
- دوال admin_*: EXECUTE للمستخدم الموثق مقبول فقط إن كانت الدالة تتحقق داخلياً من private.is_admin().
- courier_*: يجب أن تربط auth.uid() بملف المندوب والطلب المسند إليه.
- customer_cancel_order: يجب أن تقصر الإلغاء على طلب المستخدم وفي حالة مسموحة فقط.
- get_customer_order_live_locations: لا تُظهر إلا الطلبات النشطة التي يملكها العميل.
- merchant_accept_order: عضوية المتجر والفرع الصحيحان.
- create_order_idempotent: طلب المستخدم الحالي ومفتاحه الفريد، وحساب كل الأموال في الخادم.
- get_delivery_quote: anon فقط للحقول اللازمة، بلا كشف إحداثيات دقيقة أو بيانات داخلية.
- لا سحب جماعي لـEXECUTE عن 26 routine؛ كل دالة تحتاج اختباراً إيجابياً وسلبياً مستقلاً.

## 10. تنظيف البيانات والمشاريع

| العنصر | القرار | السبب |
|---|---|---|
| Vercel `jib-platform-web` | أبقِ | المشروع الأساسي للويب |
| Vercel `jib-platform` | أرشف لاحقاً | فارغ |
| Vercel `jib` | أبقِ مؤقتاً ثم أرشف | قد يحتوي نطاق/روابط مستخدمة؛ يلزم نقل/تأكيد redirects أولاً |
| Vercel `jib-mcp-server` | تأجيل/أرشفة لاحقاً | MCP ليس Pilot blocker وآخر نشره ERROR |
| PR #1 MCP/PostHog | أبقِ مؤجلاً | لا يغير الطلبات |
| PR #3 | أبقِ مرجعياً ولا تدمج | التعويض لا يطابق 10/20/25 |
| PR #4 | أبقِ مرجعياً ولا تدمج | تاريخ staging أُعيد في #12 |
| PR #6 | أبقِ مرجعياً ولا تدمج | يتداخل مع #7 |
| product_option_groups (48) | أبقِ مخفياً | كلها inactive، تحتاج مراجعة لكل مجموعة |
| product_options (288) | أبقِ مخفياً | مرتبطة بمجموعات غير نشطة |
| صور الكتالوج المستورد | أخفِ | لم تثبت الحقوق |
| أسعار public_listing | أخفِ من الشراء | ليست أسعاراً معتمدة للبيع |
| catalog_orders | أبقِ read-only | سجل تاريخي؛ صفر صفوف حالياً |
| catalog_regions UI | أخفِ مؤقتاً | الجدول غير موجود في المخطط الحي |
| automatic featured products | أخفِ | ليس اختيار مدير |
| الكود اليدوي القديم/البدائل | أرشف بعد بحث الاستدعاءات والاختبارات | لا حذف حالياً |
| البيانات التشغيلية | أبقِ | ممنوع الحذف دون موافقة |

لم يُحذف أي مشروع أو سجل أو فرع أو ملف.

## 11. Android APKs

تم إعداد مصفوفة بناء لثلاثة تطبيقات فقط:
- JIB Customer — `ma.jib.customer`
- JIB Merchant — `ma.jib.merchant`
- JIB Courier — `ma.jib.courier`
- JIB Manager يبقى ويب.

نجاح بناء Android سابق موثق في run `48793187866`، لكن هذه الحزم كانت مبنية بمتغيرات ربط قاعدة الإنتاج، وهي نسخة أقدم. لم يتم تسليمها كحزم آمنة للاختبار الميداني.

تم تغيير workflow إلى `JIB Android UI Smoke APKs` مع حذف متغيرات Supabase والـAuth callback، والتحقق آلياً أن عميل Supabase غير مهيأ. هذه APKs الجديدة مفيدة لمراجعة واجهة المستخدم وتثبيت Capacitor، لكنها **لا تستطيع تسجيل الدخول أو الطلب** حتى ربط قاعدة اختبار معزولة.

ما يجب اختباره على جهاز حقيقي بعد إعداد بيئة الاختبار:
- تسجيل الدخول واسترجاع كلمة المرور.
- GPS عند فتح التطبيق وبعد قفل الشاشة.
- استمرار/توقف التتبع مع الوردية.
- إسناد AUTO ASSIGN.
- استلام الطلب والتسليم.
- COD ودفتر أجرة المندوب.
- التسوية كل 15 يوماً.
- حالة الطلب عند الزبون بعد التسليم.

لا يوجد Push حالياً. لا يوجد Google Play upload.

## 12. خطة التنفيذ القادمة

### P0 — قاعدة اختبار آمنة
1. إنشاء مشروع Supabase Development مستقل إذا كان مجانياً، أو استخدام Supabase local stack.
2. استعادة سجل الترحيلات 79 + الملفات الثلاثين المسترجعة + تحديد الملفات المحلية التسعة التي تحتاج مراجعة.
3. تشغيل clean bootstrap من الصفر ومقارنة schema diff؛ لا نستخدم قاعدة الإنتاج لهذا الاختبار.
4. تنفيذ اختبارات pgTAP/RLS/Functions على القاعدة المعزولة.

### P1 — المخطط الموحد والكتالوج
1. brands / brand_source_mappings.
2. product source mapping / canonical products.
3. branch_product_prices مع اعتماد السعر.
4. markup_dh على العلامة والمنتج مع precedence mode يمنع الجمع المزدوج.
5. slugs/codes وتقرير تعارضات قبل أي unique constraint.
6. featured_offers والتحكم الإداري.
7. صور مرخصة/توضيحية مع الحقوق والمطابقة.
8. أقرب فرع مفتوح + عنوان يدوي/حي دون مسافة مخترعة.

### P2 — الطلبات
1. عميل جديد ينشئ مباشرة في `orders`.
2. حساب السعر والتوصيل والهامش في الخادم.
3. إعادة استعمال `private.order_request_keys` الموجود.
4. COD ledger وتسجيل التسليم/المطابقة.
5. AUTO ASSIGN عبر Trigger القائم.
6. catalog_orders قراءة فقط مع بقاء البيانات القديمة.
7. خريطة Manager لحالة المندوبين وGPS المتأخر.

### P3 — واجهة وتشغيل
1. أقسام وأزرار وأيقونات موحدة، RTL، فراغ/تحميل/خطأ.
2. ترجمة فرنسية حقيقية لا مجرد عناوين.
3. إشعارات Realtime/داخل التطبيق؛ Push مرحلة لاحقة.
4. APK منفصل ومربوط بقاعدة التطوير بعد الموافقة على إعدادها.
5. اختبار سيناريو الطلب كاملاً على جهازين/ثلاثة مستخدمين اختبار.

### P4 — حماية وGo/No-Go
- اختبارات زبون A ضد زبون B، تاجر ضد تاجر، مندوب غير مسند، مستخدم عادي ضد Manager، anon ضد RPCs.
- اختبار تسعير الحدود حول 5 و13 و20 كلم.
- backup/rollback rehearsal.
- موافقة منفصلة قبل نقل migrations للقاعدة الحقيقية.
- موافقة منفصلة قبل دمج release في main.
- موافقة منفصلة قبل Vercel/Cloudflare Production.

## 13. قرار الجاهزية

**NO-GO للتجربة التجارية أو استقبال COD حقيقي.**

الأسباب الحاسمة:
- لا يوجد Supabase test project/branch.
- لا يوجد مندوب تشغيل فعلي ولا طلب حقيقي حتى الآن.
- لا يوجد جسر طلب مستورد إلى orders، وقد أوقفنا مسار الكتالوج القديم احترازياً.
- إصلاحات views/RPC/images في فرع الإصدار لم تُطبق على القاعدة الحقيقية.
- لا توجد نتيجة اختبار Android حقيقي بالخلفية.
- أقرب فرع/الحي اليدوي/العروض/markup/الفرنسية/خريطة المدير ليست مكتملة.
- Vercel Production يبقى على main القديم؛ لم يتم ترحيله أو نشره.

**ما أصبح جاهزاً للتقييم:** فرع تكامل موحد على GitHub، Previews غير متصلة بقاعدة الإنتاج، CI/Android workflows آمنة مبدئياً، حواجز عرض للكتالوج، وملفات SQL المقترحة.

**ما لا يجوز اعتباره جاهزاً:** تسجيل دخول ميداني، طلب فعلي، تعيين مندوب، تحصيل COD، دفع تسوية، أو إطلاق متجر/علامة مستوردة على التطبيق.

## 14. الروابط المهمة
- GitHub branch: https://github.com/hatimsawad/jib-platform/tree/release/jib-pilot
- GitHub Actions: https://github.com/hatimsawad/jib-platform/actions
- Vercel project: https://vercel.com/hatilswad-7642/jib-platform-web
- Cloudflare Preview workflow: https://github.com/hatimsawad/jib-platform/actions/workflows/jib-cloudflare-pages-deploy.yml
- Android workflow: https://github.com/hatimsawad/jib-platform/actions/workflows/jib-android-apks.yml


---

## 15. ملحق التحقق النهائي (بعد تشغيلات 13:52–13:54 UTC)

### رأس فرع الإصدار
- الفرع: `release/jib-pilot`
- آخر commit على فرع الإصدار عند آخر تحديث للتقرير: `c90f26993c6f82b44da93bcc4c607fb1754022c7`. آخر تغييرات التطبيق/الـworkflow قبل تحديثات التوثيق: `24dfdea64f704795a04cd1ea25104f5583299407`؛ التعديلات اللاحقة في هذا التقرير ودليل التثبيت توثيق فقط.
- الفرع غير محمي حالياً (`protected=false`). لم تتوفر أداة GitHub لإدارة Branch Protection/Rulesets في هذا الاتصال؛ لم أزعم تفعيلها. يجب تفعيل Require pull request + status checks + منع force-push والحذف من إعدادات المستودع بواسطة صلاحية Admin.

### الاختبارات الدقيقة
- GitHub Actions run `48796260064` على commit `ece11df`: **success**.
- سجل الاختبار يعرض 105 اختبار Node.js مرقماً حتى `ok 105`؛ ثم Vite 8.4.1 build نجح.
- Playwright: **7 passed** خلال 3.2 ثانية.
- تشغيل Build أتم خطوات: Install، dependency audit، npm check، Vite build، تثبيت Chromium، mobile workspace browser smoke tests، وحفظ ملف dependency audit/lock.
- هذا اختبار Frontend/Browser وليس اختبار PostgreSQL أو معاملات حقيقية.

### Cloudflare الدقيق
- Run `48795892220` على commit `24dfdea`: **success**.
- الخطوات كلها نجحت: unit tests، disconnected build، Wrangler config، `wrangler whoami`، ثم `wrangler preview`.
- سجل CI يثبت العبارة: `Verified: preview has no Supabase client or live database credentials.`
- Preview: https://release-jib-pilot-jib-platform.hatilswad.workers.dev
- Unique Preview: https://92f73ab9-jib-platform.hatilswad.workers.dev
- آخر commit بعد ذلك (ece11df) غيّر المستندات فقط؛ تشغيل Preview الخاص به ما زال في قائمة الانتظار. كود الواجهة نفسه مطابق لنسخة Preview الناجحة.
- لم ينفذ `wrangler deploy` ولم ينشر Production.

### Vercel الدقيق
- آخر Preview مبنية من رأس الفرع `ece11df` وحالتها READY.
- رابطها: https://jib-platform-8whcbb3p9-hatilswad-7642.vercel.app
- اسم المشروع: `jib-platform-web`، framework Vite، source Git.
- alias الظاهر: `jib-platform-web-git-release-jib-pilot-hatilswad-7642.vercel.app`
- متغيرا Supabase في Vercel لهما target=[production] فقط بعد التحديث. قيم Production لم تتغير. لا تستخدم Previews قديمة بُنيت قبل هذا التغيير لاختبار بيانات حقيقية.
- لا يوجد نشر Production جديد. Production ما زال على `main`.

### Android UI Smoke APKs
- Run `48795892189` على commit `24dfdea` كان يعمل عند آخر فحص.
- Customer: success، artifact `JIB-Customer-Android-APK`، id `16527523853`, size 5,214,021 bytes.
- Merchant: success، artifact `JIB-Merchant-Android-APK`، id `16528485494`, size 5,213,872 bytes.
- Courier: لا يزال job قيد التنفيذ عند نقطة القطع، لذلك لا يوجد تأكيد artifact بعد.
- تنزيل الحزم الحالية عبر GitHub Actions run: https://github.com/hatimsawad/jib-platform/actions/runs/48795892189
- هذه UI Smoke APKs مع Backend مفصول تماماً. لا تتضمن تسجيل الدخول أو أوامر حية؛ فائدتها تثبيت الواجهة والتحقق من Android/Capacitor والصلاحيات فقط. لا تعتبر APK تشغيل ميداني.

### فحص نصوص الدوال الحساسة (قراءة فقط من PostgreSQL)

| الدالة/المجموعة | ما تحققته من النص الفعلي | الحكم |
|---|---|---|
| `admin_assign_order` | تتحقق من `private.is_admin()`، وتقفل الطلب، وتتحقق من مندوب معتمد ومتصل وGPS حديث وحد 3 طلبات؛ EXECUTE للمستخدم العادي غير ممنوح | داخلي ومحمي |
| `admin_auto_assign_orders` | تتحقق من admin، وEXECUTE العادي غير ممنوح | داخلي ومحمي |
| `admin_create_courier_settlement` | تتحقق من admin، فترة لا تتجاوز 15 يوماً شاملة ولا مستقبلية، مندوب معتمد، لا تداخل مع تسوية أخرى | محمي وظيفياً |
| `admin_mark_courier_settlement_paid` | admin فقط، تقفل التسوية pending، تسجل حركة settlement سالبة وتحوّلها paid | محمي وظيفياً |
| `admin_reconcile_cod` | admin فقط، يشترط delivered + COD collected + courier، يضيف cod_remitted ثم يغير payment_status إلى reconciled | محمي وظيفياً |
| `admin_review_branch/store/product/courier` | admin فقط، يتحقق من حالات المراجعة؛ قبول المندوب يشترط ملف KYC مملوكاً له في bucket الخاص | محمي وظيفياً |
| `admin_update_branch_hours` | admin فقط، يتحقق من timezone Africa/Casablanca وبنية JSON وأيام الأسبوع وحالات override | محمي وظيفياً |
| `admin_list_audit_events` | admin فقط، حد استرجاع بين 1 و100 | محمي وظيفياً |
| `admin_update_catalog_order_status` و`admin_update_catalog_order_item_price` | admin فقط، لكنهما ما زالتا قابلتين للتنفيذ لحساب admin؛ الواجهة الجديدة لا تستخدمهما وتعرض السجل للقراءة فقط | يجب إيقاف الكتابة في ترحيل لاحق بعد التحقق |
| `courier_heartbeat` | `auth.uid()` يجب أن يكون courier معتمداً ومتصلًا؛ يتحقق من الإحداثيات والدقة ويحدث موقعه الذاتي فقط | مقيّد بالهوية |
| `courier_ingest_location` | يربط الحدث بـ`auth.uid()`، approved+online، يرفض الوقت المستقبلي، dedupe بمفتاح (courier,event)، ويحدّث الموقع الحي فقط للآخر 60 ثانية مع حفظ تاريخ 90 يوم | مقيّد بالهوية |
| `courier_resubmit_kyc` | يفرض مسار الملف يبدأ بمعرف المستخدم ويطابق owner_id في bucket الخاص؛ لا يسمح بإعادة KYC لمندوب approved | مقيّد بالهوية |
| `courier_set_online` | يعمل على ملف المندوب نفسه المعتمد؛ لا يسمح بالخروج مع طلبات assigned/picked_up | مقيّد بالهوية |
| `courier_update_order_status` | يشترط الطلب مسنداً إلى auth.uid()؛ انتقالات assigned→picked_up→delivered فقط؛ يكتب أجرة التوصيل وCOD في قيدين منفصلين | مقيّد بالهوية |
| `courier_wallet_summary` | يجمع ledger الخاص بـauth.uid() فقط | مقيّد بالهوية |
| `customer_cancel_order` | يحدّث فقط طلب العميل نفسه بحالة placed | مقيّد بالملكية |
| `get_customer_order_live_locations` | يعيد مواقع طلبات العميل نفسه، حالات assigned/picked_up، آخر دقيقتين فقط | مقيّد بالملكية |
| `merchant_accept_order` | يشترط `private.is_store_member(order.store_id)` وحالة placed | مقيّد بعضوية المتجر |
| `create_order_idempotent` | يحجز (auth.uid(), request_id) في المفتاح المركب؛ يعيد order_id السابق عند إعادة الطلب؛ ينشئ الطلب عبر الدالة الداخلية | أساس منع التكرار موجود |
| `get_delivery_quote` | anon/auth، يتحقق من الإحداثيات والفرع approved/open، يعيد branch_id والمسافة والرسوم فقط ولا يعيد إحداثيات الفرع | مقبول كمبدئي قبل تسجيل الدخول مع ضرورة rate limit ومراجعة الإساءة |
| `create_catalog_order` (5 args) | authenticated؛ لا يشترط GPS؛ ينشئ في catalog_orders من قوائم import | خطر قديم؛ يحتاج revoke بعد اختبارات |
| `create_catalog_order` (7 args) | authenticated؛ يشترط GPS لكنه يقبل price_source_status public_listing؛ ينشئ في catalog_orders ولا يطلق auto assign | خطر حالي مهم؛ يحتاج revoke وإبقاء الجدول تاريخياً |

كل النصوص تمت قراءتها باستعلامات SELECT؛ لم أجرّب انتحال أدوار أو كتابة صفوف أو تغيير الصلاحيات. لذلك هذا code review static وليس اختبار RLS فعلياً بين حسابات متعددة.

### ثغرات لا تزال تمنع Go
1. `customer_store_branches` SECURITY DEFINER لا يزال في القاعدة؛ لا يمكن إصلاحه من الفرع وحده.
2. RPC `create_catalog_order` overloads ذات 5 و7 معاملات ما زالت مخولة للمستخدم authenticated في القاعدة.
3. View/function `customer_catalog_products` الحية لا تطبق بعد حجب الصور غير المعتمدة.
4. لا توجد قاعدة اختبار منفصلة، ولا سجلات courier_profiles أو orders حية.
5. Branch Protection لم يتم تفعيلها.
6. Android Courier APK لم يكن artifact ناجحاً في آخر نقطة تحقق.
7. لا يمكن إثبات رحلة GPS الخلفي وCOD والتسوية بدون بيئة اختبار وحسابات ميدانية منفصلة.



## 16. تصحيح حالة Android بعد اكتمال التشغيل

تم استكمال تشغيل Android UI Smoke رقم `48795892189` في 11 ديسمبر 2026 الساعة 13:53:51 UTC، والنتيجة النهائية **success**. جميع jobs الثلاثة نجحت:

| التطبيق | Artifact | الحجم | الانتهاء |
|---|---|---:|---|
| Customer | `JIB-Customer-Android-APK` | 5,214,021 bytes | 25 ديسمبر 2026 |
| Merchant | `JIB-Merchant-Android-APK` | 5,213,872 bytes | 25 ديسمبر 2026 |
| Courier | `JIB-Courier-Android-APK` | 5,213,854 bytes | 25 ديسمبر 2026 |

رابط الحزم الثلاثة: https://github.com/hatimsawad/jib-platform/actions/runs/48795892189

هذه النتيجة تصحح ملاحظة القسم 15 التي كتبت حين كان job المندوب جارياً. الحزم كلها مفصولة عن Supabase؛ لذلك لا تزال UI Smoke فقط وليست Pilot Operational APKs.

**دليل التثبيت والاختبار بالعربية:**  
`docs/JIB_ANDROID_UI_SMOKE_INSTALL_GUIDE_AR_2026-12-11.md`

## 17. حالة الملفات المرجعية النهائية

- التقرير: `docs/JIB_PILOT_IMPLEMENTATION_STATUS_2026-12-11.md`
- مقترح المخطط SQL (للمراجعة فقط): `docs/proposals/JIB_PILOT_UNIFIED_SCHEMA_2026-12-11.sql`
- دليل Android: `docs/JIB_ANDROID_UI_SMOKE_INSTALL_GUIDE_AR_2026-12-11.md`
- المقترح السابق لتحويل catalog_orders موسوم SUPERSEDED ومحتفظ به كسجل تاريخي؛ يمنع تشغيله.
- جميع الملفات محفوظة على `release/jib-pilot` وليست على `main`.


## 18. ملخص آخر تحقق على رأس الفرع

- رأس الفرع: `c90f26993c6f82b44da93bcc4c607fb1754022c7`.
- Build Verification على الرأس نفسه: run `48796847645` **success**.
- Vercel Preview للرأس نفسه: **READY** — https://jib-platform-i0jehhmct-hatilswad-7642.vercel.app
- Cloudflare Preview run `48796847568` كان قيد التنفيذ عند آخر تحقق. آخر Preview مكتمل بنجاح على كود التطبيق نفسه (24dfdea) هو https://release-jib-pilot-jib-platform.hatilswad.workers.dev
- Vercel Production لم يتغير: آخر Production ما زال commit `a8a408edf0e0672bc9046889e82f2daf3aa69bf` من `main`.
- `main` لم يتغير، وقاعدة Supabase الحقيقية لم تتغير.

