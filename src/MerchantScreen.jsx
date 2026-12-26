import React from "react";
import { canManageStoreCatalog } from "./lib/workspaces.js";
const CATEGORY_LABEL={all:"الكل",restaurant:"مطاعم",cafe:"مقاهي",grocery:"بقالة",bakery:"مخبزة",pharmacy:"صيدلية",retail:"متاجر",other:"أخرى"};
const STATUS_LABEL={pending:"قيد المراجعة",approved:"معتمد",rejected:"مرفوض",suspended:"موقوف",placed:"تم الطلب — بانتظار الإسناد",accepted:"قبله المتجر",assigned:"أُسند للمندوب",arrived_at_store:"وصل المندوب للفرع",shopping:"المندوب يشتري من المتجر",paid_at_cashier:"تم الدفع في الكاشير",en_route:"في الطريق",awaiting_customer_decision:"بانتظار قرارك",picked_up:"في الطريق",delivered:"تم التسليم",cancelled:"ملغى",refunded:"مسترجع"};
const money=(value)=>new Intl.NumberFormat("ar-MA",{style:"currency",currency:"MAD",maximumFractionDigits:2}).format(Number(value||0));
function EmptyState({title,body,action}){return <div className="empty-state"><span className="empty-icon">⌖</span><h3>{title}</h3><p>{body}</p>{action}</div>;}

function MerchantEntry({session,auth,storeForm,setStoreForm,submitStore,busy}){
  if(!session)return <EmptyState title="بوابة التاجر" body="سجّل الدخول أو أنشئ حساباً، ثم قدّم بيانات متجرك لمراجعة JIB Manager." action={<button className="primary" onClick={auth}>تسجيل الدخول أو إنشاء حساب</button>}/>;
  return <form className="form-card narrow-form" onSubmit={submitStore}>
    <div className="section-title"><div><h2>بوابة التاجر</h2><p>قدّم متجرك للمراجعة. لن يظهر للزبائن قبل اعتماد الإدارة.</p></div></div>
    <label>اسم المتجر<input required minLength="2" maxLength="100" value={storeForm.name} onChange={e=>setStoreForm({...storeForm,name:e.target.value})}/></label>
    <label>التصنيف<select value={storeForm.category} onChange={e=>setStoreForm({...storeForm,category:e.target.value})}><option value="restaurant">مطعم</option><option value="cafe">مقهى</option><option value="grocery">بقالة</option><option value="bakery">مخبزة</option><option value="pharmacy">صيدلية</option><option value="retail">متجر</option><option value="other">أخرى</option></select></label>
    <label>المدينة<input required value={storeForm.city} onChange={e=>setStoreForm({...storeForm,city:e.target.value})}/></label>
    <label>رقم الهاتف<input required type="tel" value={storeForm.phone} onChange={e=>setStoreForm({...storeForm,phone:e.target.value})}/></label>
    <label>وصف المتجر<textarea value={storeForm.description} onChange={e=>setStoreForm({...storeForm,description:e.target.value})}/></label>
    <button className="primary" disabled={busy}>{busy?"جارٍ الإرسال…":"إرسال طلب إدراج المتجر"}</button>
  </form>;
}
function MerchantScreen({stores,selectedStoreId,setSelectedStoreId,products,branches,setBranchOpen,setProductAvailable,busy}){
  const activeStore=stores.find(s=>s.id===selectedStoreId);
  const jump=(id)=>document.getElementById(id)?.scrollIntoView({behavior:"smooth",block:"start"});
  return <>
    <div className="workspace-reference-header merchant-reference-header"><div className="workspace-brandline"><span className="workspace-symbol">▣</span><div><b>JIB</b><small>Manager</small></div><span className="workspace-bell">♧</span></div>
      {activeStore?<div className="merchant-store-profile"><div className="merchant-store-photo"><span aria-hidden="true">☕</span></div><div><h2>{activeStore.name} <span>✓</span></h2><b>{activeStore.status==="approved"?"متجر معتمد":"حالة المتجر: "+(STATUS_LABEL[activeStore.status]||activeStore.status)}</b><small>{activeStore.city} · إدارة المتجر</small></div><span className="profile-chevron">›</span></div>:<div className="workspace-intro"><h2>مرحباً بك في JIB Manager</h2><p>مساحة تشغيل وإدارة متجرك</p></div>}
    </div>
    {stores.length>1&&<select className="branch-select merchant-store-select" value={selectedStoreId} onChange={e=>setSelectedStoreId(e.target.value)}>{stores.map(s=><option value={s.id} key={s.id}>{s.name} — {STATUS_LABEL[s.status]}</option>)}</select>}
    <div className="reference-workspace-tiles">
      <button onClick={()=>jump("merchant-products")}><span className="tile-red">◇</span><b>توفر المنتجات</b><small>{products.filter(item=>item.is_available).length} متاح</small></button>
      <button onClick={()=>jump("merchant-branches")}><span className="tile-green">⌂</span><b>توفر الفروع</b><small>{branches.filter(item=>item.is_open).length} مفتوح</small></button>
      <button onClick={()=>jump("merchant-products")}><span className="tile-red">▤</span><b>الكتالوج</b><small>{products.length} منتج</small></button>
      <button onClick={()=>jump("merchant-products")}><span className="tile-green">％</span><b>الأسعار المعتمدة</b><small>تُدار مركزياً من JIB</small></button>
    </div>
    {activeStore&&<div className="status-banner"><b>{activeStore.name}</b><span className={"status status-"+activeStore.status}>{STATUS_LABEL[activeStore.status]}</span><p>{activeStore.status==="approved"?"المتجر معتمد. يمكنك إدارة المنتجات والفروع وإرسال التحديثات للمراجعة.":"لن يظهر المتجر للزبائن قبل موافقة JIB Manager."}</p></div>}
    <div className="notice-box"><b>هذه المساحة لا تستقبل أو تقبل الطلبات</b><p>الإسناد والشراء والتسليم يديرها المندوب ونظام JIB. دور الحساب المركزي هنا هو متابعة توفر المنتجات والفروع فقط.</p></div>
    <section className="reference-panel" id="merchant-products"><div className="reference-panel-heading"><h3>المنتجات والمخزون</h3></div>
      {canManageStoreCatalog(activeStore?.status)?<p className="muted-note">يمكن للحساب المركزي تشغيل المنتج أو إيقافه. إضافة المنتجات وتعديل الأسعار الأساسية واعتماد الصور تتم من لوحة JIB Manager.</p>:<div className="notice-box"><b>اعتماد المتجر مطلوب</b><p>بعد اعتماد المتجر من الإدارة ستتمكن من إدارة التوفر.</p></div>}
      <div className="simple-list">{products.map(item=><div className="list-row" key={item.id}><span>{item.name}</span><span>{money(item.price_mad)}</span><span className={"status status-"+item.status}>{STATUS_LABEL[item.status]}</span>{canManageStoreCatalog(activeStore?.status)&&item.status==="approved"&&<button className={item.is_available?"danger":"secondary"} disabled={busy} onClick={()=>setProductAvailable(item.id,!item.is_available)}>{item.is_available?"إيقاف البيع":"تفعيل البيع"}</button>}</div>)}</div>
    </section>
    <section className="reference-panel" id="merchant-branches"><div className="reference-panel-heading"><h3>الفروع</h3></div>

      <div className="simple-list">{branches.map(item=><div className="list-row" key={item.id}><span>{item.name}</span><span className={"status status-"+item.status}>{STATUS_LABEL[item.status]}</span>{canManageStoreCatalog(activeStore?.status)&&item.status==="approved"?<button className={item.is_open?"danger":"secondary"} disabled={busy} onClick={()=>setBranchOpen(item.id,!item.is_open)}>{item.is_open?"إغلاق الفرع":"فتح الفرع"}</button>:<span>بانتظار الاعتماد</span>}</div>)}</div>
    </section>
    <div className="merchant-support-banner"><b>هل تحتاج إلى مساعدة؟</b><span>فريق JIB متاح لمساعدتك في إدارة متجرك.</span></div>
    <nav className="reference-bottom-nav workspace-bottom-nav"><button className="active" onClick={()=>window.scrollTo({top:0,behavior:"smooth"})}><span>⌂</span><b>الرئيسية</b></button><button onClick={()=>jump("merchant-products")}><span>▤</span><b>المنتجات</b></button><button onClick={()=>jump("merchant-products")}><span>⚙</span><b>الإعدادات</b></button><button onClick={()=>jump("merchant-branches")}><span>♙</span><b>حسابي</b></button></nav>
  </>;
}
export { MerchantEntry };
export default MerchantScreen;
