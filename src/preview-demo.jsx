import React from "react";

const roles = [
  { id: "customer", label: "الزبون", path: "/" , icon: "🛍️"},
  { id: "merchant", label: "التاجر", path: "/merchant", icon: "🏪"},
  { id: "courier", label: "المندوب", path: "/courier", icon: "🛵"},
  { id: "manager", label: "الإدارة", path: "/manager", icon: "🧭"}
];

const styles = `
@import url('https://fonts.googleapis.com/css2?family=Tajawal:wght@400;500;600;700;800;900&display=swap');
*{box-sizing:border-box}body{margin:0;background:#f3f7f4;color:#17231f;font-family:Tajawal,Tahoma,Arial,sans-serif}
.jpv{min-height:100vh;direction:rtl}.jpv-head{background:#fff;border-bottom:1px solid #e3ebe5;position:sticky;top:0;z-index:5}
.jpv-headin{max-width:1120px;margin:auto;padding:14px 20px;display:flex;align-items:center;justify-content:space-between;gap:14px}
.jpv-logo{display:flex;align-items:center;gap:10px}.jpv-mark{height:44px;width:44px;border-radius:14px;background:#df2535;color:white;display:grid;place-items:center;font-size:27px;font-weight:900;box-shadow:inset -5px -5px 0 #b51b2a}.jpv-logo b{display:block;font-size:21px;letter-spacing:1px}.jpv-logo small{display:block;color:#13834d;font-size:11px;font-weight:900}
.jpv-slogan{text-align:center;font-size:12px;font-weight:800}.jpv-slogan small{display:block;color:#7c8a82;font-weight:500}
.jpv-pill{background:#fff7e8;color:#8a641f;border:1px solid #efdfbd;border-radius:99px;padding:7px 12px;font-size:11px;font-weight:800}
.jpv-nav{max-width:1120px;margin:auto;padding:0 20px 13px;display:flex;gap:8px;overflow:auto}
.jpv-nav a{white-space:nowrap;text-decoration:none;color:#526158;background:#f4f7f5;border:1px solid #e4ebe6;padding:9px 15px;border-radius:12px;font-size:12px;font-weight:800}
.jpv-nav a.active{background:#e8f5ec;border-color:#b9dec5;color:#0e6239}
.jpv-main{max-width:1120px;margin:25px auto;padding:0 20px 50px}
.jpv-banner{border-radius:23px;padding:28px 30px;background:linear-gradient(115deg,#df2535,#b51e31);color:white;display:flex;align-items:center;justify-content:space-between;gap:20px;box-shadow:0 12px 30px #a51e2b20}
.jpv-banner small{font-weight:800;color:#ffe0e3}.jpv-banner h1{font-size:29px;margin:5px 0}.jpv-banner p{margin:0;color:#ffeaec;font-size:13px;line-height:1.8}.jpv-symbol{font-size:60px;opacity:.95}
.jpv-alert{margin:17px 0;background:#fff8e9;border:1px solid #efdfbd;color:#775820;padding:13px 16px;border-radius:13px;font-size:12px;line-height:1.8}
.jpv-layout{display:grid;grid-template-columns:220px 1fr;gap:16px;margin-top:17px}
.jpv-side,.jpv-panel{background:white;border:1px solid #e3ebe5;border-radius:18px;padding:18px}
.jpv-side h3{margin:0 0 12px;font-size:14px}.jpv-side div{padding:10px 11px;border-radius:10px;color:#59675e;font-size:12px;font-weight:700}.jpv-side div.sel{background:#edf6ef;color:#0e6239}
.jpv-panel h2{font-size:18px;margin:0 0 4px}.jpv-muted{color:#7c8a82;font-size:12px;margin:0 0 17px}
.jpv-cards{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:11px;margin-bottom:17px}
.jpv-stat{border:1px solid #e5ece7;border-radius:13px;padding:14px;background:#fcfdfc}.jpv-stat small{display:block;color:#7c8a82;font-size:11px}.jpv-stat b{display:block;font-size:20px;margin-top:5px;color:#1b3929}
.jpv-empty{border:1px dashed #d6e2d9;background:#fbfdfb;border-radius:14px;padding:28px 18px;text-align:center}.jpv-empty strong{display:block;font-size:14px;margin:8px 0 4px}.jpv-empty p{font-size:12px;color:#7c8a82;margin:0;line-height:1.8}
.jpv-actions{display:flex;flex-wrap:wrap;gap:8px;margin-top:14px}.jpv-actions button{border:0;border-radius:10px;background:#edf5ef;color:#0e6239;padding:10px 14px;font-family:inherit;font-weight:800;font-size:11px}.jpv-actions button:disabled{opacity:.45}
.jpv-foot{text-align:center;color:#829087;font-size:11px;padding:22px}
@media(max-width:700px){.jpv-headin{padding:12px 14px}.jpv-slogan{display:none}.jpv-pill{font-size:10px;padding:6px 9px}.jpv-nav{padding:0 14px 12px}.jpv-main{padding:0 14px 35px;margin:17px auto}.jpv-banner{padding:21px 18px}.jpv-banner h1{font-size:23px}.jpv-symbol{font-size:43px}.jpv-layout{grid-template-columns:1fr}.jpv-side{display:none}.jpv-cards{grid-template-columns:1fr 1fr}.jpv-panel{padding:15px}}
`;

const pageData = {
 customer: {title:"كل ما تحبه في مكان واحد",subtitle:"اكتشف دليل العلامات والمتاجر المعتمدة في JIB.",symbol:"🛍️",section:"دليل العلامات",desc:"سيظهر هنا دليل العلامات التي اعتمدتها إدارة JIB. لا نعرض متاجر أو منتجات تجريبية غير موثقة.",side:["الرئيسية","دليل العلامات","البحث والتصنيفات","سلة المشتريات","طلباتي","حسابي"],stats:[["دليل العلامات","—"],["المتاجر القريبة","—"],["الطلبات النشطة","—"]]},
 merchant: {title:"مساحة التاجر",subtitle:"إدارة المتجر والفروع والمنتجات والطلبات.",symbol:"🏪",section:"طلبات المتجر",desc:"عند ربط قاعدة البيانات وتسجيل الدخول بحساب تاجر معتمد ستظهر الطلبات الحقيقية هنا.",side:["نظرة عامة","الطلبات الواردة","الفروع وساعات العمل","المنتجات","إعدادات المتجر"],stats:[["الطلبات الجديدة","—"],["قيد التحضير","—"],["الفروع","—"]]},
 courier: {title:"مساحة المندوب",subtitle:"متابعة الوردية والطلبات والتوصيل والمحفظة.",symbol:"🛵",section:"حالة الوردية والمهام",desc:"لا يتم تشغيل GPS أو إسناد طلبات في وضع المعاينة. ستظهر المهام الفعلية بعد ربط الخدمة وتسجيل الدخول.",side:["لوحة المندوب","الوردية والموقع","الطلبات المسندة","سجل التوصيل","المحفظة"],stats:[["حالة الاتصال","غير مفعّل"],["طلبات مسندة","—"],["رصيد التوصيل","—"]]},
 manager: {title:"JIB Manager",subtitle:"مركز إدارة المنصة ومراقبة المتاجر والطلبات والحسابات.",symbol:"🧭",section:"نظرة عامة على الإدارة",desc:"هذه معاينة لشكل لوحة التحكم. لن يتم عرض سجلات أو أرقام افتراضية، ولن تكون إجراءات الإدارة مفعّلة.",side:["لوحة المؤشرات","اعتماد المتاجر","إدارة الفروع","المنتجات والكتالوج","الطلبات","المندوبون والتحقق","التسويات والتدقيق","الإعدادات"],stats:[["المتاجر المعتمدة","—"],["الطلبات اليوم","—"],["المندوبون النشطون","—"]]}
};

export default function PreviewDemo(){
 const path=window.location.pathname;
 const role=path.startsWith("/manager")?"manager":path.startsWith("/courier")?"courier":path.startsWith("/merchant")?"merchant":"customer";
 const data=pageData[role];
 return <div className="jpv"><style>{styles}</style>
  <header className="jpv-head"><div className="jpv-headin">
   <div className="jpv-logo"><span className="jpv-mark">ج</span><span><b>JIB</b><small>جيب وتكايس على jib</small></span></div>
   <div className="jpv-slogan">كل شيأ تحبه في مكان واحد<small>منصة التوصيل المغربية</small></div>
   <span className="jpv-pill">معاينة مجانية · للعرض فقط</span>
  </div><nav className="jpv-nav">{roles.map(item=><a key={item.id} className={role===item.id?"active":""} href={item.path+"?demo=1"}>{item.icon} {item.label}</a>)}</nav></header>
  <main className="jpv-main">
   <section className="jpv-banner"><div><small>JIB · {roles.find(x=>x.id===role).label}</small><h1>{data.title}</h1><p>{data.subtitle}</p></div><div className="jpv-symbol">{data.symbol}</div></section>
   <div className="jpv-alert"><b>وضع المعاينة فقط:</b> هذه نسخة عرض مستقلة عن قاعدة البيانات الحقيقية. تسجيل الدخول والطلبات والدفع وGPS وتعديلات الإدارة معطّلة. لا توجد بيانات تجريبية أو متاجر وهمية.</div>
   <div className="jpv-layout"><aside className="jpv-side"><h3>القائمة الرئيسية</h3>{data.side.map((item,i)=><div className={i===0?"sel":""} key={item}>{item}</div>)}</aside>
    <section className="jpv-panel"><h2>{data.section}</h2><p className="jpv-muted">واجهة {roles.find(x=>x.id===role).label} · تصميم المعاينة</p>
     <div className="jpv-cards">{data.stats.map(([label,value])=><div className="jpv-stat" key={label}><small>{label}</small><b>{value}</b></div>)}</div>
     <div className="jpv-empty"><div style={{fontSize:30}}>{data.symbol}</div><strong>المساحة جاهزة للربط بالبيانات</strong><p>{data.desc}</p></div>
     <div className="jpv-actions"><button disabled>تسجيل الدخول غير متاح</button><button disabled>الإجراءات متوقفة في المعاينة</button></div>
    </section>
   </div>
  </main><footer className="jpv-foot">JIB · معاينة واجهات فقط · لا يتم حفظ أو إرسال أي بيانات</footer>
 </div>;
}
