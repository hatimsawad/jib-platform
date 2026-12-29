import React, { useEffect, useRef, useState } from "react";
import { supabase } from "./lib/supabase.js";

const CATEGORY_LABEL={all:"الكل",restaurant:"مطاعم",cafe:"مقاهي",grocery:"بقالة",bakery:"مخبزة",pharmacy:"صيدلية",retail:"متاجر",other:"أخرى"};
const STATUS_LABEL={pending:"قيد المراجعة",approved:"معتمد",rejected:"مرفوض",suspended:"موقوف",placed:"تم الطلب — بانتظار الإسناد",accepted:"قبله المتجر",assigned:"أُسند للمندوب",arrived_at_store:"وصل المندوب للفرع",shopping:"المندوب يشتري من المتجر",paid_at_cashier:"تم الدفع في الكاشير",en_route:"في الطريق",awaiting_customer_decision:"بانتظار قرارك",picked_up:"في الطريق",delivered:"تم التسليم",cancelled:"ملغى",refunded:"مسترجع"};
const money=(value)=>new Intl.NumberFormat("ar-MA",{style:"currency",currency:"MAD",maximumFractionDigits:2}).format(Number(value||0));
function EmptyState({title,body,action}){return <div className="empty-state"><span className="empty-icon">⌖</span><h3>{title}</h3><p>{body}</p>{action}</div>;}
function nextBranchOpeningLabel(branch){
  if(!branch)return "ساعات العمل غير محددة";
  if(branch.is_open_now)return "مفتوح الآن";
  if(branch.availability_override==="closed")return "مغلق مؤقتاً";
  const hours=branch.opening_hours||{};
  const tz=branch.timezone||"Africa/Casablanca";
  const dayMap={Mon:"mon",Tue:"tue",Wed:"wed",Thu:"thu",Fri:"fri",Sat:"sat",Sun:"sun"};
  const now=new Date();
  for(let offset=0;offset<8;offset++){
    const probe=new Date(now.getTime()+offset*86400000);
    const parts=Object.fromEntries(new Intl.DateTimeFormat("en-US",{timeZone:tz,weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"}).formatToParts(probe).map(part=>[part.type,part.value]));
    const key=dayMap[parts.weekday],schedule=hours[key];
    if(!schedule||schedule.closed)continue;
    const [openH,openM]=String(schedule.open||"").split(":").map(Number);
    if(!Number.isFinite(openH)||!Number.isFinite(openM))continue;
    const openMinutes=openH*60+openM,currentMinutes=Number(parts.hour)*60+Number(parts.minute);
    if(offset===0&&currentMinutes<openMinutes)return "يفتح اليوم "+String(schedule.open);
    if(offset>0)return "يفتح "+new Intl.DateTimeFormat("ar-MA",{timeZone:tz,weekday:"long"}).format(probe)+" "+String(schedule.open);
  }
  return "ساعات العمل غير محددة";
}

function CustomerHome({stores,homeProducts=[],category,setCategory,search,setSearch,openStore,session,accountReady,phone,setPhone,savePhone,busy,auth,requestLocation,locationReady,locationLabel,requestStore,orders,account,cartCount,cartOpen}){
  const categories=[["🍕","مطاعم","restaurant"],["🥤","مشروبات","cafe"],["🍰","حلويات","bakery"],["🛒","بقالة","grocery"],["▦","المزيد","all"]];
  const featured=homeProducts.filter(product=>! /TEST/i.test(String(product.name||"")));
  return <>
    {!session?
      <section className="customer-location-gate">
        <span className="customer-gate-icon">♙</span>
        <h2>مرحباً بك في JIB</h2>
        <p>سجّل الدخول أو أنشئ حسابك أولاً. بعد إضافة هاتفك وتحديد موقع التوصيل سنعرض لك أقرب المتاجر.</p>
        <button className="primary" onClick={auth}>تسجيل الدخول أو إنشاء حساب</button>
      </section>
      :!accountReady?
      <section className="customer-location-gate">
        <span className="customer-gate-icon">☎</span>
        <h2>أضف رقم هاتفك المغربي</h2>
        <p>أدخل رقم هاتف يبدأ بـ 06 أو 07 حتى نكمل إعداد حسابك قبل عرض المتاجر.</p>
        <form className="account-phone-form" onSubmit={savePhone}>
          <label>رقم الهاتف<input type="tel" inputMode="tel" value={phone} onChange={event=>setPhone(event.target.value)} placeholder="06 أو 07XXXXXXXX" required/></label>
          <button className="primary" disabled={busy}>حفظ رقم الهاتف والمتابعة</button>
        </form>
      </section>
      :!locationReady?
      <section className="customer-location-gate">
        <span className="customer-gate-icon">⌖</span>
        <h2>حدد موقع التوصيل</h2>
        <p>بعد تأكيد الهاتف، حدّد موقعك لعرض أقرب الفروع المؤهلة وحساب مسافة التوصيل.</p>
        <button className="primary" onClick={requestLocation}>{locationLabel||"تحديد موقعي"}</button>
      </section>
      :
      <>
        <section className="jib-home-hero">
          <img src="/jib-customer-hero-reference.png" alt="JIB — Jib وتكايس على jib، كل شيأ تحبه في مكان واحد" fetchPriority="high"/>
        </section>
        <div className="customer-tools reference-search-row">
          <label className="searchbar"><span>⌕</span><input value={search} onChange={event=>setSearch(event.target.value)} placeholder="ابحث عن متجر أو منتج..." aria-label="البحث عن المتاجر والمنتجات"/></label>
          <button className="filter-round" onClick={()=>setCategory("all")} aria-label="إظهار جميع الفئات">☷</button>
        </div>
        <section className="jib-home-section">
          <div className="jib-home-section-head"><div><small>تصفّح حسب اختيارك</small><h2>الأقسام</h2></div></div>
          <div className="reference-category-grid">{categories.map(([icon,label,id],index)=><button key={label} className={"reference-category "+(category===id?"active":"")} onClick={()=>setCategory(id)}><span>{icon}</span><b>{label}</b><small>{index===4?"قريباً":"حسب المتاح"}</small></button>)}</div>
        </section>
        <section className="jib-featured-section">
          <div className="jib-home-section-head"><div><small>من الكتالوج المعتمد فقط</small><h2>أفضل اختيارات JIB</h2></div><span>JIB</span></div>
          {featured.length?
            <div className="jib-product-rail">{featured.slice(0,8).map(product=><article className="jib-feature-product" key={product.id}>
              <div className="jib-feature-product-image">{product.image_url?<img src={product.image_url} alt={product.name} loading="lazy"/>:<span>🍽️</span>}</div>
              <strong>{product.name}</strong>
              <small>التوفر والسعر يُؤكَّدان عند الشراء المباشر من المتجر</small>
            </article>)}</div>
            :<div className="jib-catalog-empty"><span>✦</span><b>المنتجات المعتمدة ستظهر هنا</b><small>لا نعرض منتجات الاختبار أو الأسعار والصور غير الموثقة على أنها منتجات جاهزة للطلب.</small></div>}
        </section>
        <div className="reference-payment-strip">
          <div><span className="payment-icon">▣</span><div><b>الدفع بالبطاقة</b><small>يفتح لاحقاً</small></div></div>
          <i></i>
          <div className="payment-cod-active"><span className="payment-icon">♧</span><div><b>الدفع عند الاستلام</b><small>COD — حسب جاهزية الفرع والرسوم</small></div></div>
        </div>
        <section className="reference-stores-section">
          <div className="jib-home-section-head"><div><small>مرتبة حسب أقرب فرع مؤهل</small><h2>المتاجر القريبة منك</h2><p>{stores.filter(store=>store.catalog_only).length} علامة في الدليل · {stores.filter(store=>store.catalog_only).reduce((sum,store)=>sum+Number(store.branch_count??store.approvedOpenBranches?.length??0),0)} فرع مسجل · {stores.filter(store=>store.catalog_only).reduce((sum,store)=>sum+Number(store.product_count??0),0)} منتج في الكتالوج</p></div></div>
          {stores.length===0?<EmptyState title="لا توجد فروع مؤهلة قريبة حالياً" body="بيانات الكتالوج موجودة في مرحلة المراجعة، لكننا لا نعرض فرعاً قبل التحقق من موقعه وسعره وتوفر منتجاته. لن نعرض بيانات اختبار على أنها متاجر حقيقية."/>:
            <div className="store-grid">{stores.map(store=><button className="store-card" key={store.id} onClick={()=>openStore(store)}>
              <div className="store-art store-product-art">
                {store.productPreviews?.length>0?
                  <div className="store-art-products">{store.productPreviews.map(product=><div className="store-art-product" key={product.id}>{product.image_url?<img src={product.image_url} alt={product.name} loading="lazy" onError={event=>{event.currentTarget.style.display="none";}}/>:<span>🍽️</span>}</div>)}</div>
                  :store.logo_url?<img src={store.logo_url} alt={store.name}/>:<span className="store-monogram">{store.name.slice(0,1)}</span>}
                <span className="store-art-name">{store.name}</span>
              </div>
              <div className="store-meta">
                <strong>{store.name}</strong>
                <small>{CATEGORY_LABEL[store.category]||store.category||"متجر"} · {store.catalog_only
                  ? Number(store.branch_count??store.approvedOpenBranches?.length??0)+" فرع · "+Number(store.product_count??0)+" منتج"
                  : "فرع تشغيلي"}</small>
                <span>{store.nearestBranch?.distanceKm!=null && Number.isFinite(Number(store.nearestBranch.distanceKm))
                  ? Number(store.nearestBranch.distanceKm).toFixed(1)+" كم · موقع بإحداثيات مؤكدة ←"
                  : "المسافة غير مؤكدة · اختر الفرع داخل المتجر ←"}</span>
              </div>
            </button>)}</div>}
        </section>
      </>
    }
    {session&&<div className="merchant-cta"><div><b>هل تملك متجراً؟</b><p>انضم إلى شبكة JIB للتجار.</p></div><button className="primary" onClick={requestStore}>بوابة التاجر</button></div>}
    <nav className="reference-bottom-nav" aria-label="التنقل الرئيسي">
      <button className="active" onClick={()=>{setCategory("all");window.scrollTo({top:0,behavior:"smooth"});}}><span>⌂</span><b>الرئيسية</b></button>
      <button onClick={()=>document.querySelector(".jib-featured-section")?.scrollIntoView({behavior:"smooth"})}><span>✦</span><b>العروض</b></button>
      <button onClick={()=>document.querySelector(".reference-category-grid")?.scrollIntoView({behavior:"smooth"})}><span>▦</span><b>الفئات</b></button>
      <button onClick={cartOpen}><span>🛒</span><b>السلة {cartCount>0?"("+cartCount+")":""}</b></button>
      <button onClick={account||auth}><span>♙</span><b>حسابي</b></button>
    </nav>
  </>;
}
function AccountScreen({profile,phone,setPhone,savePhone,signOut,busy,back}){
  const [factors,setFactors]=useState([]);
  const [factorId,setFactorId]=useState("");
  const [qrCode,setQrCode]=useState("");
  const [secret,setSecret]=useState("");
  const [mfaCode,setMfaCode]=useState("");
  const [adminToken,setAdminToken]=useState("");
  const [mfaBusy,setMfaBusy]=useState(false);
  const [adminClaimBusy,setAdminClaimBusy]=useState(false);
  const verified=factors.some(factor=>factor.status==="verified");
  const unfinished=factors.find(factor=>factor.status!=="verified");
  async function refreshFactors(){
    const {data,error}=await supabase.auth.mfa.listFactors();
    if(!error)setFactors(data?.totp||data?.all||[]);
  }
  useEffect(()=>{refreshFactors();},[]);
  async function beginMfa(){
    setMfaBusy(true);
    try{
      if(unfinished?.id){
        const {error}=await supabase.auth.mfa.unenroll({factorId:unfinished.id});
        if(error)throw error;
      }
      const {data,error}=await supabase.auth.mfa.enroll({factorType:"totp",friendlyName:"JIB Manager"});
      if(error)throw error;
      setFactorId(data.id);
      setQrCode(data.totp.qr_code);
      setSecret(data.totp.secret);
      setMfaCode("");
      await refreshFactors();
    }catch(error){alert(error.message||"تعذر بدء إعداد المصادقة الثنائية.");}
    finally{setMfaBusy(false);}
  }
  async function claimAdminAccess(){
    if(!/^[0-9a-f]{32}$/.test(adminToken.trim())){alert("أدخل رمز التفعيل المكوّن من 32 حرفاً/رقماً.");return;}
    setAdminClaimBusy(true);
    try{
      const {error}=await supabase.rpc("claim_admin_bootstrap",{p_token:adminToken.trim()});
      if(error)throw error;
      setAdminToken("");
      await supabase.auth.refreshSession();
      alert("تم تفعيل حساب المدير في بيئة jib-test. أعد فتح لوحة /manager.");
    }catch(error){alert(error.message||"تعذر تفعيل صلاحية المدير.");}
    finally{setAdminClaimBusy(false);}
  }
  async function verifyMfa(event){
    event.preventDefault();
    if(!factorId||!/^[0-9]{6}$/.test(mfaCode.trim()))return;
    setMfaBusy(true);
    try{
      const challenge=await supabase.auth.mfa.challenge({factorId});
      if(challenge.error)throw challenge.error;
      const verifiedResult=await supabase.auth.mfa.verify({factorId,challengeId:challenge.data.id,code:mfaCode.trim()});
      if(verifiedResult.error)throw verifiedResult.error;
      setQrCode("");setSecret("");setFactorId("");setMfaCode("");
      await supabase.auth.refreshSession();
      await refreshFactors();
      alert("تم تفعيل المصادقة الثنائية. أصبح حساب المدير مؤهلاً للتحقق بمستوى AAL2.");
    }catch(error){alert(error.message||"رمز التحقق غير صحيح أو انتهت صلاحيته.");}
    finally{setMfaBusy(false);}
  }
  return <section className="customer-account-screen">
    <button className="back-button" onClick={back}>→ العودة</button>
    <div className="account-avatar">♙</div>
    <h2>حسابي</h2>
    <p>{profile?.full_name||"حساب JIB"}</p>
    <div className="account-detail"><small>رقم الهاتف</small><b>{profile?.phone||"غير مسجل"}</b></div>
    <form className="account-phone-form" onSubmit={savePhone}>
      <label>تحديث رقم الهاتف<input type="tel" value={phone} onChange={event=>setPhone(event.target.value)} placeholder="+212 6XX XXX XXX" required/></label>
      <button className="primary" disabled={busy}>حفظ رقم الهاتف</button>
    </form>
    <section className="account-mfa-card">
      <h3>المصادقة الثنائية لحساب المدير</h3>
      {verified?<p className="mfa-verified">المصادقة الثنائية مفعّلة على هذا الحساب.</p>:
        <>
          <p>يلزم تطبيق Authenticator مجاني لتأمين صلاحية المدير. امسح رمز QR أو أدخل المفتاح اليدوي ثم أدخل الرمز المكوّن من 6 أرقام.</p>
          {!qrCode?<button type="button" className="secondary" disabled={mfaBusy} onClick={beginMfa}>{unfinished?"إعادة بدء إعداد المصادقة":"إعداد المصادقة الثنائية"}</button>:
            <>
              <img className="mfa-qr" src={qrCode} alt="رمز إعداد المصادقة الثنائية"/>
              <small>المفتاح اليدوي</small>
              <code className="mfa-secret">{secret}</code>
              <button type="button" className="secondary" onClick={()=>navigator.clipboard?.writeText(secret)}>نسخ المفتاح</button>
              <form onSubmit={verifyMfa}>
                <label>رمز التطبيق<input inputMode="numeric" autoComplete="one-time-code" maxLength={6} value={mfaCode} onChange={event=>setMfaCode(event.target.value.replace(/\D/g,""))} placeholder="000000"/></label>
                <button className="primary" disabled={mfaBusy||mfaCode.length!==6}>تحقق وفعّل MFA</button>
              </form>
            </>}
        </>}
    </section>
    <section className="account-mfa-card">
      <h3>تفعيل صلاحية مدير JIB للاختبار</h3>
      <p>هذه الخطوة متاحة لأول حساب فقط، وتتطلب تفعيل MFA أولاً. رمز التفعيل لا يُستخدم إلا مرة واحدة وينتهي بعد 7 أيام.</p>
      <label>رمز التفعيل<input type="password" autoComplete="off" value={adminToken} onChange={event=>setAdminToken(event.target.value.toLowerCase())} placeholder="32 حرفاً/رقماً"/></label>
      <button type="button" className="primary" disabled={adminClaimBusy||!verified||adminToken.length!==32} onClick={claimAdminAccess}>تفعيل صلاحية المدير</button>
      {!verified&&<small>فعّل المصادقة الثنائية أولاً، ثم أدخل رمز التفعيل.</small>}
    </section>
    <button className="danger" onClick={signOut} disabled={busy||mfaBusy}>تسجيل الخروج</button>
  </section>;
}

function LocationPicker({initialLocation,initialLabel,getCurrentLocation,onClose,onConfirm,busy}){
  const mapElementRef=useRef(null);
  const mapInstanceRef=useRef(null);
  const markerRef=useRef(null);
  const [pin,setPin]=useState(initialLocation||null);
  const [label,setLabel]=useState(initialLabel||"");
  const [hasPicked,setHasPicked]=useState(Boolean(initialLocation));
  const [mapError,setMapError]=useState("");
  const [locating,setLocating]=useState(false);

  useEffect(()=>{
    let cancelled=false;
    let map=null;
    let leaflet=null;
    const start=async()=>{
      try{
        const [leafletModule]=await Promise.all([
          import("leaflet"),
          import("leaflet/dist/leaflet.css")
        ]);
        if(cancelled||!mapElementRef.current)return;
        leaflet=leafletModule.default||leafletModule;
        const startLat=Number(initialLocation?.latitude??34.0209);
        const startLng=Number(initialLocation?.longitude??-6.8416);
        map=leaflet.map(mapElementRef.current,{zoomControl:true,scrollWheelZoom:true})
          .setView([startLat,startLng],initialLocation?15:12);
        leaflet.tileLayer("https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png",{
          maxZoom:19,
          attribution:'&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">OpenStreetMap</a> contributors'
        }).addTo(map);
        const icon=leaflet.divIcon({
          className:"jib-location-pin",
          html:'<span class="jib-location-pin-core"></span>',
          iconSize:[30,38],
          iconAnchor:[15,34]
        });
        markerRef.current=leaflet.marker([startLat,startLng],{icon,draggable:true}).addTo(map);
        markerRef.current.on("dragend",()=>{
          const point=markerRef.current.getLatLng();
          setPin({latitude:point.lat,longitude:point.lng});
          setHasPicked(true);
        });
        map.on("click",event=>{
          markerRef.current.setLatLng(event.latlng);
          setPin({latitude:event.latlng.lat,longitude:event.latlng.lng});
          setHasPicked(true);
        });
        mapInstanceRef.current=map;
        window.setTimeout(()=>map?.invalidateSize(),100);
      }catch(_error){
        if(!cancelled)setMapError("تعذر تحميل خريطة OpenStreetMap. تحقق من الاتصال ثم أعد فتح النافذة.");
      }
    };
    start();
    return ()=>{
      cancelled=true;
      if(map){map.off();map.remove();}
      mapInstanceRef.current=null;
      markerRef.current=null;
    };
  },[initialLocation?.latitude,initialLocation?.longitude]);

  async function useCurrentLocation(){
    setLocating(true);
    try{
      const current=await getCurrentLocation();
      setPin(current);
      setHasPicked(true);
      if(markerRef.current)markerRef.current.setLatLng([current.latitude,current.longitude]);
      mapInstanceRef.current?.flyTo([current.latitude,current.longitude],16);
      if(!label.trim())setLabel("موقعي الحالي");
      setMapError("");
    }catch(error){
      setMapError(error?.message||"تعذر تحديد موقعك. اسمح بإذن الموقع أو حرّك الدبوس يدوياً.");
    }finally{setLocating(false);}
  }

  return <div className="location-picker-backdrop" onMouseDown={event=>{if(event.target===event.currentTarget&&!busy)onClose();}}>
    <section className="location-picker-sheet" role="dialog" aria-modal="true" aria-label="اختيار موقع التوصيل">
      <div className="location-picker-heading">
        <div><span className="eyebrow">JIB · موقع التوصيل</span><h2>إلى أين نوصّل طلبك؟</h2></div>
        <button type="button" className="icon-button" disabled={busy} onClick={onClose} aria-label="إغلاق">×</button>
      </div>
      <p className="location-picker-reason">نحتاج موقعك لنرتّب المتاجر حسب أقرب فرع مفتوح، ونحسب مسافة التوصيل وأجرة المندوب بدقة. لا نعرض متجراً قبل تحديد موقعك.</p>
      <label className="location-label-field">الحي أو المنطقة
        <input value={label} onChange={event=>setLabel(event.target.value)} placeholder="مثلاً: أكدال، حي الرياض، العرفان…" maxLength={100}/>
      </label>
      <div className="location-picker-map" ref={mapElementRef} aria-label="خريطة OpenStreetMap لاختيار دبوس موقع التوصيل"/>
      <div className="location-picker-map-help">حرّك الدبوس الأحمر أو اضغط على الخريطة لتحديد مكانك. الخريطة من OpenStreetMap.</div>
      {pin&&<div className="location-coordinates" dir="ltr">{Number(pin.latitude).toFixed(5)}, {Number(pin.longitude).toFixed(5)}</div>}
      {mapError&&<p className="warning-box" role="status">{mapError}</p>}
      <div className="location-picker-actions">
        <button type="button" className="secondary" disabled={locating||busy} onClick={useCurrentLocation}>{locating?"جارٍ تحديد الموقع…":"استخدم موقعي الحالي"}</button>
        <button type="button" className="primary" disabled={!hasPicked||label.trim().length<2||busy||locating} onClick={()=>onConfirm(pin,label.trim())}>{busy?"جارٍ تحديث الفروع…":"اعتماد موقع التوصيل"}</button>
      </div>
      <small className="location-picker-attribution">© OpenStreetMap contributors · <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noopener noreferrer">حقوق واستخدام الخريطة</a></small>
    </section>
  </div>;
}

function StoreScreen({store,preferredBranchId,branches,products,cart,add,edit,remove,clearCart,address,setAddress,total,deliverySettings,submit,repriceCart,busy,back}){
  const [branchId,setBranchId]=useState(preferredBranchId||"");
  const lastPreferredBranchId=useRef(preferredBranchId||"");
  useEffect(()=>{
    if(!preferredBranchId)return;
    if(store.catalog_only){
      lastPreferredBranchId.current=preferredBranchId;
      setBranchId(preferredBranchId);
      return;
    }
    let active=true;
    const refresh=async()=>{
      const previous=lastPreferredBranchId.current;
      const cartNeedsReprice=cart.some(item=>item.branch_id!==preferredBranchId);
      const branchChanged=Boolean(previous&&previous!==preferredBranchId);
      const ok=(branchChanged||cartNeedsReprice)?await repriceCart?.(preferredBranchId,cart):true;
      if(active&&ok!==false){lastPreferredBranchId.current=preferredBranchId;setBranchId(preferredBranchId);}
    };
    refresh();
    return ()=>{active=false;};
  },[preferredBranchId,store.catalog_only]);
  const [activeCategory,setActiveCategory]=useState("الكل");
  const [productSearch,setProductSearch]=useState("");
  const openBranches=branches.filter(b=>b.is_open_now||b.is_open);
  const nearestBranch=branches.find(b=>b.id===preferredBranchId)||store.nearestBranch||branches[0]||null;
  const activeBranch=store.catalog_only
    ? branches.find(b=>b.id===branchId)||nearestBranch
    : openBranches.find(b=>b.id===branchId)||openBranches[0]||nearestBranch;
  const branchChoices=store.catalog_only?branches:openBranches;
  const categoryOrder=["الأكثر طلباً","Offres exclusives","Nouveautés","Menus","Burgers & Wraps","Happy Meal","P'tites Faims","À Partager","Glaces & Desserts","Frites","Boissons","Salades"];
  const importedCategories=store.catalog_only?[...new Set(products.map(product=>product.category).filter(Boolean))]:[];
  const availableCategories=store.catalog_only?importedCategories:categoryOrder.filter(name=>name==="الأكثر طلباً" ? products.length>0 : products.some(p=>p.category===name));
  const visibleProducts=products.filter(product=>{
    const matchesCategory=activeCategory==="الكل" || (activeCategory==="الأكثر طلباً"
      ? /big mac|big tasty|mccrispy|mcnuggets|menu duo/i.test(product.name)
      : product.category===activeCategory);
    const term=productSearch.trim().toLocaleLowerCase();
    const matchesSearch=!term || product.name.toLocaleLowerCase().includes(term) || String(product.description||"").toLocaleLowerCase().includes(term);
    return matchesCategory&&matchesSearch;
  });
  const hasPendingPrice=cart.some(item=>item.price_mad==null);
  const quantityFor=(id)=>cart.find(item=>item.id===id)?.quantity||0;
  return <>
    <button className="back-button" onClick={back}>→ العودة للمتاجر</button>
    <div className="glovo-store-hero">
      <div className="glovo-store-logo" aria-hidden="true">{String(store.name||"J").trim().slice(0,1).toUpperCase()}</div>
      <div className="glovo-store-title"><h2>{store.name}</h2><p>{CATEGORY_LABEL[store.category]||"متجر"} · {store.city} · الطلب المباشر عبر JIB</p><span className="approved-tag">{store.catalog_only?"دليل المتجر · طلب شراء مبدئي":"فرع تشغيلي معتمد"}</span></div>
    </div>
    <div className="store-purchase-tools">
      <label className="searchbar"><span>⌕</span><input value={productSearch} onChange={e=>setProductSearch(e.target.value)} placeholder="ابحث عن منتج داخل المتجر…" aria-label="البحث عن منتج"/></label>
      <span className="store-product-count">{products.length} منتج</span>
    </div>
    <nav className="glovo-category-nav" aria-label="تصنيفات المنتجات">
      {["الكل",...availableCategories].map(name=><button key={name} className={activeCategory===name?"glovo-category active":"glovo-category"} onClick={()=>setActiveCategory(name)}>{name}</button>)}
    </nav>
    {activeCategory==="الكل"&&products.length>0&&<div className="section-title"><div><h3>الأكثر طلباً</h3><p>منتجات من كتالوج المتجر</p></div></div>}
    {visibleProducts.length===0?<EmptyState title="لا توجد منتجات في هذا القسم" body="جرّب تصنيفاً آخر أو غيّر كلمات البحث."/>:
      <div className="glovo-product-grid">{visibleProducts.map(product=>{
        const quantity=quantityFor(product.id);
        const branchOverride=(product.branch_price_overrides||[]).find(price=>price.branch_id===activeBranch?.id&&price.verification_status==="verified");
        const brandTemplate=(product.product_price_templates||[])
          .filter(price=>price.verification_status==="verified")
          .sort((a,b)=>new Date(b.updated_at||0)-new Date(a.updated_at||0))[0];
        const snapshot=(product.price_snapshots||[])
          .filter(price=>price.branch_id===activeBranch?.id&&price.verification_status==="verified"&&price.price_kind==="exact")
          .sort((a,b)=>new Date(b.observed_at)-new Date(a.observed_at))[0];
        const selectedPrice=branchOverride||brandTemplate||snapshot;
        const isImported=product.source_type==="catalog_import";
        const verifiedPrice=isImported
          ?(product.price_mad==null?null:Number(product.price_mad))
          :(selectedPrice?Number(selectedPrice.reference_price_mad)+Number(selectedPrice.jib_addon_mad):null);
        const priceSourceLabel=isImported?"سعر JIB المسجل":(branchOverride?"سعر خاص بهذا الفرع":brandTemplate?"سعر العلامة (يرثه الفرع)":"سعر الفرع المؤكد");
        const activeOptionGroups=(product.product_option_groups||[]).filter(group=>group.is_active);
        const changesStartingPrice=activeOptionGroups.some(group=>(group.product_options||[]).some(option=>option.is_active&&Number(option.price_delta_mad)>0));
        return <article className="glovo-product-card" key={product.id}>
          <div className="glovo-product-photo">{product.image_url?<img src={product.image_url} alt={product.name} loading="lazy" onError={event=>{event.currentTarget.style.display="none";}}/>:<span>{product.name.slice(0,1)}</span>}</div>
          <div className="glovo-product-copy"><b>{product.name}</b>{product.description&&<small>{product.description}</small>}<span className={"customizable-badge "+(!activeOptionGroups.length?"customizable-badge-pending":"")}>{isImported?"متاح لإرسال طلب شراء":activeOptionGroups.length?"قابل للتخصيص":"التخصيصات قيد الإعداد"}</span><small className={verifiedPrice!==null?"availability-live":"availability-confirm"}>{verifiedPrice!==null?priceSourceLabel:(isImported?"السعر يؤكد قبل المبلغ النهائي":"السعر غير مؤكد لهذا الفرع")}</small>
            <div className="glovo-product-buy"><strong>{verifiedPrice===null?"يؤكد السعر":(changesStartingPrice?"ابتداءً من ":"")+money(verifiedPrice)}</strong>
              {quantity===0?<button className="glovo-add" disabled={!isImported&&(verifiedPrice===null||activeOptionGroups.length===0)} onClick={()=>add({...product,price_mad:verifiedPrice,branch_id:activeBranch?.id,option_ids:[]})} aria-label={"إضافة "+product.name+" إلى السلة"}>+</button>:
                <div className="glovo-quantity"><button onClick={()=>remove(product.id,-1)} aria-label="نقص الكمية">−</button><b>{quantity}</b><button onClick={()=>remove(product.id,1)} aria-label="زيادة الكمية">+</button></div>}
            </div>
            <small className="availability-confirm">{isImported?"يمكن إضافته إلى طلب الشراء؛ تؤكد JIB السعر والفرع قبل اعتماد المبلغ النهائي.":activeOptionGroups.length?"اختر كل المجموعات قبل إضافة المنتج.":"التخصيصات قيد الإعداد؛ لا يمكن طلب المنتج حالياً."}</small>
          </div>
        </article>;
      })}</div>}
    <section className="glovo-cart-panel">
      <div className="glovo-cart-heading"><div><h3>سلة الطلب</h3><p>{cart.reduce((sum,item)=>sum+item.quantity,0)} عنصر · {store.name}</p></div><span className="cart-bag-icon">▣</span></div>
      {cart.length===0?<p className="muted-note">أضف المنتجات التي تريدها، وستظهر هنا مع إمكانية تعديل الكمية.</p>:<>
        <div className="cart-actions"><button className="danger" onClick={clearCart}>إفراغ السلة</button></div>
        {cart.map(item=><div className="glovo-cart-line" key={item.id}>
          <div className="glovo-cart-item"><b>{item.name}</b><small>{item.price_mad==null?"السعر بانتظار التأكيد":money(item.price_mad)+" للوحدة"}</small>{(item.option_names||[]).length>0&&<small>الاختيارات: {item.option_names.join("، ")}</small>}{item.note&&<small>ملاحظة: {item.note}</small>}{item.source_type==="catalog_import"?<small>يؤكد السعر والتخصيص عند مراجعة الطلب</small>:<button type="button" className="text-action" onClick={()=>edit(item)}>تعديل الخيارات</button>}</div>
          <div className="glovo-quantity"><button onClick={()=>remove(item.id,-1)} aria-label="نقص الكمية">−</button><b>{item.quantity}</b><button onClick={()=>remove(item.id,1)} aria-label="زيادة الكمية">+</button></div>
          <strong>{item.price_mad==null?"—":money(item.price_mad*item.quantity)}</strong>
        </div>)}
      </>}
      <div className="cart-total"><span>{hasPendingPrice?"المجموع المعروف مؤقتاً":"مجموع المنتجات"}</span><b>{money(total)}</b></div>
      {hasPendingPrice&&<p className="muted-note">يوجد منتج بلا سعر رقمي مسجل؛ لا نضع سعراً تقديرياً، ويظل الإجمالي غير نهائي حتى تأكيد JIB.</p>}
      <div className="cart-total"><span>رسوم التوصيل</span><b>{deliverySettings?.delivery_fee_enabled?money(deliverySettings.customer_delivery_fee_mad):"تُحدد قبل اعتماد الطلب النهائي"}</b></div>
      <div className="cart-total total-due"><span>الإجمالي عند الاستلام</span><b>{hasPendingPrice||!deliverySettings?.delivery_fee_enabled?"يؤكد بعد المراجعة":money(total+Number(deliverySettings.customer_delivery_fee_mad))}</b></div>
      <label className="address-label">عنوان التوصيل<textarea value={address} onChange={e=>setAddress(e.target.value)} placeholder="الحي، الشارع، رقم المنزل، أقرب معلم…" rows="2"/></label>
      <div className="checkout-branch">
        <b>فرع الشراء</b>
        {store.catalog_only
          ?<><label className="nearest-branch-picker">الفرع المطلوب<select value={branchId} onChange={event=>{lastPreferredBranchId.current=event.target.value;setBranchId(event.target.value);}}><option value="">تحديد الفرع لاحقاً مع JIB</option>{branchChoices.map(branch=><option key={branch.id} value={branch.id}>{branch.name||"فرع مسجل"} · {branch.city||"المدينة غير محددة"}{branch.address?" · "+branch.address:""}</option>)}</select></label><p className="muted-note">{activeBranch?.name?("الفرع المختار: "+activeBranch.name):"لم يتم اختيار فرع محدد."} لا نعرض حالة الفتح أو المسافة إلا عند توفر بيانات موثقة. يؤكد فريق JIB الفرع قبل اعتماد الطلب.</p></>
          :openBranches.length===0?<p className="muted-note">أقرب فرع منشور مغلق الآن ({nearestBranch?.name||"—"}). {nextBranchOpeningLabel(nearestBranch)}. يمكنك مراجعة المنتجات، لكن تأكيد الطلب يتاح عند فتح الفرع.</p>:<><label className="nearest-branch-picker">فرع الشراء<select value={activeBranch?.id||""} onChange={async event=>{const next=event.target.value;if(next===branchId)return;const ok=await repriceCart?.(next,cart);if(ok!==false){lastPreferredBranchId.current=next;setBranchId(next);}}}>{openBranches.map(branch=><option key={branch.id} value={branch.id}>{branch.name} · {branch.address||branch.city}</option>)}</select></label><p>الفرع القريب المفتوح: <strong>{activeBranch?.name||"—"}</strong>. يشتري المندوب منه مباشرة.</p><small className="muted-note">عند تغيير الفرع يعاد تسعير عناصر السلة من أسعار الفرع المؤكدة.</small></>}
      </div>
      <p className="muted-note">الدفع نقداً عند الاستلام. سيُطلب إذن الموقع عند التأكيد لتحديد عنوان التوصيل.</p>
      {!store.catalog_only&&(<p className="minimum-order-note">{total<69?`باقي ${money(69-total)} للوصول إلى الحد الأدنى 69 DH.`:"تم بلوغ الحد الأدنى للطلب (69 DH)."}</p>)}

      <button className="primary full" disabled={busy||!cart.length||address.trim().length<8||(!store.catalog_only&&(total<69||!activeBranch||!(activeBranch.is_open_now||activeBranch.is_open)||!deliverySettings?.delivery_fee_enabled))} onClick={()=>submit(activeBranch?.id||null)}>{busy?"جارٍ إرسال الطلب…":store.catalog_only?"إرسال طلب الشراء للتأكيد":"تأكيد الطلب — الدفع نقداً عند الاستلام"}</button>
    </section>
  </>;
}
function ProductOptionsModal({product,initialOptionIds=[],initialNote="",onClose,onAdd}){
  const groups=(product.product_option_groups||[])
    .filter(group=>group.is_active)
    .sort((a,b)=>Number(a.display_order||0)-Number(b.display_order||0));
  const [selected,setSelected]=useState(()=>{
    const initial={};
    for(const group of groups){
      initial[group.id]=(group.product_options||[])
        .filter(option=>initialOptionIds.includes(option.id))
        .map(option=>option.id);
    }
    return initial;
  });
  const [note,setNote]=useState(initialNote||"");
  const selectedIds=groups.flatMap(group=>selected[group.id]||[]);
  const selectedOptions=groups.flatMap(group=>(group.product_options||[])
    .filter(option=>selected[group.id]?.includes(option.id))
    .map(option=>({group,option})));
  const customizationTotal=selectedOptions.reduce((sum,item)=>sum+Number(item.option.price_delta_mad||0),0);
  const valid=groups.length>0&&groups.every(group=>{
    const count=(selected[group.id]||[]).length;
    const min=Math.max(Number(group.min_select||0),group.is_required?1:0);
    const max=group.selection_type==="single"?1:Math.max(1,Number(group.max_select||1));
    const activeCount=(group.product_options||[]).filter(option=>option.is_active).length;
    return count>=min&&count<=Math.min(max,activeCount);
  });
  function toggle(group,option){
    setSelected(current=>{
      const values=current[group.id]||[];
      const single=group.selection_type==="single"||Number(group.max_select||1)===1;
      if(single){
        return {...current,[group.id]:values.includes(option.id)?[]:[option.id]};
      }
      if(values.includes(option.id)){
        return {...current,[group.id]:values.filter(id=>id!==option.id)};
      }
      if(values.length>=Number(group.max_select||1))return current;
      return {...current,[group.id]:[...values,option.id]};
    });
  }
  return <div className="modal-backdrop product-options-backdrop" onMouseDown={event=>{if(event.target===event.currentTarget)onClose();}}>
    <section className="modal product-options-modal" role="dialog" aria-modal="true" aria-label={"تخصيص "+product.name}>
      <div className="row-between"><div><h2>تخصيص المنتج</h2><p>{product.name}</p></div><button type="button" className="icon-button" onClick={onClose} aria-label="إغلاق">×</button></div>
      {groups.length===0?<p className="muted-note">لم تُعتمد تخصيصات هذا المنتج بعد. يبقى غير قابل للطلب حتى تكتمل مجموعاته وخياراته.</p>:groups.map(group=>{
        const options=(group.product_options||[]).filter(option=>option.is_active)
          .sort((a,b)=>Number(a.display_order||0)-Number(b.display_order||0));
        const min=Math.max(Number(group.min_select||0),group.is_required?1:0);
        const max=group.selection_type==="single"?1:Math.max(1,Number(group.max_select||1));
        const selectedCount=(selected[group.id]||[]).length;
        return <fieldset className="product-option-group" key={group.id}>
          <legend>{group.title} {group.is_required&&<span className="required-label">إجباري</span>}</legend>
          <small>اختر {min===max?(min===1?"خياراً واحداً":min+" خيارات"):"من "+min+" إلى "+max+" خيارات"}</small>
          {selectedCount<min&&<small className="option-group-missing" role="status">ينقصك {min-selectedCount} {min-selectedCount===1?"اختيار إجباري":"اختيارات إجبارية"} لإكمال هذه المجموعة.</small>}
          {options.length===0?<p className="muted-note">لا توجد خيارات نشطة.</p>:options.map(option=>{
            const checked=(selected[group.id]||[]).includes(option.id);
            const single=group.selection_type==="single"||max===1;
            const atLimit=(selected[group.id]||[]).length>=max;
            return <label className="product-option-row" key={option.id}>
              <input type={single?"radio":"checkbox"} name={"option-"+group.id} checked={checked} disabled={!checked&&!single&&atLimit} onChange={()=>toggle(group,option)}/>
              <span>{option.name}</span>
              <strong>{Number(option.price_delta_mad)>0?"+"+money(option.price_delta_mad):"بدون زيادة"}</strong>
            </label>;
          })}
        </fieldset>;
      })}
      <label className="product-note-field">ملاحظة للمحل (اختيارية)
        <textarea value={note} onChange={event=>setNote(event.target.value.slice(0,300))} maxLength={300} rows={3} placeholder="مثلاً: بدون بصل، الصلصة على الجانب…"/>
      </label>
      {!valid&&<p className="muted-note" role="status">أكمل الاختيارات الإجبارية وحدود كل مجموعة لإضافة المنتج.</p>}
      <div className="product-options-total"><span>السعر بعد الاختيارات</span><strong>{money(Number(product.price_mad)+customizationTotal)}</strong></div>
      <div className="modal-actions"><button type="button" className="secondary" onClick={onClose}>إلغاء</button><button type="button" className="primary" disabled={!valid} onClick={()=>onAdd(selectedIds,selectedOptions.map(item=>item.option.name),customizationTotal,note)}>أضف · {money(Number(product.price_mad)+customizationTotal)}</button></div>
    </section>
  </div>;
}

function OrdersScreen({orders,cancel,decide}){
  const [replacementLists,setReplacementLists]=useState({});
  const [replacementSelection,setReplacementSelection]=useState({});
  useEffect(()=>{
    let active=true;
    const pending=(orders||[]).filter(order=>(order.order_adjustments||[]).some(a=>a.customer_decision==="pending"));
    Promise.all(pending.map(async order=>{
      const {data,error}=await supabase.from("products").select("id,name,price_mad")
        .eq("store_id",order.store_id).eq("status","approved").eq("is_available",true)
        .order("name").limit(40);
      return [order.id,error?[]:(data||[])];
    })).then(rows=>{if(active)setReplacementLists(Object.fromEntries(rows));});
    return ()=>{active=false;};
  },[orders]);
  if(!orders.length)return <EmptyState title="لا توجد طلبات بعد" body="ستظهر هنا الطلبات التي أرسلتها من حسابك."/>;
  return <><div className="section-title"><div><h2>طلباتي</h2><p>تُحدّث الحالة تلقائياً كل 15 ثانية</p></div></div><div className="order-list">{orders.map(order=><article className="order-card" key={order.id}>
    <div className="row-between"><b>طلب #{order.id.slice(0,8).toUpperCase()}</b><span className={"status status-"+order.status}>{STATUS_LABEL[order.status]||order.status}</span></div>
    <div className="order-details"><span>{new Date(order.created_at).toLocaleString("ar-MA")} · المنتجات {money(order.subtotal_mad)} · التوصيل {money(order.delivery_fee_mad)}</span><strong>المجموع {money(order.total_mad)}</strong></div>
    <p>{order.delivery_address}</p>
    <div className="item-snapshot">{(order.order_items||[]).map((item,i)=><div key={i}><span>{item.product_name_snapshot} × {item.quantity} — {money(item.line_total_mad)}</span>{(item.customization_snapshot||[]).filter(entry=>entry.option_name).map(entry=><small key={entry.option_id}>• {entry.group_title}: {entry.option_name}</small>)}{(item.customization_snapshot||[]).find(entry=>entry.customer_note)?.customer_note&&<small>ملاحظة الزبون: {(item.customization_snapshot||[]).find(entry=>entry.customer_note).customer_note}</small>}</div>)}</div>
    {(order.order_adjustments||[]).filter(a=>a.customer_decision==="pending").map(adjustment=>{
      const alternatives=replacementLists[order.id]||[];
      const selected=replacementSelection[adjustment.id]||"";
      return <section className="customer-adjustment-panel" key={adjustment.id}>
        <b>نحتاج قرارك قبل إتمام الشراء</b>
        <p>السعر المرجعي: {money(adjustment.jib_unit_price_mad)} · سعر الكاشير: {money(adjustment.cashier_unit_price_mad)} · الفرق للصنف: {money(adjustment.line_difference_mad)}</p>
        <div className="customer-adjustment-actions">
          <button className="primary small-button" onClick={()=>decide(adjustment.id,"accept_difference")}>أوافق على فرق السعر</button>
          <button className="danger small-button" onClick={()=>decide(adjustment.id,"cancel_item")}>إلغاء هذا الصنف</button>
        </div>
        {alternatives.length>0&&<div className="customer-substitute-row">
          <select value={selected} onChange={e=>setReplacementSelection(current=>({...current,[adjustment.id]:e.target.value}))}>
            <option value="">اختر بديلاً معتمداً</option>
            {alternatives.filter(product=>product.id!==order.order_items?.find(item=>item.id===adjustment.order_item_id)?.product_id).map(product=><option key={product.id} value={product.id}>{product.name} — {money(product.price_mad)}</option>)}
          </select>
          <button className="secondary small-button" disabled={!selected} onClick={()=>decide(adjustment.id,"substitute",selected)}>استبدال الصنف</button>
        </div>}
      </section>;
    })}
    <small>الدفع نقداً عند الاستلام · {order.payment_status==="reconciled"?"تم تسليم COD إلى إدارة JIB":order.payment_status==="collected"?"تم التحصيل من الزبون":"لم يتم التحصيل بعد"}</small>
    {order.status==="placed"&&<button className="danger small-button" onClick={()=>cancel(order.id)}>إلغاء الطلب</button>}
  </article>)}</div></>;
}
export { CustomerHome, AccountScreen, LocationPicker, StoreScreen, ProductOptionsModal, OrdersScreen };
