import React, { useEffect, useMemo, useState } from "react";
import { createRoot } from "react-dom/client";
import { supabase, supabaseConfigured } from "./lib/supabase.js";
import "./styles.css";

function App() {
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [stores, setStores] = useState([]);
  const [notice, setNotice] = useState("");
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [busy, setBusy] = useState(false);
  const [loading, setLoading] = useState(true);
  const [role, setRole] = useState("customer");

  const toast = (message) => setNotice(message);
  const allowedRoles = useMemo(() => {
    const list = [{id:"customer",label:"الزبون",icon:"⌂"}];
    if (profile?.role === "merchant") list.push({id:"merchant",label:"التاجر",icon:"▣"});
    if (profile?.role === "courier") list.push({id:"courier",label:"المندوب",icon:"➤"});
    if (profile?.role === "admin") list.push({id:"manager",label:"JIB Manager",icon:"⚙"});
    return list;
  }, [profile]);

  async function loadData(user) {
    if (!user) { setProfile(null); setStores([]); return; }
    const [{data: p, error: pe}, {data: s, error: se}] = await Promise.all([
      supabase.from("profiles").select("id,full_name,phone,role,is_active").eq("id", user.id).maybeSingle(),
      supabase.from("stores").select("id,name,description,category,logo_url,status,is_open").eq("status","approved").order("name")
    ]);
    if (pe) toast("تعذر تحميل الملف الشخصي: " + pe.message);
    if (se) toast("تعذر تحميل المتاجر: " + se.message);
    setProfile(p || null);
    setStores(s || []);
    if (p?.role && p.role !== "customer") setRole(p.role === "admin" ? "manager" : p.role);
    else setRole("customer");
  }

  useEffect(() => {
    if (!supabaseConfigured) { setLoading(false); return; }
    let alive = true;
    supabase.auth.getSession().then(async ({data}) => {
      if (!alive) return;
      setSession(data.session);
      await loadData(data.session?.user);
      if (alive) setLoading(false);
    });
    const {data:{subscription}} = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      queueMicrotask(() => loadData(next?.user));
    });
    return () => { alive = false; subscription.unsubscribe(); };
  }, []);

  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(() => {});
  }, []);

  async function submitAuth(e) {
    e.preventDefault(); setBusy(true);
    try {
      if (authMode === "signup") {
        const {error} = await supabase.auth.signUp({
          email: email.trim(),
          password,
          options: {data: {full_name: fullName.trim()}}
        });
        if (error) throw error;
        toast("تم إنشاء طلب التسجيل. تحقق من بريدك الإلكتروني إذا طُلب منك ذلك.");
        setAuthOpen(false);
      } else {
        const {error} = await supabase.auth.signInWithPassword({email:email.trim(),password});
        if (error) throw error;
        toast("تم تسجيل الدخول.");
        setAuthOpen(false);
      }
    } catch (error) { toast(error.message || "حدث خطأ أثناء المصادقة."); }
    finally { setBusy(false); }
  }

  async function signOut() {
    const {error} = await supabase.auth.signOut();
    toast(error ? error.message : "تم تسجيل الخروج.");
    setRole("customer");
  }

  const roleInfo = allowedRoles.find(x => x.id === role) || allowedRoles[0];

  return <div className="app-shell">
    <header className="topbar">
      <a className="brand" href="#" onClick={e => {e.preventDefault();setRole("customer");}}>
        <span className="brand-mark">J</span><span><b>JIB</b><small>جيب</small></span>
      </a>
      <div className="top-slogan"><strong>Jib وتكايس على jib</strong><span>كل شيأ تحبه في مكان واحد</span></div>
      {session
        ? <button className="avatar" title="تسجيل الخروج" onClick={signOut}>خروج</button>
        : <button className="avatar" onClick={() => setAuthOpen(true)}>دخول</button>}
    </header>
    <main>
      <section className="welcome">
        <div><span className="eyebrow">منصة التوصيل المغربية</span>
          <h1>{role === "customer" ? "مرحبا بك في JIB" : roleInfo.label}</h1>
          <p>{session ? "حسابك متصل بقاعدة بيانات JIB." : "اكتشف المتاجر المعتمدة واطلب ما تحتاجه بسهولة."}</p>
        </div>
        <div className="hero-art" aria-hidden="true"><span className="hero-ring"></span><span className="hero-bag">J</span><span className="hero-star">✦</span></div>
      </section>

      {allowedRoles.length > 1 && <nav className="role-switch" aria-label="مساحات الحساب">
        {allowedRoles.map(item => <button key={item.id} className={role===item.id?"role active":"role"} onClick={()=>setRole(item.id)}><span>{item.icon}</span>{item.label}</button>)}
      </nav>}

      <section className="content">
        {!supabaseConfigured ? <EmptyState title="إعداد الاتصال مطلوب" body="لم يتم ضبط متغيرات الاتصال في Vercel بعد."/> :
        loading ? <EmptyState title="جارٍ الاتصال" body="نحمّل حسابك والمتاجر المعتمدة من قاعدة بيانات JIB."/> :
        role === "customer" ? <>
          <div className="searchbar"><span>⌕</span><input placeholder="شنو باغي توصّل ليك اليوم؟" disabled/><button onClick={()=>toast("سيتم تفعيل البحث بعد إضافة الكتالوج.")}>بحث</button></div>
          <div className="promo-strip"><div><b>عروض JIB</b><span>المتاجر المعتمدة فقط تظهر هنا</span></div><span className="promo-symbol">✦</span></div>
          <SectionTitle title="المتاجر القريبة" description="هذه البيانات تُقرأ مباشرة من قاعدة بيانات JIB."/>
          {stores.length===0 ? <EmptyState title="لا توجد متاجر معتمدة حالياً" body="لن نعرض متاجر أو منتجات وهمية. أضف المتاجر الحقيقية واعتمدها قبل إظهارها للزبائن."/> :
            <div className="store-list">{stores.map(store=><div className="store-row" key={store.id}><div><b>{store.name}</b><small>{store.category}</small></div><span className="status-dot on"/></div>)}</div>}
          {!session && <button className="primary centered" onClick={()=>setAuthOpen(true)}>إنشاء حساب / تسجيل الدخول</button>}
        </> : role === "manager" ? <><SectionTitle title="JIB Manager" description="حساب مدير معتمد."/><EmptyState title="إدارة المتاجر قيد الربط" body="ستظهر أدوات الإدارة بعد استكمال صلاحيات المدير الآمنة."/></> :
        <EmptyState title="مساحة الحساب" body="لم يتم تفعيل وظائف هذه المساحة بعد."/>}
      </section>

      {authOpen && <div className="modal-backdrop" onClick={()=>setAuthOpen(false)}>
        <form className="modal" onSubmit={submitAuth} onClick={e=>e.stopPropagation()}>
          <button type="button" className="modal-close" onClick={()=>setAuthOpen(false)}>×</button>
          <span className="eyebrow">حساب JIB</span><h2>{authMode==="signup"?"إنشاء حساب جديد":"تسجيل الدخول"}</h2>
          {authMode==="signup" && <><label>الاسم الكامل</label><input value={fullName} onChange={e=>setFullName(e.target.value)} required placeholder="اسمك الكامل"/></>}
          <label>البريد الإلكتروني</label><input type="email" value={email} onChange={e=>setEmail(e.target.value)} required placeholder="name@example.com"/>
          <label>كلمة المرور</label><input type="password" minLength="8" value={password} onChange={e=>setPassword(e.target.value)} required placeholder="8 أحرف على الأقل"/>
          <button className="primary full" type="submit" disabled={busy}>{busy?"جارٍ التنفيذ…":authMode==="signup"?"إنشاء الحساب":"دخول"}</button>
          <button type="button" className="secondary centered" onClick={()=>setAuthMode(authMode==="signup"?"signin":"signup")}>{authMode==="signup"?"لديك حساب؟ سجل الدخول":"ليس لديك حساب؟ أنشئ حساباً"}</button>
        </form>
      </div>}
      {notice && <div className="toast" role="status">{notice}</div>}
    </main>
    <footer><span>JIB © {new Date().getFullYear()}</span><span>نسخة تطوير مرتبطة بقاعدة البيانات — ليست بعد نسخة تشغيل تجاري</span></footer>
  </div>;
}
function SectionTitle({title,description}) { return <div className="section-title"><div><h2>{title}</h2><p>{description}</p></div></div>; }
function EmptyState({title,body}) { return <div className="empty-state"><span className="empty-icon">⌖</span><h3>{title}</h3><p>{body}</p></div>; }
createRoot(document.getElementById("root")).render(<App />);
