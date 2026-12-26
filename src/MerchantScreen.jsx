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
function MerchantScreen({stores,selectedStoreId,setSelectedStoreId,orders,products,branches,setBranchOpen,setProductAvailable,addProduct,addBranch,product,setProduct,branch,setBranch,accept,busy}){
  const activeStore=stores.find(s=>s.id===selectedStoreId);
  const jump=(id)=>document.getElementById(id)?.scrollIntoView({behavior:"smooth",block:"start"});
  return <>
    <div className="workspace-reference-header merchant-reference-header"><div className="workspace-brandline"><span className="workspace-symbol">▣</span><div><b>JIB</b><small>Manager</small></div><span className="workspace-bell">♧</span></div>
      {activeStore?<div className="merchant-store-profile"><div className="merchant-store-photo"><span aria-hidden="true">☕</span></div><div><h2>{activeStore.name} <span>✓</span></h2><b>{activeStore.status==="approved"?"متجر معتمد":"حالة المتجر: "+(STATUS_LABEL[activeStore.status]||activeStore.status)}</b><small>{activeStore.city} · إدارة المتجر</small></div><span className="profile-chevron">›</span></div>:<div className="workspace-intro"><h2>مرحباً بك في JIB Manager</h2><p>مساحة تشغيل وإدارة متجرك</p></div>}
    </div>
    {stores.length>1&&<select className="branch-select merchant-store-select" value={selectedStoreId} onChange={e=>setSelectedStoreId(e.target.value)}>{stores.map(s=><option value={s.id} key={s.id}>{s.name} — {STATUS_LABEL[s.status]}</option>)}</select>}
    <div className="reference-workspace-tiles">
      <button onClick={()=>jump("merchant-orders")}><span className="tile-red">▣</span><b>الطلبات الجديدة</b><small>{orders.filter(o=>o.status==="placed").length} طلب</small></button>
      <button onClick={()=>jump("merchant-products")}><span className="tile-green">◇</span><b>المنتجات والمخزون</b><small>{products.length} منتج</small></button>
      <button onClick={()=>jump("merchant-branches")}><span className="tile-red">⌂</span><b>إدارة المتجر</b><small>{branches.length} فرع</small></button>
      <button onClick={()=>jump("merchant-products")}><span className="tile-red">％</span><b>العروض والخصومات</b><small>العروض المعتمدة</small></button>
      <button onClick={()=>jump("merchant-products")}><span className="tile-green">▤</span><b>الكتالوج</b><small>تحديث المنتجات</small></button>
      <button onClick={()=>jump("merchant-orders")}><span className="tile-green">▣</span><b>سجل الطلبات</b><small>متابعة الحالات</small></button>
    </div>
    {activeStore&&<div className="status-banner"><b>{activeStore.name}</b><span className={"status status-"+activeStore.status}>{STATUS_LABEL[activeStore.status]}</span><p>{activeStore.status==="approved"?"المتجر معتمد. يمكنك إدارة المنتجات والفروع وإرسال التحديثات للمراجعة.":"لن يظهر المتجر للزبائن قبل موافقة JIB Manager."}</p></div>}
    <section className="reference-panel" id="merchant-orders"><div className="reference-panel-heading"><h3>آخر الطلبات</h3><button onClick={()=>jump("merchant-orders")}>عرض الكل ‹</button></div>
      {!orders.length?<EmptyState title="لا توجد طلبات" body="ستظهر هنا الطلبات الحقيقية الخاصة بمتجرك."/>:<div className="reference-recent-orders">{orders.slice(0,5).map(order=><article className="reference-order-row" key={order.id}><div className="order-thumb">🛍</div><div className="order-main"><b>طلب #{order.id.slice(0,8).toUpperCase()}</b><small>{new Date(order.created_at).toLocaleTimeString("ar-MA",{hour:"2-digit",minute:"2-digit"})} · {money(order.total_mad)}</small></div><span className={"status status-"+order.status}>{STATUS_LABEL[order.status]||order.status}</span>{order.status==="placed"&&<button className="primary small-button" disabled={busy} onClick={()=>accept(order.id)}>قبول</button>}</article>)}</div>}
    </section>
    <section className="reference-panel" id="merchant-products"><div className="reference-panel-heading"><h3>المنتجات والمخزون</h3></div>
      {canManageStoreCatalog(activeStore?.status)?<div className="merchant-columns">
        <form className="form-card" onSubmit={addProduct}><h3>إضافة منتج</h3><label>اسم المنتج<input required value={product.name} onChange={e=>setProduct({...product,name:e.target.value})}/></label><label>السعر بالدرهم<input required type="number" min="0.01" step="0.01" value={product.price} onChange={e=>setProduct({...product,price:e.target.value})}/></label><label>التصنيف<input value={product.category} onChange={e=>setProduct({...product,category:e.target.value})}/></label><label>الوصف<textarea value={product.description} onChange={e=>setProduct({...product,description:e.target.value})}/></label><label>رابط صورة المنتج<input type="url" value={product.image_url} onChange={e=>setProduct({...product,image_url:e.target.value})}/></label><button className="primary" disabled={busy}>إرسال المنتج للمراجعة</button></form>
      </div>:<div className="notice-box"><b>اعتماد المتجر مطلوب</b><p>بعد اعتماد المتجر من الإدارة ستتمكن من إدارة المنتجات والفروع.</p></div>}
      <div className="simple-list">{products.map(item=><div className="list-row" key={item.id}><span>{item.name}</span><span>{money(item.price_mad)}</span><span className={"status status-"+item.status}>{STATUS_LABEL[item.status]}</span>{canManageStoreCatalog(activeStore?.status)&&item.status==="approved"&&<button className={item.is_available?"danger":"secondary"} disabled={busy} onClick={()=>setProductAvailable(item.id,!item.is_available)}>{item.is_available?"إيقاف البيع":"تفعيل البيع"}</button>}</div>)}</div>
    </section>
    <section className="reference-panel" id="merchant-branches"><div className="reference-panel-heading"><h3>الفروع</h3></div>
      {canManageStoreCatalog(activeStore?.status)&&<form className="form-card" onSubmit={addBranch}><h3>إضافة فرع</h3><label>اسم الفرع<input required value={branch.name} onChange={e=>setBranch({...branch,name:e.target.value})}/></label><label>العنوان<input required value={branch.address} onChange={e=>setBranch({...branch,address:e.target.value})}/></label><label>المدينة<input required value={branch.city} onChange={e=>setBranch({...branch,city:e.target.value})}/></label><div className="split-fields"><label>خط العرض<input required type="number" step="any" value={branch.latitude} onChange={e=>setBranch({...branch,latitude:e.target.value})}/></label><label>خط الطول<input required type="number" step="any" value={branch.longitude} onChange={e=>setBranch({...branch,longitude:e.target.value})}/></label></div><button className="primary" disabled={busy}>إرسال الفرع للمراجعة</button></form>}
      <div className="simple-list">{branches.map(item=><div className="list-row" key={item.id}><span>{item.name}</span><span className={"status status-"+item.status}>{STATUS_LABEL[item.status]}</span>{canManageStoreCatalog(activeStore?.status)&&item.status==="approved"?<button className={item.is_open?"danger":"secondary"} disabled={busy} onClick={()=>setBranchOpen(item.id,!item.is_open)}>{item.is_open?"إغلاق الفرع":"فتح الفرع"}</button>:<span>بانتظار الاعتماد</span>}</div>)}</div>
    </section>
    <div className="merchant-support-banner"><b>هل تحتاج إلى مساعدة؟</b><span>فريق JIB متاح لمساعدتك في إدارة متجرك.</span></div>
    <nav className="reference-bottom-nav workspace-bottom-nav"><button className="active" onClick={()=>window.scrollTo({top:0,behavior:"smooth"})}><span>⌂</span><b>الرئيسية</b></button><button onClick={()=>jump("merchant-orders")}><span>▤</span><b>طلباتي</b></button><button onClick={()=>jump("merchant-products")}><span>⚙</span><b>الإعدادات</b></button><button onClick={()=>jump("merchant-branches")}><span>♙</span><b>حسابي</b></button></nav>
  </>;
}
export { MerchantEntry };
export default MerchantScreen;
