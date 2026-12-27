import React, { useEffect, useState } from "react";
import { supabase } from "./lib/supabase.js";

export default function AdminMfaGate({onVerified}){
  const [mode,setMode]=useState("loading");
  const [factorId,setFactorId]=useState("");
  const [qrCode,setQrCode]=useState("");
  const [secret,setSecret]=useState("");
  const [code,setCode]=useState("");
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState("");

  useEffect(()=>{
    let active=true;
    async function prepare(){
      setMode("loading");
      try{
        const [aalResult,factorResult]=await Promise.all([
          supabase.auth.mfa.getAuthenticatorAssuranceLevel(),
          supabase.auth.mfa.listFactors()
        ]);
        if(aalResult.error)throw aalResult.error;
        if(factorResult.error)throw factorResult.error;
        if(aalResult.data?.currentLevel==="aal2"){
          if(active)onVerified?.();
          return;
        }
        const verified=(factorResult.data?.totp||[]).find(factor=>factor.status==="verified");
        if(verified){
          if(active){setFactorId(verified.id);setMode("verify");}
          return;
        }
        const enrolled=await supabase.auth.mfa.enroll({
          factorType:"totp",
          friendlyName:"JIB Manager"
        });
        if(enrolled.error)throw enrolled.error;
        if(active){
          setFactorId(enrolled.data.id);
          setQrCode(enrolled.data.totp?.qr_code||"");
          setSecret(enrolled.data.totp?.secret||"");
          setMode("enroll");
        }
      }catch(caught){
        if(active){setError(caught?.message||"تعذر بدء إعداد المصادقة الثنائية.");setMode("error");}
      }
    }
    prepare();
    return ()=>{active=false;};
  },[]);

  async function verify(event){
    event.preventDefault();
    if(!/^\\d{6}$/.test(code)){setError("أدخل الرمز المكوّن من 6 أرقام.");return;}
    if(!factorId)return;
    setBusy(true);setError("");
    try{
      const challenge=await supabase.auth.mfa.challenge({factorId});
      if(challenge.error)throw challenge.error;
      const result=await supabase.auth.mfa.verify({
        factorId,
        challengeId:challenge.data.id,
        code
      });
      if(result.error)throw result.error;
      const level=await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      if(level.error)throw level.error;
      if(level.data?.currentLevel!=="aal2")throw new Error("لم تصل الجلسة إلى مستوى AAL2 بعد. تحقق من الرمز وحاول مرة أخرى.");
      onVerified?.();
    }catch(caught){
      setError(caught?.message||"تعذر التحقق من الرمز.");
    }finally{setBusy(false);}
  }

  return <section className="admin-mfa-gate" aria-live="polite">
    <div className="admin-mfa-symbol">🔐</div>
    <h2>تأمين لوحة JIB Manager</h2>
    <p>قاعدة الاختبار تشترط المصادقة الثنائية AAL2 قبل أي قراءة إدارية أو تعديل. لا يمكن تجاوز هذا الشرط.</p>
    {mode==="loading"&&<p role="status">جارٍ فحص إعداد المصادقة…</p>}
    {mode==="error"&&<div className="admin-mfa-error" role="alert">{error}<button type="button" className="secondary" onClick={()=>window.location.reload()}>إعادة المحاولة</button></div>}
    {(mode==="enroll"||mode==="verify")&&<form onSubmit={verify} className="admin-mfa-form">
      {mode==="enroll"?<>
        <h3>الخطوة 1: أضف JIB إلى تطبيق المصادقة</h3>
        <p>افتح Google Authenticator أو Microsoft Authenticator أو تطبيق TOTP مماثلاً، ثم امسح رمز QR التالي.</p>
        {qrCode?<img className="admin-mfa-qr" src={qrCode} alt="رمز QR لإعداد المصادقة الثنائية"/>:<p className="admin-mfa-error">لم يصل رمز QR من خادم المصادقة.</p>}
        <label>المفتاح اليدوي عند تعذر المسح
          <code className="admin-mfa-secret">{secret||"—"}</code>
        </label>
        <h3>الخطوة 2: أدخل الرمز الذي يظهر في التطبيق</h3>
      </>:<>
        <h3>أكّد هويتك</h3>
        <p>أدخل الرمز الحالي من تطبيق المصادقة المرتبط بحساب المدير.</p>
      </>}
      <label>رمز المصادقة المكوّن من 6 أرقام
        <input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} value={code} onChange={event=>setCode(event.target.value.replace(/\\D/g,"").slice(0,6))} placeholder="000000" required/>
      </label>
      {error&&<div className="admin-mfa-error" role="alert">{error}</div>}
      <button className="primary" type="submit" disabled={busy||code.length!==6}>{busy?"جارٍ التحقق…":"تفعيل المصادقة وفتح اللوحة"}</button>
    </form>}
  </section>;
}
