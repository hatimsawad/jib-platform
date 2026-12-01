import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import "./styles.css";

const roles = [
  { id: "customer", label: "الزبون", icon: "⌂" },
  { id: "merchant", label: "التاجر", icon: "▣" },
  { id: "courier", label: "المندوب", icon: "➤" },
  { id: "manager", label: "JIB Manager", icon: "⚙" }
];

function App() {
  const [role, setRole] = useState("customer");
  const [notice, setNotice] = useState("");
  const [storeName, setStoreName] = useState("");
  const [stores, setStores] = useState([]);
  const [online, setOnline] = useState(false);
  const [activeTab, setActiveTab] = useState("home");
  const [showAddStore, setShowAddStore] = useState(false);

  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);

  const currentRole = useMemo(() => roles.find(item => item.id === role), [role]);
  const toast = (message) => {
    setNotice(message);
    window.setTimeout(() => setNotice(""), 2800);
  };

  function addStore(event) {
    event.preventDefault();
    const name = storeName.trim();
    if (!name) return;
    setStores(items => [...items, { id: Date.now(), name, approved: false }]);
    setStoreName("");
    setShowAddStore(false);
    toast("تمت إضافة المتجر إلى قائمة المراجعة المحلية.");
  }

  function toggleApproval(id) {
    setStores(items => items.map(item => item.id === id ? { ...item, approved: !item.approved } : item));
  }

  return <div className="app-shell">
    <header className="topbar">
      <a className="brand" href="#" onClick={e => { e.preventDefault(); setRole("customer"); setActiveTab("home"); }}>
        <span className="brand-mark">J</span>
        <span><b>JIB</b><small>جيب</small></span>
      </a>
      <div className="top-slogan"><strong>Jib وتكايس على jib</strong><span>كل شيأ تحبه في مكان واحد</span></div>
      <button className="avatar" aria-label="الحساب" onClick={() => toast("تسجيل الدخول سيُفعّل بعد ربط نظام الحسابات.")}>ح</button>
    </header>

    <main>
      <section className="welcome">
        <div>
          <span className="eyebrow">منصة التوصيل المغربية</span>
          <h1>{role === "customer" ? "مرحبا بك في JIB" : currentRole.label}</h1>
          <p>{role === "customer" ? "اكتشف المتاجر واطلب ما تحتاجه بسهولة." : role === "merchant" ? "تابع متجرك وطلباتك من مساحة واحدة." : role === "courier" ? "إدارة العمل والتوصيلات في مكان واحد." : "تحكم في المتاجر والمستخدمين والطلبات."}</p>
        </div>
        <div className="hero-art" aria-hidden="true"><span className="hero-ring"></span><span className="hero-bag">J</span><span className="hero-star">✦</span></div>
      </section>

      <nav className="role-switch" aria-label="اختيار مساحة العمل">
        {roles.map(item => <button key={item.id} className={role === item.id ? "role active" : "role"} onClick={() => { setRole(item.id); setActiveTab("home"); }}>
          <span>{item.icon}</span>{item.label}
        </button>)}
      </nav>

      {role === "customer" && <Customer toast={toast} />}
      {role === "merchant" && <Merchant toast={toast} />}
      {role === "courier" && <Courier online={online} setOnline={setOnline} toast={toast} />}
      {role === "manager" && <Manager stores={stores} onAdd={() => setShowAddStore(true)} onApprove={toggleApproval} />}

      {showAddStore && <div className="modal-backdrop" role="presentation" onClick={() => setShowAddStore(false)}>
        <form className="modal" onSubmit={addStore} onClick={e => e.stopPropagation()}>
          <button type="button" className="modal-close" onClick={() => setShowAddStore(false)}>×</button>
          <span className="eyebrow">إدارة المتاجر</span>
          <h2>إضافة متجر للمراجعة</h2>
          <p>لن يظهر للزبائن حتى تتم الموافقة عليه. هذه الإضافة تجريبية محلية إلى حين ربط قاعدة البيانات.</p>
          <label htmlFor="store-name">اسم المتجر</label>
          <input id="store-name" value={storeName} onChange={e => setStoreName(e.target.value)} placeholder="اكتب اسم المتجر" required />
          <button className="primary full" type="submit">إضافة للمراجعة</button>
        </form>
      </div>}

      {notice && <div className="toast" role="status">{notice}</div>}
    </main>

    <footer><span>JIB © {new Date().getFullYear()}</span><span>نسخة تأسيسية — ليست بعد نسخة تشغيل تجاري</span></footer>
  </div>;
}

function SectionTitle({ title, description }) {
  return <div className="section-title"><div><h2>{title}</h2><p>{description}</p></div></div>;
}
function EmptyState({ icon = "⌕", title, body }) {
  return <div className="empty-state"><span className="empty-icon">{icon}</span><h3>{title}</h3><p>{body}</p></div>;
}
function Customer({ toast }) {
  const [category, setCategory] = useState("الكل");
  const categories = ["الكل", "مطاعم", "قهوة وفطور", "بقالة", "حلويات", "متاجر"];
  return <section className="content">
    <div className="searchbar"><span>⌕</span><input placeholder="شنو باغي توصّل ليك اليوم؟" onFocus={() => toast("سيتم تفعيل البحث بعد ربط الكتالوج الحقيقي.")} /><button onClick={() => toast("البحث غير متصل حالياً.")}>بحث</button></div>
    <div className="category-row">{categories.map(item => <button key={item} className={category === item ? "chip selected" : "chip"} onClick={() => setCategory(item)}>{item}</button>)}</div>
    <div className="promo-strip"><div><b>عروض JIB</b><span>المتاجر والعروض المعتمدة ستظهر هنا</span></div><span className="promo-symbol">✦</span></div>
    <SectionTitle title="المتاجر القريبة" description="نعرض فقط المتاجر التي تم التحقق منها واعتمادها." />
    <EmptyState icon="⌖" title="لا توجد متاجر معتمدة حالياً" body="عندما يضيف المدير المتاجر الحقيقية ويعتمدها، ستظهر هنا مع الفروع والمنتجات والأسعار الصحيحة." />
  </section>;
}
function Merchant({ toast }) {
  return <section className="content">
    <SectionTitle title="مساحة التاجر" description="إدارة المتجر والطلبات والمخزون." />
    <div className="stats-grid"><Stat label="طلبات اليوم" value="—" /><Stat label="قيد التحضير" value="—" /><Stat label="مبيعات اليوم" value="—" /></div>
    <EmptyState icon="▣" title="لم يتم ربط حساب متجر" body="بعد إنشاء الحساب ومراجعته من JIB Manager ستتمكن من استقبال الطلبات الحقيقية." />
    <button className="secondary centered" onClick={() => toast("سيتم تفعيل تسجيل التاجر بعد إعداد المصادقة.")}>طلب الانضمام كتاجر</button>
  </section>;
}
function Courier({ online, setOnline, toast }) {
  return <section className="content">
    <SectionTitle title="مساحة المندوب" description="حالة العمل والتوصيلات والرصيد." />
    <div className="courier-status"><div><span className={online ? "status-dot on" : "status-dot"}></span><b>{online ? "متصل — وضع تجريبي" : "غير متصل"}</b><p>لن يتم تتبع موقعك في هذه النسخة.</p></div><button className={online ? "danger" : "primary"} onClick={() => { setOnline(!online); toast(!online ? "تم تفعيل الحالة محلياً فقط." : "تم إيقاف الحالة محلياً فقط."); }}>{online ? "إنهاء العمل" : "بدء العمل"}</button></div>
    <div className="stats-grid"><Stat label="توصيلات اليوم" value="—" /><Stat label="مستحقاتك" value="—" /><Stat label="التقييم" value="—" /></div>
    <EmptyState icon="➤" title="لا توجد توصيلات مسندة" body="سيتم إسناد الطلبات تلقائياً بعد إعداد النظام وربط حسابات المندوبين." />
  </section>;
}
function Manager({ stores, onAdd, onApprove }) {
  return <section className="content">
    <SectionTitle title="لوحة JIB Manager" description="إدارة المنصة ومراجعة المتاجر — بيانات تجريبية محلية فقط." />
    <div className="stats-grid"><Stat label="المتاجر المضافة" value={String(stores.length)} /><Stat label="بانتظار المراجعة" value={String(stores.filter(s => !s.approved).length)} /><Stat label="المعتمدة" value={String(stores.filter(s => s.approved).length)} /></div>
    <div className="manager-toolbar"><div><h3>دليل المتاجر</h3><p>لا تُعرض أي جهة للزبائن قبل اعتمادها.</p></div><button className="primary" onClick={onAdd}>＋ إضافة متجر</button></div>
    {stores.length === 0 ? <EmptyState icon="▤" title="لا توجد متاجر في الدليل" body="أضف متجراً حقيقياً للمراجعة. لن تتم إضافة علامات أو أسعار وهمية تلقائياً." /> :
      <div className="store-list">{stores.map(store => <div className="store-row" key={store.id}><div><b>{store.name}</b><small>{store.approved ? "معتمد محلياً" : "بانتظار المراجعة"}</small></div><button className={store.approved ? "secondary" : "primary"} onClick={() => onApprove(store.id)}>{store.approved ? "إلغاء الاعتماد" : "اعتماد"}</button></div>)}</div>}
    <div className="notice-box"><b>تنبيه تقني</b><p>عمليات الإضافة والاعتماد هنا مؤقتة داخل المتصفح فقط، ولا تُحفظ في قاعدة بيانات حتى إنشاء مشروع JIB مستقل على Supabase.</p></div>
  </section>;
}
function Stat({ label, value }) {
  return <div className="stat-card"><span>{label}</span><strong>{value}</strong></div>;
}

createRoot(document.getElementById("root")).render(<App />);
