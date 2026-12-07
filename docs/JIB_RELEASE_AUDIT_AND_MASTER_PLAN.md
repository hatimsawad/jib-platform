# JIB — تدقيق ما قبل الإطلاق والخطة الهندسية الرئيسية

**تاريخ التدقيق:** 2026-12-03
**آخر تحقق CI:** GitHub Actions run #86 — 7/7 اختبارات ناجحة وVite build ناجح.  
**المستودع:** `hatimsawad/jib-platform`  
**فرع العمل:** `jib-v2-clean`  
**النطاق:** مشروع JIB الحالي فقط، ومشروع Supabase الحالي، ومشروع Vercel الحالي.

> هذا الملف يفرّق بين ما تم التحقق منه، وما هو نقص معروف، وما يحتاج قراراً من صاحب المشروع. نجاح البناء أو وجود كود للميزة لا يعني أنها اختُبرت في التشغيل الفعلي.

## 1. ملخص تنفيذي

النسخة الحالية أساس تطوير صالح لمواصلة العمل، لكنها **ليست جاهزة للإطلاق التجاري**. تم التحقق من أن اختبارات GitHub Actions رقم 86 نجحت: 7 اختبارات من 7، كما نجح بناء Vite. وتم تشغيل اختبار SQL الأمني الموسع على قاعدة JIB بعد إضافة حماية اعتماد المتجر.

لكن جداول التشغيل الجديدة لا تحتوي حالياً على أي متجر أو فرع أو منتج أو طلب أو ملف مندوب. لذلك لم تُختبر دورة طلب حقيقية بين الزبون والتاجر والمندوب والمدير. كما أن نظام تسوية مستحقات التجار غير موجود، وهذه فجوة مالية تمنع استقبال طلبات تجارية حقيقية.

## 2. خط الأساس المثبت

| العنصر | ما تم التحقق منه | الدلالة |
|---|---|---|
| GitHub Actions | التشغيل #84 ناجح؛ 7/7 اختبارات؛ Vite build ناجح | يثبت سلامة الاختبارات الحالية والبناء فقط |
| مساحات JIB | المسارات `/`, `/merchant`, `/courier`, `/manager` | أربع مساحات داخل SPA واحدة، وليست أربعة APK أو أربعة مشاريع نشر |
| Supabase | 13 جدولاً جديداً في `public` مع RLS | أساس قاعدة البيانات موجود |
| ترحيلات Supabase | 11 ترحيلاً مسجلاً، وآخرها حماية تعديلات كتالوج التاجر قبل اعتماد المتجر | الترحيل الأخير مطبق وموجود في المستودع بالاسم المطابق |
| كتالوج التشغيل | المتاجر 0، الفروع 0، المنتجات 0 | لا توجد بيانات تجارية حقيقية للاختبار |
| الطلبات والمندوبون | الطلبات 0، ملفات المندوبين 0 | لا يوجد اختبار End-to-End فعلي |
| مستودع KYC | خاص، حد 5MB، الأنواع JPG/PNG/PDF | إعداد التخزين مؤكد؛ اختبار الرفع والقراءة بحسابات حقيقية ما زال مطلوباً |
| Security Advisor | 16 دالة SECURITY DEFINER قابلة لاستدعاء authenticated، وتحذير حماية كلمات المرور المسرّبة معطلة | التحذير الأول ليس دليلاً وحده على ثغرة؛ يلزم فحص كل دالة واختبار صلاحيات الأدوار |
| Vercel Preview | آخر Preview ظاهر قديم ويشير إلى commit `dee22978` | لا توجد نسخة Preview حديثة تثبت تغييرات الفرع الحالي على الهاتف |

## 3. سجل النواقص والأخطاء حسب الأولوية

### P0 — موانع الإطلاق التجاري

**P0.1 — دفتر مستحقات التجار غير موجود**
- الموجود: إجمالي الطلب، تحصيل COD، أجرة المندوب، وتسليم COD إلى JIB.
- المفقود: حصة المتجر من المبيعات، عمولة JIB إن وجدت، رصيد المتجر، كشف تسوية، إثبات دفع، وآلية معالجة الفروقات.
- القرار المطلوب قبل التنفيذ: نموذج العمولة، دورية التسوية، وسيلة الدفع، ومن يتحمل فروقات/إلغاءات الطلبات.
- لا تنشئ أي معادلة مالية افتراضية قبل اعتماد السياسة.

**P0.2 — لا توجد دورة طلب حقيقية قابلة للاختبار**
- لا توجد متاجر أو منتجات أو فروع أو مندوبون أو طلبات في الجداول التشغيلية.
- لا يمكن إثبات الطلب والتوزيع والتحصيل والتسوية من خلال اختبارات الوحدة وحدها.
- يلزم إدخال بيانات حقيقية مصرح بها، واستخدام حسابات منفصلة للزبون والتاجر والمندوب والمدير.

**P0.3 — لا يوجد Preview حديث للنسخة الحالية**
- الرابط المتاح يعود إلى بناء أقدم.
- لا تعتمد عليه لإقرار صلاحية الإصلاحات الحالية.
- لا تتجاوز حصة Vercel المجانية بترقية أو خطة مدفوعة دون موافقة صريحة.

### P1 — أمن وتشغيل أساسيان

**P1.1 — حماية كلمات المرور المسرّبة معطلة**
- أكد Security Advisor أن Leaked Password Protection غير مفعلة.
- يجب تفعيلها من إعدادات Supabase Auth ثم التحقق من النتيجة.

**P1.2 — مراجعة شاملة لدوال SECURITY DEFINER**
- يوجد 16 إجراءً من هذا النوع قابلاً للاستدعاء من authenticated.
- لا تسحب EXECUTE جماعياً؛ التطبيق يعتمد على هذه الإجراءات.
- افحص كل دالة بحثاً عن `auth.uid()`، وملكية السجل، وفحص دور المدير/عضوية التاجر/اعتماد المندوب، ثم نفّذ اختبارات رفض بحسابات منفصلة.
- يجب ألا يستطيع anon تنفيذ أي إجراء محمي، وألا يستطيع مستخدم موثق التصرف في بيانات مستخدم آخر.

**P1.3 — المسافة المستخدمة تقديرية بخط مستقيم**
- دالة إنشاء الطلب تستخدم Haversine بين الفرع وموقع الزبون.
- هذا ليس طول مسار الطريق؛ قد يغيّر شريحة أجرة المندوب.
- قبل التشغيل، اعتمدوا تعريف المسافة التجارية: مستقيمة أم مسافة طريق، ثم اختبروا الحالات حول 5 كم و13 كم. لا تُغير شرائح 10/20/25 درهماً دون قرار صريح.

**P1.4 — تتبع GPS في PWA محدود عند الخلفية**
- المتصفح لا يضمن استمرار GPS عند تعليق Android للتطبيق.
- يلزم اختبار فعلي على هاتف Android، مع توثيق حدود PWA.
- إذا كان التتبع بالخلفية إلزامياً للتشغيل، يصبح تطبيق Android أصلي مع Background Location مشروع تنفيذ مستقل داخل نطاق JIB، ولا يُدّعى إنجازه قبل الاختبار.

**P1.5 — سياسة الاحتفاظ بوثائق KYC غير محددة**
- المخزن خاص ومحدود، لكن مدة الاحتفاظ بوثائق الهوية وآلية حذف الوثائق القديمة غير محسومة.
- يجب اعتماد مدة واضحة، وتوثيق من يستطيع القراءة، وتنفيذ حذف آمن قابل للتدقيق.

### P2 — جودة المنتج وتجربة التشغيل

**P2.1 — لا يوجد تتبع خريطة حي للزبون**
- واجهة طلباتي تعرض حالة الطلب وتحدّثها دورياً.
- لا توجد حالياً خريطة عميل تُظهر موقع المندوب.
- قبل بناء ذلك، صمّم صلاحية قراءة محدودة لموقع مندوب الطلب النشط فقط، مع إيقاف الإتاحة بعد انتهاء/إلغاء الطلب، دون كشف سجل GPS التاريخي.

**P2.2 — تحرير بيانات المنتج والفرع غير مكتمل**
- التاجر يستطيع إضافة منتج/فرع، وإيقاف/تفعيل منتج معتمد، وفتح/إغلاق فرع معتمد.
- واجهة تحرير الاسم والسعر والوصف والعنوان والإحداثيات بعد الإدخال ليست مكتملة.
- أضف تحريراً مضبوطاً للحقول المسموحة مع إبقاء حالة الاعتماد تحت يد المدير، واجعل تعديل السعر يعيد المنتج إلى المراجعة عند الحاجة.

**P2.3 — الإشعارات والاتصال غير منفذة**
- لا توجد حالياً Push أو SMS أو WhatsApp أو مكالمات آلية متكاملة.
- لا تجعلها شرطاً للإصدار التجريبي الأول قبل اكتمال الطلب وCOD؛ أضفها كمرحلة لاحقة بمزود مجاني/مفتوح أو بعد موافقة مدفوعة صريحة.

**P2.4 — تغطية الاختبارات محدودة**
- الاختبارات السبعة الحالية تغطي المسارات، واستعادة كلمة المرور، وحالة اعتماد المتجر في الواجهة، والتحقق من رقم الهاتف.
- اختبار SQL الأمني مفيد لكنه ليس اختبار مستخدم حقيقي ولا اختبار متصفح.
- يلزم إضافة اختبارات وحدات للمنطق المالي والحالات، واختبارات تكامل، واختبارات متصفح E2E بعد توفر Preview.

**P2.5 — لا توجد نتيجة Load Test**
- هدف 10,000 مستخدم متزامن ليس حقيقة مثبتة.
- لا تستخدم هذا الرقم في الإعلان أو التخطيط التشغيلي قبل اختبار تحميل موثق يحدد التزامن والـlatency والأخطاء وحدود قاعدة البيانات.

## 4. خطة التنفيذ المقترحة

### المرحلة 0 — تثبيت خط الأساس ومنع الانحراف
- تجميد النطاق: المستودع والفرع ومشروعا Supabase وVercel الحاليان فقط.
- لا إنشاء مشاريع أو فروع أو قواعد بيانات جديدة.
- جرد الترحيلات ومطابقة كل ملف مع سجل Supabase.
- تثبيت CI كشرط لكل تغيير.
- تحديث سجل الأخطاء بعد كل إصلاح مع رابط commit ودليل الاختبار.

**بوابة الخروج:** لا يوجد migration مفقود/مكرر، والبناء والاختبارات ناجحان.

### المرحلة 1 — حسم النموذج المالي
- اعتماد عمولة JIB أو عدمها.
- اعتماد موعد وطريقة دفع مستحقات المتاجر.
- تعريف معالجة COD: من يحتفظ به، ومتى يُسلم للمتجر، وما الذي يسجل في دفتر JIB.
- تصميم دفتر مستقل لمستحقات التاجر، ودفتر عمولة المنصة، وسجل التسويات.
- جعل العمليات المالية idempotent مع قيود تمنع تسجيل التسوية مرتين.
- كتابة اختبارات SQL للرصيد والمطابقة والتسوية.

**بوابة الخروج:** كل مبلغ من الطلب له صاحب واضح، وقيد مالي قابل للمراجعة، ولا يمكن اعتبار الدفع تمّ قبل إثباته.

### المرحلة 2 — الأمن والهوية والصلاحيات
- تفعيل حماية كلمات المرور المسرّبة.
- مراجعة دوال SECURITY DEFINER واحدة واحدة.
- اختبارات وصول إيجابية وسلبية لأربعة حسابات حقيقية منفصلة.
- اختبار عزل بيانات الطلبات والكتالوج والـKYC والـGPS والمحافظ.
- مراجعة مسارات استعادة كلمة المرور وRedirect URLs على Preview.
- تعريف سياسة الاحتفاظ بوثائق KYC وإجراء حذف آمن.

**بوابة الخروج:** لا يوجد وصول بين الأدوار أو بين حسابين من الدور نفسه، وكل دالة محمية لها اختبار.

### المرحلة 3 — دورة التاجر والكتالوج
- طلب المتجر وموافقة المدير.
- بعد الموافقة: إضافة فرع ثم موافقة المدير.
- إضافة منتجات ثم موافقة المدير.
- تحرير المنتج والفرع عبر حقول محددة، مع إعادة المراجعة لأي تغيير مؤثر.
- التأكد أن التاجر لا يستطيع اعتماد نفسه أو تغيير ملكية متجره.
- عرض سبب الرفض وإمكانية إعادة التقديم.

**بوابة الخروج:** تاجر مصرح له يكمل الدورة، ولا يظهر شيء للزبون قبل الاعتماد.

### المرحلة 4 — دورة الزبون والطلب
- التسجيل، الهاتف، العنوان، الموقع، اختيار فرع مفتوح، سلة متجر واحد.
- عرض تفاصيل المبلغ: المنتجات، رسوم التوصيل، الإجمالي.
- رفض السعر القديم والمنتج الموقوف والرسوم غير المضبوطة من الخادم.
- منع الإرسال المتكرر للطلب.
- إظهار حالات الطلب وتاريخها وأسباب الفشل بوضوح.
- اختبار إلغاء الطلب قبل قبول المتجر فقط.

**بوابة الخروج:** طلب حقيقي ينشأ مرة واحدة وبأسعار محسوبة في الخادم.

### المرحلة 5 — الإسناد والمندوب وGPS
- اعتماد المندوب والتحقق من وثائقه.
- بدء/إنهاء الوردية، نبض GPS، stale/offline بعد 60 ثانية.
- اختبار AUTO ASSIGN عند قبول التاجر وعند عودة مندوب متاح.
- منع إسناد طلبين نشطين للمندوب نفسه.
- اختبار الحالات حول 5 كم و13 كم.
- تجربة GPS على Android في الواجهة والخلفية، مع تسجيل حدود PWA.
- عدم إضافة قبول/رفض يدوي من المندوب.

**بوابة الخروج:** طلب يصل من accepted إلى assigned ثم picked_up ثم delivered دون تضارب في الإسناد أو الأجرة.

### المرحلة 6 — JIB Manager والمطابقة المالية
- مراجعة المتاجر والفروع والمنتجات والمندوبين.
- متابعة الطلبات العالقة التي لم تجد مندوباً.
- لوحة COD منفصلة عن أرباح المندوب.
- دفتر مستحقات التاجر وعمولة JIB والتسويات.
- تقارير المطابقة اليومية والفترة 15 يوماً.
- تسجيل الدفع اليدوي بعد حدوثه فعلياً فقط.

**بوابة الخروج:** كل طلب مغلق تشغيلياً ومالياً؛ لا فرق غير مفسر بين COD وأرصدة الأطراف.

### المرحلة 7 — الجودة والاختبار الميداني
- اختبارات E2E على المتصفح: الزبون، التاجر، المندوب، المدير.
- اختبارات عربية RTL وفرنسية على شاشات الهاتف.
- اختبار انقطاع الشبكة وتكرار النقر وإعادة التحميل والروابط المباشرة.
- اختبار أذونات الموقع والملفات وأخطاء البريد.
- اختبار جهاز Android فعلي.
- Load Test تدريجي مع تقرير قابل لإعادة التنفيذ.
- لا تعتمد 10,000 مستخدم متزامن إلا بعد نتيجة موثقة.

**بوابة الخروج:** تقرير QA بلا P0 أو P1 مفتوح، وتوثيق كل مشكلة متبقية.

### المرحلة 8 — Preview ثم قرار Production
- انتظار توفر حصة Vercel المجانية، دون ترقية مدفوعة.
- إنشاء Preview على المشروع نفسه فقط.
- اختبار المسارات الأربعة وتسجيل الدخول واستعادة كلمة المرور.
- مراجعة logs وRLS وE2E على Preview.
- الرجوع عن الإصدار إذا فشل أي اختبار حرج.
- Production يتطلب موافقة صريحة بعد إغلاق بوابات الإطلاق.

## 5. تعريف "جاهز للإطلاق"

لا يعتبر JIB جاهزاً حتى تتحقق جميع النقاط التالية:
1. لا توجد أخطاء P0 أو P1 مفتوحة.
2. CI والبناء ناجحان على آخر commit المراد نشره.
3. أربعة حسابات حقيقية تثبت العزل والصلاحيات.
4. متجر حقيقي معتمد وفرع ومنتجات حقيقية معتمدة.
5. طلب COD حقيقي يمر من الإنشاء حتى التسليم.
6. دفتر المندوب وCOD ودفتر مستحقات التاجر وعمولة JIB متطابقة.
7. GPS وسياسة KYC والاحتفاظ بالبيانات مختبرة.
8. Preview حديث اجتاز E2E على الهاتف.
9. لا توجد وعود عن الدفع الإلكتروني أو APK أو 10,000 مستخدم أو إشعارات غير منفذة.

## 6. ضوابط فريق الوكلاء الهندسي

- قائد تقني واحد يملك ترتيب العمل ودمج التغييرات.
- وكيل Backend/Supabase يراجع SQL وRLS وRPC والقيود المالية.
- وكيل Frontend يراجع مساحات الزبون والتاجر والمندوب والمدير.
- وكيل QA يكتب الاختبارات ويعيد إنتاج الأخطاء ولا يكتفي بقراءة الكود.
- وكيل Release/DevOps يراجع CI وVercel وSupabase دون نشر Production.
- يمنع تعديل الملف نفسه بالتوازي من أكثر من وكيل.
- كل مهمة لها: المشكلة، الدليل، التعديل، الاختبار، commit، حالة النشر.
- لا يجوز لأي وكيل اختراع بيانات أو سياسة مالية أو الموافقة على إنفاق.
- لا تُرسل مفاتيح سرية أو وثائق هوية أو بيانات عملاء إلى نماذج خارجية.

## 7. ضوابط لا يجوز كسرها

- JIB فقط؛ لا تلمس FILOVO أو BLACKNESS/ZAYRO أو BLAD.
- استخدم الفرع الحالي `jib-v2-clean`؛ لا تنشئ فرعاً جديداً.
- استخدم مشروع Supabase الحالي ومشروع Vercel الحالي فقط.
- لا تحذف `legacy_jib_v1` ولا تعِد تهيئته.
- لا تضف متاجر أو منتجات أو أسعاراً أو تقييمات وهمية.
- لا تضف خدمات أو خططاً مدفوعة دون موافقة صريحة.
- لا تنشر Production تلقائياً.
- لا تغيّر أجور المندوب 10/20/25 درهماً ولا سياسة COD دون قرار صريح.
- لا تضف تعويض انتظار أو تعويض إلغاء غير معتمد.
- لا تدّعِ اختباراً لم يحدث فعلياً.

## 8. مخرجات كل دورة عمل

في نهاية كل دفعة تغييرات، قدّم:
1. الأخطاء التي عولجت وما بقي مفتوحاً.
2. الملفات والترحيلات التي تغيرت.
3. نتائج الاختبارات بالأرقام وروابط CI.
4. حالة Supabase وVercel بدليل حديث.
5. القرار التالي المطلوب من صاحب المشروع فقط إن كان لا يمكن التنفيذ بدونه.


---

## 9. تحديث خط الأساس — 2026-12-07

هذا التحديث أحدث من تاريخ التدقيق الأصلي أعلاه، ويصحح الأرقام القديمة دون حذف السجل التاريخي.

### 9.1 المستودع والاختبارات

- الفرع الهندسي الحالي: `feat/jib-product-images-watermark`؛ آخر تغييرات التطبيق عند `6709ae9`، وما بعدها تغييرات توثيق واختبارات SQL فقط. الفرع ما زال غير مدمج في `main` أو `jib-v2-clean`.
- آخر CI مكتمل على رأس الفرع قبل تحديث التوثيق: run `47727762851` ناجح؛ 66/66 اختبار Node، وبناء Vite ناجح، و7/7 اختبارات Playwright لمساحات الهاتف، وnpm audit أظهر 0 ثغرات بكل درجات الخطورة.
- آخر APKs: Android run `47714125446` (#93) نجح في بناء Customer/Merchant/Courier/Manager مع التحقق من معرّفات الحزم. commit البناء `6709ae9` هو آخر commit غيّر ملفات التطبيق؛ المقارنة مع رأس الفرع الحالي تُظهر أن كل ما بعده توثيق واختبارات SQL فقط، لذلك ملفات APK تمثل آخر كود تطبيق. وهي Debug APK وليست Release-signed.
- تم تشغيل `supabase/tests/jib_v2_security.test.sql` على قاعدة JIB الفعلية داخل معاملة تنتهي بـ`ROLLBACK`. اجتاز فحوص RLS والكتالوج والأسعار غير المنشورة، واستمرار GPS طوال جلسة المندوب المعتمد، وشروط AUTO ASSIGN عند قبول التاجر وعودة المندوب.

### 9.2 قاعدة البيانات والكتالوج الحالي

| العنصر | العدد/الحالة |
|---|---:|
| متاجر تشغيلية معتمدة | 1 |
| فروع تشغيلية معتمدة | 1 |
| منتجات تشغيلية متاحة | 113 |
| طلبات تشغيلية | 0 |
| ملفات مندوبين | 0 |
| حسابات JIB Manager الإدارية | 1 |
| عضويات مالك تاجر | 1 |
| حسابات Auth مسجلة | 2 |
| سجلات متاجر/علامات في دليل الاستيراد | 340 |
| سجلات منتجات في دليل الاستيراد | 823 |
| أسعار عامة مرصودة | 820 |
| أسعار مصنفة `not_public` | 3 |
| أسعار غير عامة ظهرت في اختبار anon | 0 |
| روابط صور مسجلة | 823 |

حالة متاجر الدليل: 84 `branch_listing` و256 `brand_listing`. من بينها 290 شراكة مصنفة authorized (54 فرعاً و236 علامة) و50 unverified (30 فرعاً و20 علامة). وبحسب تصنيف التغطية، 302 `verified_listing` (272 authorized و30 unverified) و38 `brand_list_only` (18 authorized و20 unverified). اعتماد الإدراج في الدليل لا يثبت وجود عقد تجاري أو جاهزية فرع للطلبات.

**تحفظ الصور:** جميع سجلات صور الدليل موسومة حالياً `licensed` في قاعدة البيانات، لكن لا يوجد عمود مستقل يحفظ وثيقة الترخيص أو دليل موافقة صاحب الصورة، كما أن 451 رابطاً تأتي من نطاقات Glovo/Yassir. لا يجوز اعتبار هذا الوسم وحده إثباتاً قانونياً لحقوق إعادة الاستخدام التجاري. يلزم إرفاق دليل الترخيص/موافقة التاجر أو استبدال الصورة بأصل مقدم من التاجر قبل الإطلاق التجاري الواسع. لم يثبت هذا التدقيق تحميل كل رابط صورة بنجاح. كذلك فإن صور المنتجات التشغيلية الـ113 كلها على نطاقات Glovo (109 `glovo.dhmedia.io` و4 `glovoapp.com`) ولا يوجد في جدول المنتجات التشغيلي حقل يثبت حق استخدامها.

### 9.3 التسعير والسياسات التجارية

- رسوم التوصيل التي يدفعها الزبون: معطلة، والقيمة الحالية 0.00 MAD. لا تُفعّل مجاناً ولا تضع مبلغاً افتراضياً دون قرار صاحب المشروع.
- أجرة المندوب تبقى 10 MAD حتى 5 كم، و20 MAD لأكثر من 5 وحتى 13 كم، و25 MAD لأكثر من 13 كم.
- COD هو وسيلة الدفع الأولية؛ تحصيل COD وتسليمه إلى JIB وأجرة المندوب قيود منفصلة.
- لا توجد موافقة مثبتة على زيادة 2 MAD على المنتجات أو عمولة JIB أو مواعيد صرف مستحقات التجار. لا تنشئ أياً منها تلقائياً.
- توجد آليات دفتر المندوب وCOD وتسويات المندوب، لكن دفتر مستحقات التجار/عمولتهم/تسويتهم ما زال يحتاج قراراً وتصميماً قبل إغلاق الدورة المالية التجارية.

### 9.4 النشر

- في مشروع Vercel الصحيح `jib-platform-web`، أحدث Preview بحالة READY هو deployment `dpl_42TjJt9ZUJgRzY6hPzxmh7QYUBj4` على فرع العمل، commit `32f7003`. الرابط: `https://jib-platform-cp3u81mfx-hatilswad-7642.vercel.app`.
- تم التحقق أن هذا Preview محمي بتسجيل دخول Vercel (`login_required`)؛ هو مخصص للمراجعة الداخلية وليس رابطاً عاماً للزبائن. آخر تحديث بعده في GitHub هو سجل QA توثيقي فقط؛ لا توجد تغييرات تطبيق بعد Preview.
- الرابط العام القديم `jib-git-feat-jib-product-images-watermark-hatilswad-7642.vercel.app` تابع لمشروع Vercel القديم `jib` عند commit `34cb8d9`. تم التحقق أنه يستخدم نفس Supabase URL ونفس publishable key، وهو الوجهة العامة الحالية لروابط استعادة كلمة المرور في APK؛ لا تستخدمه كواجهة JIB الحالية.
- محاولة إنشاء Preview جديد مباشرة عبر API رُفضت بسبب حد Vercel Hobby (HTTP 402)، لكن تكامل GitHub/Vercel أنشأ تلقائياً Preview READY بعد ذلك. لم تتم ترقية الخطة أو أي عملية دفع؛ المشروع لا يزال على Hobby.
- نشر Production ما زال على `main` القديم، وليس على فرع العمل الحالي. توجد خمسة Pull Requests مسودة مفتوحة على `jib-v2-clean`، ولا يوجد PR يجمع رأس الفرع الحالي. لا تدمج أو تنشر Production قبل مراجعة التغييرات وإغلاق موانع الإطلاق.
- مشروع Vercel على خطة Hobby؛ لا ترقية مدفوعة ولا تجاوز حدود الخطة.
- لا يوجد دليل اختبار حمولة يثبت 10,000 مستخدم متزامن.

### 9.5 موانع الإطلاق التجاري الحالية

1. لا توجد دورة طلب حقيقية بعد؛ عدد الطلبات صفر ولا يوجد مندوب معتمد. يوجد حساب مدير واحد وعضوية مالك متجر واحدة، لكن لا يوجد ملف مندوب.
2. رسوم التوصيل غير محددة/غير مفعلة.
3. نموذج مستحقات التاجر والعمولة والتسوية غير معتمد.
4. حقوق الصور المسجلة تحتاج أدلة موثقة، خصوصاً روابط Glovo/Yassir؛ لا توجد صور أصلية موثقة حالياً في الكتالوغ التشغيلي.
5. قائمة McDonald's التشغيلية 113 منتجاً لا تطابق كامل ملف المالك؛ توجد فروق أسعار واضحة (مثل McFizz وMilkShake وEau Sidi Ali وMcFlurry) ونقص في عناصر McCafé. وثّقنا الفروقات في `docs/MCDONALDS_MENU_RECONCILIATION.md` ولم نغيّر أسعار الطلب الحية.
6. يجب إجراء اختبار ميداني على Android لحركة GPS بالخلفية، ثم اختبار دورة COD كاملة بحسابات منفصلة.
7. الإشعارات الحالية داخل التطبيق عبر Realtime/polling وتنبيهات JIB Manager؛ لا يوجد تكامل Push/FCM مثبت، فلا تعتبر التنبيهات الخلفية/المقفلة جاهزة.
8. تحذير حماية كلمات المرور المسرّبة في Supabase Auth غير قابل للإزالة على خطة Free؛ توثيق Supabase يذكر أن فحص HaveIBeenPwned متاح على Pro وما فوق فقط. لم نرقِّ الخطة. يمكن على Free تقوية الحد الأدنى لطول كلمة المرور وتعقيدها من إعدادات Auth، لكن لم نغيّر إعدادات الحساب دون مراجعة مالكه. راجع: https://supabase.com/docs/guides/auth/password-security.

**حالة الإصدار:** نسخة هندسية متقدمة وPreview قابلة للاختبار، وليست إطلاقاً تجارياً جاهزاً. يمنع إعلان جاهزية الطلبات أو التوصيل قبل إغلاق البنود أعلاه.


### 9.6 Follow-up verification — 2026-12-07 12:06 UTC

- Dependency audit enforcement was hardened: `.github/workflows/jib-build.yml` now fails CI on High/Critical npm audit findings instead of continuing on audit failure.
- Verification commit: `a60b27ff08416f05adf2c50e5c8d5af4c3010960`; CI run `47816546986` completed successfully.
- npm audit: 0 vulnerabilities across info/low/moderate/high/critical.
- Tests: 66/66 Node tests; Vite production build passed; 7/7 Playwright mobile workspace smoke tests.
- Supabase security advisor still reports 20 authenticated-callable SECURITY DEFINER functions. Manual schema review confirmed no anon EXECUTE, fixed search_path on all reviewed public SECURITY DEFINER functions, admin RPCs check `private.is_admin()`, and user-facing RPCs check `auth.uid()`. These are intentional guarded RPCs; do not revoke them wholesale. Two private RLS-enabled idempotency tables have no policies, intentionally denying direct client access.
- Leaked-password protection remains a plan-limited Supabase Auth warning on the current Free tier; no plan upgrade or account-wide auth setting change was made.
- Current catalog reference prices: 820/820 have observation timestamps within the last 30 days (latest observed 2026-12-06 UTC). They remain reference prices unless merchant-confirmed. The customer catalog view currently returns 823 image URLs; their commercial reuse rights and actual rendering are not independently verified. Do not present the image count as rights clearance.
- This CI run is a web/unit/smoke verification only; it does not replace physical-device GPS testing, live COD order testing, or a 10,000-concurrent-user load test.


### 9.7 Preview deployment refresh — 2026-12-07

- The Vercel project `jib-platform-web` has a newer READY deployment: `dpl_EQiyznszJoF86gp4Xdis2gymhTWu`, commit `18a16b6f46010b926b9fcbfea1aaa8a17376cf1d`.
- URL: `https://jib-platform-dmcvx2fjd-hatilswad-7642.vercel.app`.
- External fetch still returns `login_required`; deployment protection remains on. No protection bypass was created and no security setting was changed.
- A READY deployment does not mean customers can access it publicly. Preview access and authenticated user-flow testing remain open release gates.


### 9.8 Latest Android build and image-rights review UI — 2026-12-07

- The JIB Manager catalog now explicitly distinguishes image-rights status labels from proof of permission; the UI asks for documented license evidence or merchant usage-right confirmation.
- Source commit: `0e1604283eda99cb7562a72cd7c4371f608e54b4`.
- Android run `47817931906` (#95) succeeded for Customer, Merchant, Courier and Manager. All four package IDs were verified and each workspace's 66 unit tests passed. Artifacts expire 2026-12-21:
  - Customer artifact `16059840471`
  - Merchant artifact `16057339256`
  - Courier artifact `16058923874`
  - Manager artifact `16058162939`
- These are Debug APKs. The APKs do not prove background GPS works on a physical handset or that a real COD order completes.
- Latest app preview at commit `0e1604283eda99cb7562a72cd7c4371f608e54b4` is READY at `https://jib-platform-dpcx2ku1a-hatilswad-7642.vercel.app`, but Vercel protection returns `login_required` to external visitors. No protection bypass was created.


### 9.8 Commercial image-rights gate — 2026-12-07

- Found unsupported `licensed` labels on all 823 imported catalog image URLs; 451 were hosted on Glovo/Yassir domains. No evidence column existed to substantiate the labels.
- Corrected all 823 records to `original_required`; kept URLs in the internal import table for review. Customer-facing catalog view now exposes zero of these images.
- Do not re-enable an imported image based only on a public URL or a database label. Require a merchant-provided original or documentary license first.


### 9.9 Product image rights workflow — 2026-12-07

- All 113 live operational product images were competitor-hosted. Their original URLs are archived in a private RLS-enabled table and removed from customer-visible product records.
- Added an explicit manager review flow for both live and imported products: replacement HTTPS image URL + HTTPS rights evidence + right type + manager identity and verification timestamp. Images remain hidden until all checks are recorded.
- Customer UI now reads from `customer_store_products`, a filtered security-barrier view; anonymous users do not receive SELECT on the raw `products` table.
- Catalog imports now require evidence fields in addition to a `licensed` or `merchant_supplied` label. All 823 previously unsupported labels were reset to `original_required`; source URLs retained for internal review.
- Rollback-only security regression suite passed. Physical merchant verification and replacement image supply remain commercial tasks; no rights were asserted by automation.


### 9.10 Image rights privilege boundary — 2026-12-07

- Database trigger now blocks merchants from self-verifying image rights during insert/update; verification is reserved for a JIB manager. The function is private, SECURITY DEFINER with fixed empty search_path, and has no client EXECUTE grants.
- Check constraints on live and imported product tables require HTTPS image + HTTPS evidence + verifier ID + timestamp for `merchant_supplied` or `licensed` states.
- SQL security suite passes after the trigger/constraint migration.
- Vercel Hobby daily deployment API quota returned HTTP 402 with retry-after 24h (>100 free API deployments/day). No upgrade, billing change, or protection bypass was made; latest web preview cannot be refreshed until quota resets or the user authorizes a plan change.


### 9.11 Realtime alerts and private helper grants — 2026-12-07

- Customer, merchant, courier and manager workspaces now surface deduplicated foreground order alerts from the Supabase Realtime stream. The app still polls every 15 seconds as a fallback.
- No background push notifications are claimed: Firebase/APNs push credentials and delivery service are not configured. This remains a separate launch item if alerts must arrive with the app closed.
- Restricted anon access to private RLS helper functions after granting the schema usage required by safe customer views. Authenticated RLS helper execution remains available; timestamp trigger function is not client-callable.
- Security advisor: no SECURITY DEFINER view findings remain. It still reports 20 SECURITY DEFINER RPCs callable by authenticated users; manual review confirmed admin functions call `private.is_admin()` and user-facing functions bind to `auth.uid()`. Auth leaked-password protection remains a plan-limited warning.


### 9.12 Commercial operations snapshot — 2026-12-07

- Live operational data: 1 approved store (McDonald's), 1 approved Rabat branch, 113 approved/available products, 1 store-owner membership, 1 JIB admin, 0 courier profiles, 0 approved couriers, 0 orders.
- Delivery pricing is disabled and set to 0 MAD. The database order RPC independently rejects checkout with `DELIVERY_PRICING_NOT_CONFIGURED` unless the manager enables pricing; a direct RPC call cannot bypass the disabled fee. No customer fee was invented or enabled.
- Imported directory: 340 stores (290 classified authorized by stored partnership metadata; 50 unverified), 823 imported products. 820 prices are public-listing references and 0 are merchant-confirmed. 3 products have no public price. Imported directory entries remain non-orderable until an operational branch and merchant confirmation exist.
- Customer views return 113 live operational products and 823 imported catalog products; zero image URLs are currently exposed because no new merchant images or documentary rights evidence have been verified.
- The only branch has a recorded address/coordinates and an 08:00–01:00 daily schedule, but its phone is blank and the schedule/branch presence still require confirmation with the merchant. Do not treat database `approved` status as a substitute for signed commercial authorization.
- Realtime foreground alerts are implemented. Background push delivery when the app is closed is not configured. A 10,000-concurrent-user load test has not been run; do not advertise that capacity without a controlled load test and infrastructure review.
- Security advisor now has no SECURITY DEFINER view findings. The remaining 20 authenticated SECURITY DEFINER RPC warnings are identity-guarded; no public SECURITY DEFINER function is executable by anon. The remaining password-leak warning is still open.
