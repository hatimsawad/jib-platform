import React, { useCallback, useEffect, useMemo, useState } from "react";
import "@fontsource/tajawal/arabic-400.css";
import "@fontsource/tajawal/arabic-700.css";
import { createRoot } from "react-dom/client";
import { supabase, supabaseConfigured } from "./lib/supabase.js";
import "./v2.css";

const VERSION = "2.0.0-pilot";
const COMMIT = typeof __JIB_COMMIT__ !== "undefined" ? __JIB_COMMIT__ : "local";
const ENV = typeof __JIB_ENV__ !== "undefined" ? __JIB_ENV__ : "local";
const ROLE_PATH = { customer: "/", merchant: "/merchant", courier: "/courier", manager: "/manager" };
const ROLE_NAMES = { customer: "JIB", merchant: "JIB Merchant", courier: "JIB Livreur", manager: "JIB Manager" };
const slides = [
  ["Jib وتكايس على Jib", "كل شيأ تحبه في مكان واحد", "اكتشف العروض"],
  ["طلباتك أقرب مما تتصور", "متاجر الرباط في مكان واحد", "اكتشف المتاجر"],
  ["اختياراتك اليومية", "نبدأ بالأماكن والمنتجات المعتمدة", "تصفح الآن"],
  ["JIB معك خطوة بخطوة", "الدفع عند الاستلام متاح", "ابدأ الطلب"],
  ["قريباً في أحيائك", "نضيف المتاجر تدريجياً بعد التحقق", "اعرف المزيد"]
];
const categories = [
  ["restaurant", "مطاعم", "🍽️"], ["drinks", "مشروبات", "🥤"],
  ["dessert", "حلويات", "🍰"], ["grocery", "بقالة", "🛒"]
];
const managerModules = [
  ["orders", "الطلبات", "متابعة الحالات والفواتير والموافقات", "🧾"],
  ["map", "الخريطة الحية", "الفروع والمندوبون والطلبات مع عمر آخر GPS", "🗺️"],
  ["couriers", "المندوبون و KYC", "اعتماد الحسابات ودفاتر الأجرة والسلف وCOD", "🛵"],
  ["brands", "العلامات والفروع", "الاعتماد الجماعي وطابور الجاهزية وملف الاتفاق", "🏬"],
  ["products", "المنتجات والأسعار", "الكتالوج والأسعار وملفات CSV", "📦"],
  ["rights", "الصور والحقوق", "مصدر كل صورة وإثبات الترخيص", "🖼️"],
  ["offers", "أفضل العروض", "العروض الفعلية المعتمدة فقط", "🔥"],
  ["settings", "الرسوم والإعدادات", "نسخ مؤرخة وحدود التشغيل والإيقاف الطارئ", "⚙️"],
  ["cod", "COD والمالية", "مطابقة النقد ودفاتر المندوبين بلا عمولات تجار", "💵"],
  ["users", "الزبائن والأدوار", "الأدوار وحالة الحسابات", "👥"],
  ["audit", "التدقيق", "سجل التغييرات وصحة النظام", "🛡️"],
  ["health", "صحة النظام", "الأخطاء والحصة والنسخ الاحتياطي", "💚"]
];
const envName = ENV === "production" ? "إنتاج" : ENV === "preview" ? "معاينة" : "محلي";

function Icon({ children }) { return <span className="v2-icon" aria-hidden="true">{children}</span>; }
function Brand({ compact = false }) {
  return <div className="v2-brand"><img src="/jib-v2-mark.svg" alt="JIB" /><span><b>JIB</b>{!compact && <small>كل شيأ تحبه في مكان واحد</small>}</span></div>;
}
function App() {
  const [role, setRole] = useState(() => {
    const p = window.location.pathname;
    return p === "/manager" ? "manager" : p === "/merchant" ? "merchant" : p === "/courier" ? "courier" : "customer";
  });
  const [session, setSession] = useState(null);
  const [profile, setProfile] = useState(null);
  const [isAdmin, setIsAdmin] = useState(false);
  const [merchantStores, setMerchantStores] = useState([]);
  const [courierProfile, setCourierProfile] = useState(null);
  const [loading, setLoading] = useState(true);
  const [authOpen, setAuthOpen] = useState(false);
  const [authMode, setAuthMode] = useState("signin");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [authError, setAuthError] = useState("");
  const [screen, setScreen] = useState("home");
  const [slide, setSlide] = useState(0);
  const [query, setQuery] = useState("");
  const [city, setCity] = useState("الرباط");
  const [imports, setImports] = useState([]);
  const [audit, setAudit] = useState([]);
  const [importsError, setImportsError] = useState("");
  const [managerDataLoaded, setManagerDataLoaded] = useState(false);
  const [busy, setBusy] = useState(false);
  const [undoRows, setUndoRows] = useState([]);
  const [showApproveConfirm, setShowApproveConfirm] = useState(false);
  const [module, setModule] = useState("home");
  const [locale, setLocale] = useState("ar");
  const [cartCount, setCartCount] = useState(0);
  const [offerRows, setOfferRows] = useState([]);
  const [directoryRows, setDirectoryRows] = useState([]);
  const [directoryError, setDirectoryError] = useState("");
  const [directoryLoaded, setDirectoryLoaded] = useState(false);
  const [merchantOrderCount, setMerchantOrderCount] = useState(0);
  const [courierShift, setCourierShift] = useState(false);
  const [toast, setToast] = useState("");

  const isGallery = window.location.pathname === "/__gallery";
  const demoMode = new URLSearchParams(window.location.search).get("gallery") === "1" && ENV !== "production";
  const isFrench = locale === "fr";
  const t = useCallback((ar, fr) => isFrench ? fr : ar, [isFrench]);

  const loadIdentity = useCallback(async (user) => {
    if (!supabaseConfigured || !user) {
      setProfile(null); setIsAdmin(false); setMerchantStores([]); setCourierProfile(null); return;
    }
    const [p, a, m, c] = await Promise.all([
      supabase.from("profiles").select("id,full_name,phone,avatar_url").eq("id", user.id).maybeSingle(),
      supabase.from("admin_users").select("user_id").eq("user_id", user.id).maybeSingle(),
      supabase.from("store_members").select("store_id,member_role").eq("user_id", user.id),
      supabase.from("courier_profiles").select("user_id,legal_name,kyc_status,is_approved,is_online,last_seen_at").eq("user_id", user.id).maybeSingle()
    ]);
    setProfile(p.data || null);
    setIsAdmin(Boolean(a.data));
    setCourierProfile(c.data || null);
    const ids = (m.data || []).map(x => x.store_id);
    if (ids.length) {
      const { data } = await supabase.from("stores").select("id,name,status,city").in("id", ids).order("name");
      setMerchantStores(data || []);
    } else setMerchantStores([]);
  }, []);

  const loadManagerData = useCallback(async () => {
    if (!supabaseConfigured || !isAdmin) return;
    setImportsError("");
    setManagerDataLoaded(false);
    const [s, a] = await Promise.all([
      supabase.from("catalog_import_stores").select("id,store_name,category,city,area,external_key,coverage_status,partnership_status,approval_status,source_url,evidence").order("store_name").limit(1000),
      supabase.rpc("admin_list_audit_events", { p_limit: 50 })
    ]);
    if (s.error) setImportsError(s.error.message || "تعذر تحميل سجل العلامات");
    else setImports(s.data || []);
    if (!a.error) setAudit(a.data || []);
    setManagerDataLoaded(true);
  }, [isAdmin]);

  const loadCustomerData = useCallback(async () => {
    if (!supabaseConfigured) { setDirectoryLoaded(false); return; }
    setDirectoryError("");
    const { data, error } = await supabase.from("customer_catalog_directory").select("id,store_name,category,city,area,coverage_status,listing_type,partnership_status").order("store_name").limit(300);
    if (error) setDirectoryError(error.message || "تعذر تحميل دليل المتاجر");
    else setDirectoryRows(data || []);
    setDirectoryLoaded(true);
    // Do not show featured offers until verified original/current branch prices are available.
    setOfferRows([]);
  }, []);

  useEffect(() => {
    if (locale === "fr") { document.documentElement.lang = "fr"; document.documentElement.dir = "ltr"; }
    else { document.documentElement.lang = "ar"; document.documentElement.dir = "rtl"; }
  }, [locale]);

  useEffect(() => {
    // Run once per app version: remove legacy app-shell workers/caches without disabling future browser caching.
    let shouldClean = true;
    try { shouldClean = window.localStorage.getItem("jib-v2-cache-cleanup") !== VERSION; } catch (_) {}
    if (!shouldClean) return;
    const tasks = [];
    if ("serviceWorker" in navigator) {
      tasks.push(navigator.serviceWorker.getRegistrations()
        .then(registrations => Promise.all(registrations.map(registration => registration.unregister())))
        .catch(() => {}));
    }
    if ("caches" in window) {
      tasks.push(window.caches.keys()
        .then(keys => Promise.all(keys.map(key => window.caches.delete(key))))
        .catch(() => {}));
    }
    Promise.all(tasks).finally(() => {
      try { window.localStorage.setItem("jib-v2-cache-cleanup", VERSION); } catch (_) {}
    });
  }, []);


  useEffect(() => {
    if (!supabaseConfigured) { setLoading(false); return; }
    let alive = true;
    supabase.auth.getSession().then(async ({ data }) => {
      if (!alive) return;
      setSession(data.session);
      await loadIdentity(data.session?.user);
      if (alive) setLoading(false);
    }).catch(() => setLoading(false));
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      queueMicrotask(() => loadIdentity(next?.user));
    });
    return () => { alive = false; subscription.unsubscribe(); };
  }, [loadIdentity]);

  useEffect(() => { if (isAdmin) loadManagerData(); }, [isAdmin, loadManagerData]);
  useEffect(() => { loadCustomerData(); }, [loadCustomerData]);

  useEffect(() => {
    const timer = window.setInterval(() => setSlide(current => (current + 1) % slides.length), 5000);
    return () => window.clearInterval(timer);
  }, []);
  useEffect(() => {
    const pop = () => {
      const p = window.location.pathname;
      const next = p === "/manager" ? "manager" : p === "/merchant" ? "merchant" : p === "/courier" ? "courier" : "customer";
      setRole(next); setScreen("home"); setModule("home");
    };
    window.addEventListener("popstate", pop);
    return () => window.removeEventListener("popstate", pop);
  }, []);

  const navigate = (next) => {
    const path = ROLE_PATH[next] || "/";
    window.history.pushState({}, "", path);
    setRole(next); setScreen("home"); setModule("home");
    window.scrollTo({ top: 0, behavior: "smooth" });
  };
  const notify = (message) => { setToast(message); window.setTimeout(() => setToast(""), 3200); };
  const signIn = async (event) => {
    event.preventDefault(); setAuthError(""); setBusy(true);
    const result = authMode === "signup"
      ? await supabase.auth.signUp({ email: email.trim(), password, options: { data: { full_name: fullName.trim(), phone: phone.trim() } } })
      : await supabase.auth.signInWithPassword({ email: email.trim(), password });
    setBusy(false);
    if (result.error) setAuthError(result.error.message);
    else if (authMode === "signup" && !result.data.session) setAuthError("تم إنشاء الحساب. تحقق من بريدك الإلكتروني لتأكيده ثم سجّل الدخول.");
    else { setSession(result.data.session); await loadIdentity(result.data.user); setAuthOpen(false); setPassword(""); notify(t("تم تسجيل الدخول", "Connexion réussie")); }
  };
  const signOut = async () => {
    if (supabase) await supabase.auth.signOut();
    setSession(null); setProfile(null); setIsAdmin(false); navigate("customer");
  };

  const pendingImports = useMemo(() => imports.filter(x => x.approval_status === "pending"), [imports]);
  const approvedImports = useMemo(() => imports.filter(x => x.approval_status === "approved_for_import"), [imports]);
  const rejectedImports = useMemo(() => imports.filter(x => x.approval_status === "rejected"), [imports]);
  const readiness = useMemo(() => ({
    approved: approvedImports.length,
    ready: null,
    upcoming: approvedImports.length
  }), [approvedImports.length]);
  const managerDataReady = isAdmin && supabaseConfigured && managerDataLoaded && !importsError;
  const customerDataReady = supabaseConfigured && directoryLoaded && !directoryError;
  const SCREENSHOT_MODE = typeof __JIB_GALLERY_SCREENSHOTS__ !== "undefined" && __JIB_GALLERY_SCREENSHOTS__;

  const approveAll = async () => {
    if (!supabase || !isAdmin || !pendingImports.length) return;
    setBusy(true);
    const snapshot = pendingImports.map(x => ({ id: x.id, approval_status: x.approval_status }));
    const changedIds = [];
    let failure = null;
    for (let i = 0; i < snapshot.length; i += 100) {
      const batch = snapshot.slice(i, i + 100);
      const { data, error } = await supabase.from("catalog_import_stores").update({ approval_status: "approved_for_import" }).in("id", batch.map(x => x.id)).eq("approval_status", "pending").select("id");
      if (error) { failure = error; break; }
      changedIds.push(...(data || []).map(x => x.id));
    }
    setBusy(false);
    const changedSnapshot = snapshot.filter(x => changedIds.includes(x.id));
    if (failure) {
      setUndoRows(changedSnapshot);
      notify("توقف الاعتماد عند خطأ: " + failure.message + "؛ يمكنك التراجع عن السجلات التي تغيرت.");
      await loadManagerData();
    } else {
      setUndoRows(changedSnapshot);
      notify("تم اعتماد " + changedIds.length + " سجلاً. سجل التدقيق يسجل التغييرات.");
      await loadManagerData();
    }
  };
  const undoApproval = async () => {
    if (!supabase || !isAdmin || !undoRows.length) return;
    setBusy(true); let failed = false;
    for (const row of undoRows) {
      const { error } = await supabase.from("catalog_import_stores").update({ approval_status: row.approval_status }).eq("id", row.id).eq("approval_status", "approved_for_import");
      if (error) { failed = true; break; }
    }
    setBusy(false);
    if (failed) notify("تعذر إكمال التراجع؛ راجع سجل التدقيق.");
    else { setUndoRows([]); notify("تم التراجع عن آخر اعتماد جماعي."); await loadManagerData(); }
  };
  const exportCsv = () => {
    const headers = ["id","store_name","category","city","area","external_key","approval_status","readiness","missing","source_url","coverage_status","partnership_status"];
    const rows = imports.map(x => {
      const state = x.approval_status === "approved_for_import" ? "قريباً" : x.approval_status === "rejected" ? "مرفوض" : "بانتظار الاعتماد";
      const missing = "غير محسوم من سجل الاستيراد؛ يلزم ربطه بفرع تشغيلي للتحقق من العنوان والإحداثيات والساعات والمنتج والسعر";
      return [x.id,x.store_name,x.category,x.city,x.area,x.external_key,x.approval_status,state,missing,x.source_url,x.coverage_status,x.partnership_status];
    });
    const csv = [headers, ...rows].map(row => row.map(value => '"' + String(value ?? "").replaceAll('"','""') + '"').join(",")).join("\r\n");
    const blob = new Blob(["\uFEFF" + csv], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob); const a = document.createElement("a");
    a.href = url; a.download = "jib-catalog-audit.csv"; a.click(); URL.revokeObjectURL(url);
  };

  const hero = <section className="v2-hero">
    <div className="v2-hero-copy"><span className="v2-eyebrow">JIB • RABAT</span><h1>{slides[slide][0]}</h1><p>{slides[slide][1]}</p><button className="v2-btn v2-btn-white" onClick={() => setScreen("offers")}>{slides[slide][2]} <b>←</b></button></div>
    <div className="v2-hero-art"><div className="v2-orbit"></div><div className="v2-hero-bag">J</div><span className="v2-star">★</span></div>
    <div className="v2-dots" aria-label="شرائح العرض">{slides.map((_, i) => <button key={i} className={i === slide ? "active" : ""} aria-label={"الشريحة " + (i + 1)} onClick={() => setSlide(i)} />)}</div>
  </section>;

  const bottomNav = (items) => <nav className="v2-bottom-nav">{items.map(([key,label,ico]) => <button key={key} className={screen === key ? "active" : ""} onClick={() => setScreen(key)}><span>{ico}</span><small>{label}</small></button>)}</nav>;
  const categoryTiles = <div className="v2-category-grid">{categories.map(([key,label,ico],i) => <button key={key} className="v2-category" onClick={() => { setQuery(label); setScreen("stores"); }}><span>{ico}</span><b>{label}</b><small>{!customerDataReady ? "بيانات المعاينة غير متصلة" : directoryRows.some(x => String(x.category || "").toLowerCase().includes(key)) ? "متاح" : "لا توجد متاجر منشورة"}</small></button>)}<button className="v2-category v2-more" onClick={() => setScreen("stores")}><span>＋</span><b>المزيد</b><small>{!customerDataReady ? "غير متصل" : directoryRows.length ? "من الدليل" : "لا توجد بيانات"}</small></button></div>;

  const customerHome = <><div className="v2-location-row"><span>📍 {city}</span><button onClick={() => notify("تغيير المدينة سيكون متاحاً عند تفعيل قائمة المدن المعتمدة.")}>تغيير</button></div>{hero}<div className="v2-search-row"><input value={query} onChange={e => setQuery(e.target.value)} placeholder="ابحث عن وجبتك المفضلة…" /><button aria-label="تصفية" onClick={() => setScreen("stores")}>☷</button></div><section className="v2-section"><div className="v2-section-head"><h2>الفئات</h2><button onClick={() => setScreen("stores")}>عرض الكل</button></div>{categoryTiles}</section><section className="v2-section"><div className="v2-section-head"><h2>🔥 أفضل عروض JIB</h2><button onClick={() => setScreen("offers")}>عرض الكل</button></div>{offerRows.length ? <div className="v2-offers">{offerRows.map(o => <article className="v2-offer-card" key={o.id}><span className="v2-offer-tag">عرض خاص</span><b>{o.brand_product_id ? "عرض منتج معتمد" : "عرض علامة معتمدة"}</b><small>السعر يظهر بعد ربط سعر الفرع الموثق</small><button disabled>＋</button></article>)}</div> : <div className="v2-empty"><b>العروض المعتمدة ستظهر هنا</b><span>لا نعرض أسعاراً أو تخفيضات تجريبية على أنها حقيقية.</span></div>}</section><div className="v2-pay-strip"><b>الدفع عند الاستلام: متاح <i>✓</i></b><span>الدفع بالبطاقة: يفتح قريباً</span></div></>;

  const storeList = <section className="v2-section"><div className="v2-section-head"><h2>المتاجر المعتمدة</h2><span>{customerDataReady ? directoryRows.length + " سجل" : "البيانات غير متصلة"}</span></div>{directoryRows.filter(x => !query || (x.store_name || "").includes(query)).map(x => <article className="v2-list-card" key={x.id}><div><b>{x.store_name}</b><small>{[x.category,x.area,x.city].filter(Boolean).join(" • ")}</small></div><span className="v2-pill muted">قريباً — غير قابل للطلب</span></article>)}{!directoryRows.length && <div className="v2-empty"><b>{customerDataReady ? "لا توجد متاجر منشورة" : "معاينة الواجهة غير متصلة بكتالوج المتاجر"}</b><span>{customerDataReady ? "لن نعرض متاجر غير معتمدة أو بيانات غير متحققة." : "لا يمكن استنتاج عدد المتاجر أو حالتها قبل ربط مصدر البيانات."}</span></div>}</section>;

  const merchantHome = <><section className="v2-store-profile"><div className="v2-store-avatar">{merchantStores[0]?.name?.slice(0,1) || "J"}</div><div><h2>{merchantStores[0]?.name || "متجرك"}</h2><span className={"v2-pill " + (merchantStores[0]?.status === "approved" ? "success" : "muted")}>{merchantStores[0]?.status === "approved" ? "✓ متجر معتمد" : "حالة الاعتماد: " + (merchantStores[0]?.status || "غير معروفة")}</span></div></section><div className="v2-tile-grid">{[["store","إدارة المتجر","🏬"],["new","الطلبات الجديدة","🧾"],["stats","إحصائيات المتجر","📊"],["products","المنتجات والمخزون","📦"],["offers","العروض والخصومات","🔥"],["support","دعم فني ومساعدة","💬"]].filter(x => x[0] !== "new" || merchantOrderCount > 0).map(([k,l,i]) => <button className="v2-tile" key={k} onClick={() => setScreen(k)}><Icon>{i}</Icon><b>{l}</b>{k === "new" && <em>{merchantOrderCount}</em>}</button>)}</div><div className="v2-callout"><b>آخر الطلبات</b><p>لا تظهر طلبات جديدة إلا للمتاجر والفروع التي تعمل بنمط merchant_accept.</p></div><button className="v2-btn v2-btn-outline v2-wide" onClick={() => setScreen("offers")}>أضف عرضاً خاصاً بك — إرسال طلب للمدير</button></>;

  const courierHome = <><section className="v2-courier-cover"><div><b>JIB Livreur</b><span>خدمة توصيل الرباط</span></div><div className="v2-courier-illustration"><svg viewBox="0 0 180 120" role="img" aria-label="مندوب على دراجة أمام صومعة حسان"><path d="M142 12v62M132 18h20M136 30h12M138 42h8M134 54h16M142 12l-7 10h14Z" stroke="#f2dca8" strokeWidth="4" fill="none"/><path d="M15 96h150" stroke="#ffffff55" strokeWidth="3"/><circle cx="55" cy="90" r="17" fill="none" stroke="#fff" strokeWidth="5"/><circle cx="126" cy="90" r="17" fill="none" stroke="#fff" strokeWidth="5"/><path d="m55 90 25-31 22 31H55l13-22h36l22 22" fill="none" stroke="#e7b8b6" strokeWidth="7" strokeLinejoin="round"/><path d="M79 59h25l12-17h17" stroke="#fff" strokeWidth="6" strokeLinecap="round"/><circle cx="92" cy="25" r="12" fill="#f0c7a3"/><path d="M80 42q12-13 26 0l12 24H76Z" fill="#df2535" stroke="#fff" strokeWidth="2"/><path d="M79 40 69 29h31l-8 11Z" fill="#c7a45b"/></svg></div></section><section className="v2-store-profile"><div className="v2-store-avatar">🧑‍✈️</div><div><h2>{courierProfile?.legal_name || "ملف المندوب"}</h2><span className={"v2-pill " + (courierProfile?.is_approved ? "success" : "muted")}>{courierProfile?.is_approved ? "✓ مندوب معتمد" : demoMode ? "معاينة — بيانات المندوب غير مربوطة" : "بانتظار اعتماد الحساب"}</span></div></section><div className="v2-tile-grid">{[["current","مهمتي الحالية","🧭"],["assigned","المهام المسندة","📋"],["map","خريطة المهمة","🗺️"],["wallet","دفتر الأجرة والسلف وCOD","💵"],["stats","إحصائياتي","📈"],["support","الدعم والمساعدة","💬"]].map(([k,l,i]) => <button className="v2-tile" key={k} onClick={() => setScreen(k)}><Icon>{i}</Icon><b>{l}</b></button>)}</div><div className="v2-shift"><div><b>حالتك الآن: خارج الوردية</b><small>لن يبدأ GPS في هذه المعاينة. يُفعّل بدء/إنهاء الوردية بعد ربط إذن الموقع وتتبع الوردية فعلياً.</small></div><button className="v2-btn v2-btn-outline" disabled>بدء الوردية — غير مفعّل بعد</button></div></>;

  const managerHome = <><div className="v2-manager-welcome"><div><span>لوحة المالك</span><h1>JIB Manager</h1><p>مراقبة وتشغيل المنصة من مكان واحد</p></div><span className="v2-manager-mark">✦</span></div><div className="v2-metric-grid"><div><small>سجلات العلامات</small><b>{managerDataReady ? imports.length : "—"}</b></div><div><small>معتمد للاستيراد</small><b>{managerDataReady ? readiness.approved : "—"}</b></div><div><small>جاهز للطلب</small><b>—</b></div><div><small>قريباً / ناقص</small><b>{managerDataReady ? readiness.upcoming : "—"}</b></div></div><div className="v2-tile-grid v2-manager-grid">{managerModules.map(([key,label,desc,ico]) => <button className={"v2-tile " + (key === "brands" ? "featured" : "")} key={key} onClick={() => { setModule(key); setScreen(key); }}><Icon>{ico}</Icon><b>{label}</b><small>{desc}</small></button>)}</div></>;

  const managerBrands = <section className="v2-section"><div className="v2-section-head"><div><h2>اعتماد العلامات وطابور الجاهزية</h2><small>الاعتماد للنشر في الدليل لا يعني أن الفرع جاهز لاستقبال الطلبات.</small></div><button className="v2-btn v2-btn-outline" disabled={!managerDataReady} onClick={exportCsv}>تصدير CSV</button></div><div className="v2-metric-grid"><div><small>بانتظار الاعتماد</small><b>{managerDataReady ? pendingImports.length : "—"}</b></div><div><small>معتمد</small><b>{managerDataReady ? approvedImports.length : "—"}</b></div><div><small>جاهز للطلب</small><b>—</b></div><div><small>قريباً / غير مثبت</small><b>{managerDataReady ? approvedImports.length : "—"}</b></div></div><div className="v2-action-row">{managerDataReady && pendingImports.length > 0 && <button className="v2-btn v2-btn-red" disabled={busy} onClick={() => setShowApproveConfirm(true)}>اعتماد الكل ({pendingImports.length})</button>}{undoRows.length > 0 && <button className="v2-btn v2-btn-outline" disabled={busy} onClick={undoApproval}>تراجع عن آخر اعتماد</button>}</div>{showApproveConfirm && <div className="v2-confirm"><b>تأكيد اعتماد جماعي</b><p>سيتم اعتماد {pendingImports.length} سجلاً بحالة pending. لن تتغير السجلات المرفوضة. سيُسجّل كل تغيير في سجل التدقيق.</p><div><button className="v2-btn v2-btn-red" disabled={busy} onClick={async () => { setShowApproveConfirm(false); await approveAll(); }}>تأكيد الاعتماد</button><button className="v2-btn v2-btn-outline" onClick={() => setShowApproveConfirm(false)}>إلغاء</button></div></div>}{importsError && <div className="v2-warning">{importsError}</div>}<div className="v2-import-list">{imports.map(row => <article className="v2-list-card" key={row.id}><div><b>{row.store_name}</b><small>{[row.category,row.area,row.city].filter(Boolean).join(" • ") || "لا توجد تفاصيل إضافية"}</small><small>المصدر: {row.source_url || "غير مسجل"}</small><small>الناقص: لم يُربط بعد بسجل فرع تشغيلي؛ تفاصيل الجاهزية غير محسومة</small></div><span className={"v2-pill " + (row.approval_status === "approved_for_import" ? "success" : row.approval_status === "rejected" ? "danger" : "muted")}>{row.approval_status === "approved_for_import" ? "معتمد • الجاهزية غير مثبتة" : row.approval_status === "rejected" ? "مرفوض" : "بانتظار الاعتماد"}</span></article>)}</div><div className="v2-callout"><b>المرحلة التالية للجاهزية</b><p>تثبيت دبوس الفرع وساعات العمل وربط منتج بسعر موثق. لا تُنشأ إحداثيات أو أسعار أو اتفاقيات افتراضية.</p></div><div className="v2-section-head"><h3>آخر أحداث التدقيق</h3></div>{audit.slice(0,10).map(x => <div className="v2-audit-row" key={x.id}><b>{x.entity_type}</b><span>{x.action}</span><small>{new Date(x.created_at).toLocaleString("ar-MA")}</small></div>)}</section>;

  const modulePage = (key) => {
    if (key === "brands") return managerBrands;
    const selected = managerModules.find(x => x[0] === key);
    return <section className="v2-section"><button className="v2-back" onClick={() => setScreen("home")}>← العودة إلى الرئيسية</button><h2>{selected?.[1] || key}</h2><p className="v2-muted">{selected?.[2] || "قسم JIB"}</p><div className="v2-empty"><b>هذا القسم لم يُربط بعد ببيانات تشغيلية كاملة.</b><span>لن نعرض أرقاماً ثابتة أو أزراراً شكلية. سيظهر هنا فقط ما يتصل بقاعدة البيانات بعد اجتياز اختبارات الصلاحيات.</span></div></section>;
  };

  const screenBody = () => {
    if (role === "customer") {
      if (screen === "home") return customerHome;
      if (screen === "stores") return storeList;
      if (screen === "offers") return <section className="v2-section"><h2>أفضل عروض JIB</h2>{offerRows.length ? customerHome : <div className="v2-empty"><b>{customerDataReady ? "لا توجد عروض معتمدة وفعالة حالياً" : "بيانات العروض غير متصلة في هذه المعاينة"}</b><span>العرض لا يظهر إلا بعد اعتماد المدير وتوفر السعر الأصلي والسعر الجديد الموثقين.</span></div>}</section>;
      if (screen === "cart") return <div className="v2-empty"><b>سلتك فارغة</b><span>لن نضيف منتجات وهمية. أضف منتجاً من متجر متاح عندما يصبح الكتالوج جاهزاً.</span></div>;
      return <div className="v2-empty"><b>حسابي</b><span>{session?.user?.email || "سجّل الدخول لمتابعة حسابك وطلباتك."}</span><button className="v2-btn v2-btn-red" onClick={() => setAuthOpen(true)}>دخول / إنشاء حساب</button></div>;
    }
    if (role === "merchant") {
      if (!demoMode && (!session || !merchantStores.length)) return <div className="v2-empty"><b>مساحة التاجر</b><span>سجّل الدخول بحساب مرتبط بمتجر معتمد للوصول إلى لوحة التاجر.</span><button className="v2-btn v2-btn-red" onClick={() => setAuthOpen(true)}>تسجيل الدخول</button></div>;
      if (screen === "home") return merchantHome;
      if (screen === "offers") return <section className="v2-section"><h2>طلب عرض خاص</h2><p>يُرسل الطلب إلى JIB Manager للمراجعة والاعتماد. لن يظهر للزبائن قبل الموافقة.</p><button className="v2-btn v2-btn-outline" disabled>إرسال طلب للمدير — غير مفعّل حتى ربط سجل المراجعة</button></section>;
      return <section className="v2-section"><button className="v2-back" onClick={() => setScreen("home")}>← الرئيسية</button><h2>{screen}</h2><p>هذا القسم يعرض بيانات متجرك بعد ربط صلاحياته.</p></section>;
    }
    if (role === "courier") {
      if (!demoMode && (!session || !courierProfile)) return <div className="v2-empty"><b>مساحة المندوب</b><span>سجّل الدخول بحساب مندوب مسجل ومعتمد للوصول إلى مهامك.</span><button className="v2-btn v2-btn-red" onClick={() => setAuthOpen(true)}>تسجيل الدخول</button></div>;
      if (screen === "home") return courierHome;
      return <section className="v2-section"><button className="v2-back" onClick={() => setScreen("home")}>← الرئيسية</button><h2>{screen === "wallet" ? "دفتر الأجرة والسلف وCOD" : screen}</h2><div className="v2-empty"><b>لا توجد بيانات مهمة متاحة للعرض الآن</b><span>لا تُعرض محفظة تقديرية أو مهمة غير مسندة.</span></div></section>;
    }
    if (role === "manager") {
      if (!session && !demoMode) return <div className="v2-empty"><b>سجّل الدخول إلى حساب المالك</b><span>هذه المساحة محمية بحساب JIB Manager.</span><button className="v2-btn v2-btn-red" onClick={() => setAuthOpen(true)}>تسجيل الدخول</button></div>;
      if (!isAdmin && !demoMode) return <div className="v2-empty"><b>لا تملك صلاحية JIB Manager</b><span>الوصول محصور بحساب المدير المسجل في admin_users.</span></div>;
      return screen === "home" ? managerHome : modulePage(screen);
    }
    return null;
  };

  if (isGallery) {
    if (ENV === "production") return <main className="v2-gallery-block">هذه الصفحة متاحة في المعاينة فقط.</main>;
    return <main className="v2-gallery"><header><Brand /><div><b>JIB Visual Gallery</b><small>لقطات حية من التطبيق — 390 × 844</small></div><span className="v2-pill success">PREVIEW ONLY</span></header><div className="v2-gallery-grid">{[["الزبون","/","customer"],["التاجر","/merchant","merchant"],["المندوب","/courier","courier"],["المالك","/manager","manager"]].map(([label,path,key]) => <article key={path}><h3>{label}</h3><div className="v2-reference-note">المرجع: وصف الواجهة المعتمد. ملفات الصور المرجعية الأصلية غير مرفقة بالمستودع.</div>{SCREENSHOT_MODE ? <img className="v2-gallery-shot" src={"/gallery/" + key + "-390x844.png"} alt={"لقطة Playwright " + label + " 390×844"} /> : <iframe title={label} src={path + "?gallery=1"} loading="lazy" />}</article>)}</div></main>;
  }

  return <div className="v2-app">
    <header className="v2-topbar"><button className="v2-menu" onClick={() => setScreen("menu")} aria-label="القائمة">☰</button><Brand /><div className="v2-top-actions">{role === "customer" && <button className="v2-city" onClick={() => notify("الرباط")}>📍 {city}</button>}<button className="v2-bell" onClick={() => notify("الإشعارات ستظهر عند ربط مصدرها في قاعدة البيانات.")}>♧</button></div></header>
    <main className="v2-main">
      {role === "customer" && <div className="v2-subtitle">{t("كل شيأ تحبه في مكان واحد", "Tout ce que vous aimez, au même endroit")}</div>}
      {loading ? <div className="v2-loading">جارٍ تحميل JIB…</div> : screen === "menu" ? <section className="v2-section"><h2>مساحات JIB</h2>{Object.entries(ROLE_NAMES).map(([key,label]) => <button className="v2-list-card" key={key} onClick={() => navigate(key)}>{label} ←</button>)}</section> : screenBody()}
    </main>
    {role === "customer" ? bottomNav([["home","الرئيسية","⌂"],["offers","العروض","🔥"],["stores","الفئات","▦"],["cart","السلة","🛒"],["account","حسابي","●"]]) : role === "merchant" ? bottomNav([["home","الرئيسية","⌂"],["orders","طلباتي","▤"],["settings","الإعدادات","⚙"],["account","حسابي","●"]]) : role === "courier" ? bottomNav([["home","الرئيسية","⌂"],["history","سجل الطلبات","▤"],["support","الدعم","? "],["account","حسابي","●"]]) : bottomNav([["home","الرئيسية","⌂"],["brands","العلامات","🏬"],["audit","التدقيق","🛡"],["account","حسابي","●"]])}
    <footer className="v2-footer"><span>JIB • {VERSION}</span><span>{envName} • {String(COMMIT).slice(0, 8)}</span><button onClick={() => setLocale(isFrench ? "ar" : "fr")}>{isFrench ? "العربية" : "Français"}</button>{session ? <button onClick={signOut}>خروج</button> : <button onClick={() => setAuthOpen(true)}>دخول</button>}</footer>
    {authOpen && <div className="v2-modal-backdrop"><form className="v2-modal" onSubmit={signIn}><button type="button" className="v2-modal-close" onClick={() => setAuthOpen(false)}>×</button><Brand /><h2>{authMode === "signin" ? "تسجيل الدخول" : "إنشاء حساب"}</h2><label>البريد الإلكتروني<input type="email" required value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" /></label>{authMode === "signup" && <><label>الاسم الكامل<input required value={fullName} onChange={e => setFullName(e.target.value)} autoComplete="name" /></label><label>الهاتف<input required value={phone} onChange={e => setPhone(e.target.value)} autoComplete="tel" /></label></>}<label>كلمة المرور<input type="password" required minLength="8" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" /></label>{authError && <p className="v2-warning">{authError}</p>}<button className="v2-btn v2-btn-red v2-wide" disabled={busy}>{busy ? "جارٍ..." : "دخول"}</button><button type="button" className="v2-text-button" onClick={() => setAuthMode(authMode === "signin" ? "signup" : "signin")}>{authMode === "signin" ? "ليس لديك حساب؟ أنشئ حساباً" : "لديك حساب؟ سجّل الدخول"}</button></form></div>}
    {toast && <div className="v2-toast" role="status">{toast}</div>}
  </div>;
}

createRoot(document.getElementById("root")).render(<App />);
