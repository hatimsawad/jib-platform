import React, { useCallback, useEffect, useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import {
  BarChart3, Bell, CheckCircle2, ChevronLeft, Eye, EyeOff,
  FileText, KeyRound, LockKeyhole, LogOut, Mail, Phone, ReceiptText,
  Search, ShieldCheck, ShoppingBag, Users, Wallet, AlertTriangle
} from "lucide-react";
import { supabase, supabaseConfigured } from "./lib/supabase.js";
import {
  AVAILABILITY_COPY,
  ORDER_STATUS_LABELS,
  SOURCE_LABEL,
  jibAddonForReference
} from "./lib/jib-v2.js";
import "./jib-v2.css";

const CONSENT_VERSION = "2026-12-23-v2.0";
const money = (value) => new Intl.NumberFormat("ar-MA", {
  style: "currency", currency: "MAD", maximumFractionDigits: 2
}).format(Number(value || 0));

function passwordStrength(value) {
  let score = 0;
  if (value.length >= 8) score++;
  if (/[A-Z]/.test(value) && /[a-z]/.test(value)) score++;
  if (/\d/.test(value)) score++;
  if (/[^A-Za-z0-9]/.test(value)) score++;
  return score;
}

function statusForV2(value) {
  return ORDER_STATUS_LABELS[value] || (["accepted", "assigned", "picked_up"].includes(value)
    ? "حالة قديمة تحتاج ترحيلاً"
    : "حالة غير معروفة");
}

export default function JibV2Review() {
  const [mode, setMode] = useState("login");
  const [method, setMethod] = useState("password");
  const [identifier, setIdentifier] = useState("");
  const [password, setPassword] = useState("");
  const [showPassword, setShowPassword] = useState(false);
  const [legalDocument, setLegalDocument] = useState(null);
  const [otp, setOtp] = useState("");
  const [otpSent, setOtpSent] = useState(false);
  const [consent, setConsent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState("");
  const [messageType, setMessageType] = useState("info");
  const [session, setSession] = useState(null);
  const [dashboard, setDashboard] = useState(null);
  const [loadingDashboard, setLoadingDashboard] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [activePanel, setActivePanel] = useState("dashboard");

  const showMessage = useCallback((value, type = "info") => {
    setMessage(value);
    setMessageType(type);
  }, []);

  const loadDashboard = useCallback(async (activeSession) => {
    if (!supabaseConfigured || !activeSession?.user?.id) return;
    setLoadingDashboard(true);
    try {
      const manager = await supabase.from("admin_users")
        .select("user_id")
        .eq("user_id", activeSession.user.id)
        .maybeSingle();
      if (manager.error) throw manager.error;
      if (!manager.data) {
        setDashboard({ accessDenied: true, orders: [], todayCount: 0, activeCouriers: 0, recentValue: 0 });
        return;
      }

      const startOfDay = new Date();
      startOfDay.setHours(0, 0, 0, 0);
      const [today, ordersResult, couriers] = await Promise.all([
        supabase.from("orders").select("id", { count: "exact", head: true })
          .gte("created_at", startOfDay.toISOString()),
        supabase.from("orders")
          .select("id,status,total_mad,created_at,courier_id,store:stores(name),order_items(product_name_snapshot,quantity)")
          .order("created_at", { ascending: false })
          .limit(100),
        supabase.from("courier_profiles").select("user_id", { count: "exact", head: true })
          .eq("is_online", true).eq("is_approved", true)
      ]);

      if (today.error) throw today.error;
      if (ordersResult.error) throw ordersResult.error;
      if (couriers.error) throw couriers.error;
      const rows = ordersResult.data || [];
      const recentValue = rows.reduce((sum, row) => sum + Number(row.total_mad || 0), 0);
      setDashboard({
        accessDenied: false,
        orders: rows,
        todayCount: today.count || 0,
        activeCouriers: couriers.count || 0,
        recentValue,
        savingsVerified: false
      });
    } catch (error) {
      setDashboard({ error: String(error?.message || error), orders: [] });
    } finally {
      setLoadingDashboard(false);
    }
  }, []);

  useEffect(() => {
    if (!supabaseConfigured) return undefined;
    let active = true;
    supabase.auth.getSession().then(({ data, error }) => {
      if (!active) return;
      if (error) showMessage(error.message, "error");
      setSession(data?.session || null);
    }).catch((error) => {
      if (active) showMessage(String(error?.message || error), "error");
    });
    const { data: { subscription } } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (active) setSession(nextSession);
    });
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [showMessage]);

  useEffect(() => {
    if (session) loadDashboard(session);
    else setDashboard(null);
  }, [session, loadDashboard]);

  const filteredOrders = useMemo(() => {
    const rows = dashboard?.orders || [];
    const term = searchTerm.trim().toLocaleLowerCase("ar");
    if (!term) return rows;
    return rows.filter((order) => {
      const source = String(order.store?.name || "").toLocaleLowerCase("ar");
      const id = String(order.id || "").toLocaleLowerCase("ar");
      return source.includes(term) || id.includes(term);
    });
  }, [dashboard, searchTerm]);

  async function persistConsent(userId) {
    const acceptedAt = new Date().toISOString();
    const { error } = await supabase.from("profiles").update({
      legal_consent_at: acceptedAt,
      legal_consent_version: CONSENT_VERSION,
      terms_version: CONSENT_VERSION,
      privacy_version: CONSENT_VERSION,
      returns_version: CONSENT_VERSION
    }).eq("id", userId);
    if (error) {
      showMessage("تم تسجيل الدخول، لكن جدول الموافقات v2.0 لم يُرحّل بعد. لوحة المراجعة للقراءة فقط.", "warning");
      return false;
    }
    return true;
  }

  async function submitAuth(event) {
    event.preventDefault();
    setMessage("");
    if (!supabaseConfigured) {
      showMessage("لم تُضبط مفاتيح Supabase على هذه المعاينة؛ لم يتم إرسال أي بيانات.", "error");
      return;
    }
    if (!consent) {
      showMessage("يجب اختيار الموافقة الصريحة على الشروط والخصوصية والاسترجاع أولاً.", "error");
      return;
    }
    const value = identifier.trim();
    if (!value) {
      showMessage("أدخل البريد الإلكتروني أو رقم الهاتف.", "error");
      return;
    }
    setBusy(true);
    try {
      let result;
      const isEmail = value.includes("@");
      if (mode === "signup") {
        if (!isEmail) {
          showMessage("إنشاء الحساب برقم الهاتف يتطلب إعداد مزود SMS؛ استخدم البريد حالياً أو انتظر إعداد المزود المجاني/المعتمد.", "warning");
          return;
        }
        if (passwordStrength(password) < 3) {
          showMessage("اختر كلمة مرور أقوى: 8 أحرف على الأقل مع مزيج من الحروف والأرقام.", "error");
          return;
        }
        result = await supabase.auth.signUp({
          email: value,
          password,
          options: { data: { legal_consent_version: CONSENT_VERSION, legal_consent_at: new Date().toISOString() } }
        });
      } else if (method === "otp") {
        if (!isEmail) {
          showMessage("رمز SMS للهاتف يحتاج مزود رسائل موصولاً. لم أرسل رسالة مدفوعة.", "warning");
          return;
        }
        result = await supabase.auth.signInWithOtp({
          email: value,
          options: { shouldCreateUser: false }
        });
        if (!result.error) {
          setOtpSent(true);
          showMessage("أُرسل طلب رمز الدخول إلى البريد إذا كان قالب Supabase مهيأً للرمز. أدخل الرمز لإكمال الدخول.", "success");
          return;
        }
      } else {
        if (!isEmail) {
          showMessage("تسجيل الدخول بالهاتف غير مفعّل في إعدادات هذه النسخة. استخدم البريد الإلكتروني.", "warning");
          return;
        }
        result = await supabase.auth.signInWithPassword({ email: value, password });
      }
      if (result.error) throw result.error;
      if (result.data?.session) {
        await persistConsent(result.data.user.id);
        setSession(result.data.session);
      } else if (mode === "signup") {
        showMessage("تم إنشاء طلب الحساب. افتح رسالة التأكيد ثم ارجع إلى صفحة الدخول.", "success");
      }
    } catch (error) {
      showMessage(String(error?.message || error), "error");
    } finally {
      setBusy(false);
    }
  }

  async function verifyOtp(event) {
    event.preventDefault();
    if (!consent) {
      showMessage("الموافقة الصريحة مطلوبة قبل إكمال تسجيل الدخول.", "error");
      return;
    }
    if (!identifier.includes("@") || otp.trim().length < 6) {
      showMessage("تحقق من البريد والرمز المكوّن من 6 أرقام.", "error");
      return;
    }
    setBusy(true);
    try {
      const result = await supabase.auth.verifyOtp({
        email: identifier.trim(),
        token: otp.trim(),
        type: "email"
      });
      if (result.error) throw result.error;
      if (result.data?.user) await persistConsent(result.data.user.id);
      setSession(result.data?.session || null);
      setOtpSent(false);
      setOtp("");
    } catch (error) {
      showMessage(String(error?.message || error), "error");
    } finally {
      setBusy(false);
    }
  }

  async function signOut() {
    if (supabaseConfigured) await supabase.auth.signOut();
    setSession(null);
    setDashboard(null);
    setPassword("");
    setConsent(false);
    setActivePanel("dashboard");
  }

  if (!session) {
    return (
      <div className="jibv2-root" dir="rtl">
        <div className="jibv2-background-orb orb-one" />
        <div className="jibv2-background-orb orb-two" />
        <header className="jibv2-login-header">
          <div className="jibv2-brand"><span className="jibv2-brand-mark">J</span><div><b>JIB</b><small>منصة الشراء والتوصيل</small></div></div>
          <span className="jibv2-version">الإصدار التشغيلي 2.0</span>
        </header>
        <main className="jibv2-login-layout">
          <motion.section className="jibv2-intro" initial={{ opacity: 0, y: 18 }} animate={{ opacity: 1, y: 0 }}>
            <span className="jibv2-kicker">JIB · RABAT / MOROCCO</span>
            <h1>كل ما تحتاجه، <em>بطريقة أذكى.</em></h1>
            <p>شراء مباشر من المتاجر بواسطة مندوب JIB، دون اتصال مسبق بالفروع، مع شفافية السعر وإثبات الشراء.</p>
            <div className="jibv2-promise-list">
              <div><ShieldCheck size={18}/><span>صفر تواصل مع الفروع</span></div>
              <div><ReceiptText size={18}/><span>فاتورة الكاشير محفوظة لكل طلب</span></div>
              <div><Wallet size={18}/><span>قواعد فرق السعر معلنة ومحددة</span></div>
            </div>
          </motion.section>

          <motion.section className="jibv2-login-card" initial={{ opacity: 0, y: 22 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.08 }}>
            <div className="jibv2-card-heading">
              <span className="jibv2-icon-tile"><LockKeyhole size={20}/></span>
              <div><h2>{mode === "signup" ? "إنشاء حساب" : "مرحباً بعودتك"}</h2><p>سجّل الدخول إلى مساحة JIB الآمنة</p></div>
            </div>
            <div className="jibv2-tabs">
              <button className={mode === "login" ? "active" : ""} onClick={() => { setMode("login"); setOtpSent(false); }}>تسجيل الدخول</button>
              <button className={mode === "signup" ? "active" : ""} onClick={() => { setMode("signup"); setOtpSent(false); }}>إنشاء حساب</button>
            </div>
            {mode === "login" && (
              <div className="jibv2-method-switch">
                <button className={method === "password" ? "selected" : ""} onClick={() => { setMethod("password"); setOtpSent(false); }}>كلمة المرور</button>
                <button className={method === "otp" ? "selected" : ""} onClick={() => setMethod("otp")}>رمز OTP</button>
              </div>
            )}
            {!otpSent ? (
              <form className="jibv2-form" onSubmit={submitAuth}>
                <label>البريد الإلكتروني</label>
                <div className="jibv2-input-wrap">
                  {identifier.includes("@") ? <Mail size={17}/> : <Phone size={17}/>}
                  <input type="text" autoComplete="username" value={identifier} onChange={(event) => setIdentifier(event.target.value)} placeholder="name@example.com" required />
                </div>
                {method === "password" || mode === "signup" ? (
                  <>
                    <label>كلمة المرور</label>
                    <div className="jibv2-input-wrap">
                      <KeyRound size={17}/>
                      <input type={showPassword ? "text" : "password"} autoComplete={mode === "signup" ? "new-password" : "current-password"} value={password} onChange={(event) => setPassword(event.target.value)} placeholder="أدخل كلمة المرور" required />
                      <button type="button" className="jibv2-eye" onClick={() => setShowPassword((value) => !value)} aria-label={showPassword ? "إخفاء كلمة المرور" : "إظهار كلمة المرور"}>{showPassword ? <EyeOff size={17}/> : <Eye size={17}/>}</button>
                    </div>
                    {mode === "signup" && <div className="jibv2-strength" aria-live="polite"><div className="jibv2-strength-track"><i style={{ width: (passwordStrength(password) * 25) + "%" }} /></div><small>قوة كلمة المرور: {["ضعيفة","مقبولة","متوسطة","جيدة","قوية"][passwordStrength(password)]}</small></div>}
                  </>
                ) : null}
                <label className="jibv2-consent">
                  <input type="checkbox" checked={consent} onChange={(event) => setConsent(event.target.checked)} />
                  <span>أوافق صراحة على <button type="button" className="jibv2-inline-link" onClick={() => setLegalDocument("terms")}>الشروط</button> و<button type="button" className="jibv2-inline-link" onClick={() => setLegalDocument("privacy")}>الخصوصية</button> و<button type="button" className="jibv2-inline-link" onClick={() => setLegalDocument("returns")}>سياسة الاسترجاع</button> (نسخة {CONSENT_VERSION}).</span>
                </label>
                <button className="jibv2-submit" type="submit" disabled={busy}>
                  {busy ? (mode === "signup" ? "جارٍ إنشاء الحساب..." : "جارٍ تسجيل الدخول...") : mode === "signup" ? "إنشاء حساب" : method === "otp" ? "إرسال رمز OTP" : "تسجيل الدخول"}
                  <ChevronLeft size={18}/>
                </button>
              </form>
            ) : (
              <form className="jibv2-form" onSubmit={verifyOtp}>
                <label>رمز التحقق</label>
                <div className="jibv2-input-wrap"><KeyRound size={17}/><input inputMode="numeric" autoComplete="one-time-code" maxLength={8} value={otp} onChange={(event) => setOtp(event.target.value)} placeholder="أدخل رمز البريد" required /></div>
                <button className="jibv2-submit" type="submit" disabled={busy}>{busy ? "جارٍ التحقق..." : "تأكيد رمز الدخول"}<ChevronLeft size={18}/></button>
                <button type="button" className="jibv2-text-button" onClick={() => setOtpSent(false)}>العودة</button>
              </form>
            )}
            <AnimatePresence>
              {message && <motion.div className={"jibv2-message " + messageType} initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }} role="status">{message}</motion.div>}
            </AnimatePresence>
            <div className="jibv2-login-foot"><ShieldCheck size={15}/> لا يمكن إنشاء صلاحية المدير من شاشة التسجيل.</div>
            {!supabaseConfigured && <div className="jibv2-message warning">مفاتيح قاعدة البيانات غير مضبوطة في بيئة Vercel هذه.</div>}
          </motion.section>
        </main>
        {legalDocument && <LegalDocumentModal type={legalDocument} onClose={() => setLegalDocument(null)} />}
        <footer className="jibv2-footer"><span>© JIB 2026</span><span>مسودات السياسات لا تعني اكتمال المراجعة القانونية.</span></footer>
      </div>
    );
  }

  if (dashboard?.accessDenied) {
    return <div className="jibv2-root" dir="rtl"><section className="jibv2-denied"><ShieldCheck size={34}/><h1>لا توجد صلاحية مدير</h1><p>هذا الحساب لا يظهر في قائمة مديري JIB المعتمدين. لا يستطيع المستخدم منح نفسه صلاحية المدير.</p><button className="jibv2-submit" onClick={signOut}>تسجيل الخروج</button></section></div>;
  }

  const awaiting = (dashboard?.orders || []).filter((order) => order.status === "awaiting_customer_decision");
  return (
    <div className="jibv2-root" dir="rtl">
      <aside className="jibv2-sidebar">
        <div className="jibv2-brand"><span className="jibv2-brand-mark">J</span><div><b>JIB</b><small>Manager 2.0</small></div></div>
        <div className="jibv2-side-label">مساحة الإدارة</div>
        <button className={activePanel === "dashboard" ? "jibv2-nav active" : "jibv2-nav"} onClick={() => setActivePanel("dashboard")}><BarChart3 size={18}/> لوحة التحكم</button>
        <button className={activePanel === "orders" ? "jibv2-nav active" : "jibv2-nav"} onClick={() => setActivePanel("orders")}><ShoppingBag size={18}/> الطلبات <span>{dashboard?.todayCount || 0}</span></button>
        <button className={activePanel === "rules" ? "jibv2-nav active" : "jibv2-nav"} onClick={() => setActivePanel("rules")}><ShieldCheck size={18}/> قواعد التشغيل</button>
        <div className="jibv2-side-bottom">
          <div className="jibv2-admin-chip"><span>{(session.user.email || "J").slice(0,1).toUpperCase()}</span><div><b>{session.user.email || "مدير JIB"}</b><small>مدير معتمد</small></div></div>
          <button className="jibv2-logout" onClick={signOut}><LogOut size={17}/> تسجيل الخروج</button>
        </div>
      </aside>

      <main className="jibv2-dashboard-main">
        <header className="jibv2-topbar">
          <div><span className="jibv2-breadcrumb">JIB Manager / 2.0</span><h1>{activePanel === "orders" ? "إدارة الطلبات" : activePanel === "rules" ? "قواعد التشغيل" : "لوحة التحكم"}</h1></div>
          <div className="jibv2-top-actions"><span className="jibv2-readonly"><ShieldCheck size={14}/> معاينة قراءة فقط</span><button className="jibv2-bell" aria-label="الإشعارات"><Bell size={18}/></button></div>
        </header>

        {dashboard?.error && <div className="jibv2-message error">تعذر تحميل البيانات الحقيقية: {dashboard.error}</div>}
        {loadingDashboard && <div className="jibv2-loading"><span/> جارٍ تحميل بيانات الإدارة...</div>}

        {!dashboard?.error && (
          <>
            {activePanel !== "rules" && (
              <section className="jibv2-stat-grid">
                <StatCard icon={<ShoppingBag/>} label="طلبات اليوم" value={dashboard?.todayCount ?? "—"} note="عدد حقيقي من قاعدة البيانات" />
                <StatCard icon={<Wallet/>} label="متوسط التوفير" value="—" note="ينتظر فواتير الكاشير ومقارنة أسعار فعلية" />
                <StatCard icon={<Users/>} label="مندوبون نشطون" value={dashboard?.activeCouriers ?? "—"} note="حسابات معتمدة ومتّصلة الآن" />
                <StatCard icon={<ReceiptText/>} label="قيمة الطلبات الحديثة" value={money(dashboard?.recentValue || 0)} note="مجموع آخر 100 طلب معروض، وليس إيراد JIB" />
              </section>
            )}

            {activePanel === "rules" ? (
              <section className="jibv2-content-grid">
                <RulesPanel/>
                <section className="jibv2-glass-panel"><div className="jibv2-panel-title"><h2>حدود إضافة JIB</h2><span>v2.0</span></div><MarkupTable/></section>
              </section>
            ) : (
              <>
                <section className="jibv2-content-grid">
                  <div className="jibv2-glass-panel jibv2-orders-panel">
                    <div className="jibv2-panel-title"><div><h2>آخر الطلبات</h2><p>تُعرض القيم المسجلة فعلياً فقط؛ لا تُحوّل الحالات القديمة إلى حالات v2.0 دون ترحيل.</p></div><button onClick={() => setActivePanel("orders")}>كل الطلبات <ChevronLeft size={15}/></button></div>
                    <div className="jibv2-table-tools"><div className="jibv2-search"><Search size={16}/><input value={searchTerm} onChange={(event) => setSearchTerm(event.target.value)} placeholder="ابحث برقم الطلب أو مصدر المنتج"/></div><span>{filteredOrders.length} سجل</span></div>
                    <div className="jibv2-table-scroll"><table className="jibv2-table"><thead><tr><th>رقم الطلب</th><th>مصدر المنتج</th><th>الإجمالي</th><th>الحالة</th><th>المندوب</th><th>ملاحظة</th></tr></thead>
                      <tbody>{filteredOrders.slice(0, activePanel === "orders" ? 100 : 8).map((order) => (
                        <tr key={order.id}><td className="jibv2-mono">#{String(order.id).slice(0,8).toUpperCase()}</td><td><b>{SOURCE_LABEL}: {order.store?.name || "مصدر غير مسجل"}</b></td><td>{money(order.total_mad)}</td><td><span className={"jibv2-status " + (ORDER_STATUS_LABELS[order.status] ? order.status : "legacy")}>{statusForV2(order.status)}</span></td><td>{order.courier_id ? String(order.courier_id).slice(0,8) : "لم يُسند بعد"}</td><td>{order.status === "awaiting_customer_decision" ? "قرار الزبون مطلوب" : ["accepted","assigned","picked_up"].includes(order.status) ? "يلزم ترحيل الحالة القديمة" : "—"}</td></tr>
                      ))}</tbody>
                    </table></div>
                    {filteredOrders.length === 0 && <div className="jibv2-empty"><ShoppingBag size={23}/><b>لا توجد طلبات في السجلات المعروضة</b><span>لن نضيف طلبات وهمية لأجل ملء لوحة التحكم.</span></div>}
                  </div>
                  <div className="jibv2-side-panels">
                    <RulesPanel compact/>
                    <div className="jibv2-glass-panel jibv2-mini-panel"><div className="jibv2-panel-title"><h2>منتجات استقطاب بهامش صفر</h2><span className="jibv2-neutral-pill">أقل من 10 DH</span></div><p>تعرض المنتجات بعد ربط لقطات السعر المرجعي والتحقق من المصدر والتاريخ والفرع.</p><div className="jibv2-panel-footer"><FileText size={16}/> جدول price_snapshots لم يُرحّل إلى قاعدة الإنتاج.</div></div>
                    <div className="jibv2-glass-panel jibv2-mini-panel"><div className="jibv2-panel-title"><h2>طلبات تحتاج قراراً</h2><span className="jibv2-alert-count">{awaiting.length}</span></div>{awaiting.length ? awaiting.map((order) => <div className="jibv2-decision-row" key={order.id}>طلب #{String(order.id).slice(0,8).toUpperCase()}<b>بانتظار قرار الزبون</b></div>) : <p>لا توجد حالياً طلبات مسجلة بهذه الحالة. لا يمكن تفعيل القرارات قبل ترحيل الخادم.</p>}</div>
                  </div>
                </section>
                <div className="jibv2-info-banner"><AlertTriangle size={18}/><p>هذه المعاينة لا تنفّذ الدفع أو التعديلات المالية. جداول v2.0 أُضيفت كملف ترحيل مقترح فقط ولم تُطبّق على قاعدة البيانات. يلزم إكمال RPCs واختبارات الخادم قبل تشغيل الطلبات.</p></div>
              </>
            )}
          </>
        )}
        <footer className="jibv2-dashboard-footer"><span>JIB v2.0</span><span>لا تُعرض أسعار المنتجات في هذه المعاينة قبل ربط مصدر وتاريخ رصد موثق لكل سعر.</span><span>{AVAILABILITY_COPY}</span></footer>
      </main>
    </div>
  );
}

function StatCard({ icon, label, value, note }) {
  return <motion.article className="jibv2-stat-card" whileHover={{ y: -3 }} transition={{ duration: 0.18 }}>
    <span className="jibv2-stat-icon">{icon}</span><small>{label}</small><strong>{value}</strong><p>{note}</p>
  </motion.article>;
}

function RulesPanel({ compact = false }) {
  return <section className="jibv2-glass-panel jibv2-rules-panel">
    <div className="jibv2-panel-title"><h2>قواعد صفر تواصل</h2><span className="jibv2-success-pill"><CheckCircle2 size={13}/> قرار معتمد</span></div>
    <ul>
      <li>المندوب يشتري كمستهلك عادي ويدفع في الكاشير.</li>
      <li>لا اتصال، لا واتساب، لا حجز مسبق، ولا زر تواصل مع الفرع.</li>
      <li>لا يُدفع الصنف قبل قرار الزبون عند تجاوز حد فرق السعر.</li>
      {!compact && <li>إثبات الشراء وصورة الفاتورة يحفظان داخل سجل خاص بالطلب.</li>}
    </ul>
  </section>;
}

function MarkupTable() {
  const rows = [
    { label: "أقل من 10.00 DH", addon: jibAddonForReference(9.99) },
    { label: "10.00 إلى أقل من 25.00 DH", addon: jibAddonForReference(10) },
    { label: "25.00 إلى أقل من 80.00 DH", addon: jibAddonForReference(25) },
    { label: "80.00 DH فأكثر", addon: jibAddonForReference(80) }
  ];
  return <div className="jibv2-markup-table">
    {rows.map((row) => <div key={row.label}><span>{row.label}</span><b>{row.addon.toFixed(2)} DH</b></div>)}
    <small>يُحسب الهامش على سعر الوحدة المرجعي. حدّ 10 و25 و80 يدخل في الشريحة الأعلى مباشرةً.</small>
  </div>;
}


function LegalDocumentModal({ type, onClose }) {
  const documents = {
    terms: {
      title: "ملخص شروط الاستخدام — مسودة",
      paragraphs: [
        "يعرض JIB اسم المنتج ومصدره وسعر JIB وتاريخ رصد السعر المرجعي والرسوم والإجمالي قبل تأكيد الطلب.",
        "يشتري المندوب مباشرة من نقطة البيع كمستهلك عادي. لا يتصل بالفرع هاتفياً أو عبر واتساب ولا يحجز مسبقاً.",
        "لا يُدفع ثمن أي صنف يتجاوز حدود فرق السعر المسموح قبل الحصول على قرار الزبون: قبول الفرق أو الاستبدال أو إلغاء الصنف."
      ]
    },
    privacy: {
      title: "ملخص الخصوصية — مسودة",
      paragraphs: [
        "تُستخدم بيانات الحساب والتواصل وموقع التسليم والطلب لإدارة الحساب وتنفيذ الطلب وإسناد المندوب وتقديم الدعم ومنع الاحتيال.",
        "يجب تحديد مزودي الاستضافة والخرائط والإشعارات وبلدان معالجة البيانات ومدد الاحتفاظ قبل الإطلاق.",
        "لا تعني هذه المعاينة أن تصاريح CNDP أو مراجعة نقل البيانات خارج المغرب قد اكتملت."
      ]
    },
    returns: {
      title: "ملخص الاسترجاع والعدول — مسودة",
      paragraphs: [
        "تخضع حقوق العدول والاسترجاع للقانون المغربي 31-08 والاستثناءات القانونية المنطبقة على طبيعة السلعة أو الخدمة.",
        "عند اختلاف سعر الكاشير، يوقف الصنف الذي يتجاوز حدود JIB إلى أن يختار الزبون الموافقة أو الاستبدال أو الإلغاء.",
        "يجب استكمال قناة تقديم الشكوى ووسيلة تنفيذ الرد أو الرصيد والآجال القانونية قبل نشر السياسة."
      ]
    }
  };
  const document = documents[type] || documents.terms;
  return (
    <div className="jibv2-legal-backdrop" role="presentation" onMouseDown={(event) => {
      if (event.target === event.currentTarget) onClose();
    }}>
      <section className="jibv2-legal-modal" role="dialog" aria-modal="true" aria-labelledby="jibv2-legal-title">
        <h2 id="jibv2-legal-title">{document.title}</h2>
        {document.paragraphs.map((paragraph, index) => <p key={index}>{paragraph}</p>)}
        <p className="jibv2-legal-warning">هذه خلاصة توضيحية وليست الصفحة القانونية الكاملة. النصوص الكاملة ما زالت مسودات تحتاج بيانات الشركة ومراجعة محامٍ مغربي وإجراءات CNDP اللازمة.</p>
        <div className="jibv2-legal-actions"><button type="button" onClick={onClose}>إغلاق</button></div>
      </section>
    </div>
  );
}
