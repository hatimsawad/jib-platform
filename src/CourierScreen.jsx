import React, { useState } from "react";
const CATEGORY_LABEL={all:"الكل",restaurant:"مطاعم",cafe:"مقاهي",grocery:"بقالة",bakery:"مخبزة",pharmacy:"صيدلية",retail:"متاجر",other:"أخرى"};
const STATUS_LABEL={pending:"قيد المراجعة",approved:"معتمد",rejected:"مرفوض",suspended:"موقوف",placed:"تم الطلب — بانتظار الإسناد",accepted:"قبله المتجر",assigned:"أُسند للمندوب",arrived_at_store:"وصل المندوب للفرع",shopping:"المندوب يشتري من المتجر",paid_at_cashier:"تم الدفع في الكاشير",en_route:"في الطريق",awaiting_customer_decision:"بانتظار قرارك",picked_up:"في الطريق",delivered:"تم التسليم",cancelled:"ملغى",refunded:"مسترجع"};
const money=(value)=>new Intl.NumberFormat("ar-MA",{style:"currency",currency:"MAD",maximumFractionDigits:2}).format(Number(value||0));
function EmptyState({title,body,action}){return <div className="empty-state"><span className="empty-icon">⌖</span><h3>{title}</h3><p>{body}</p>{action}</div>;}

function CourierApply({courier,form,setForm,kycFile,setKycFile,submit,busy}){
  return <form className="form-card narrow-form" onSubmit={submit}><div className="section-title"><div><h2>{courier?"إعادة إرسال وثائق المندوب":"طلب الانضمام كمندوب"}</h2><p>{courier?.kyc_review_note||"تحتاج الإدارة إلى مراجعة وثيقة الهوية قبل اعتماد الحساب."}</p></div></div>
    <label>الاسم الكامل كما في وثيقة الهوية<input required minLength="3" value={form.legal_name} onChange={e=>setForm({...form,legal_name:e.target.value})} placeholder="الاسم القانوني الكامل"/></label>
    <label>المدينة<input required value={form.city} onChange={e=>setForm({...form,city:e.target.value})}/></label>
    <label>وسيلة التنقل<select value={form.vehicle_type} onChange={e=>setForm({...form,vehicle_type:e.target.value})}><option value="motorcycle">دراجة نارية</option><option value="bicycle">دراجة هوائية</option><option value="car">سيارة</option><option value="walk">مشي</option><option value="other">أخرى</option></select></label>
    <label>وثيقة الهوية (JPG / PNG / PDF)<input required type="file" accept="image/jpeg,image/png,application/pdf" onChange={e=>setKycFile(e.target.files?.[0]||null)}/></label>
    {kycFile&&<small className="muted-note">الملف: {kycFile.name} · {(kycFile.size/1024/1024).toFixed(2)} MB</small>}
    <button className="primary" disabled={busy}>{busy?"جارٍ إرسال الوثائق…":"إرسال للمراجعة الإدارية"}</button>
    <p className="muted-note">الوثيقة داخل مخزن خاص غير عام، بحد أقصى 5MB. يستطيع صاحب الحساب والمدير المعتمد فقط الوصول إليها. لن يبدأ تتبع الموقع أو توزيع الطلبات قبل الاعتماد.</p>
  </form>;
}
function CourierScreen({courier,online,setOnline,warning,jobs,availableOrders,claim,ledger,walletSummary,step,recordCashierPrice,uploadPurchaseReceipt,busy}){
  const [cashierPrices,setCashierPrices]=useState({});
  const [receiptFiles,setReceiptFiles]=useState({});
  const [receiptTotals,setReceiptTotals]=useState({});
  const [cashierDisplayOrders,setCashierDisplayOrders]=useState({});
  const [checkedPurchaseItems,setCheckedPurchaseItems]=useState({});
  const earned=Number(walletSummary?.delivery_balance_mad||0),cod=Number(walletSummary?.cod_held_mad||0);
  const jump=(id)=>document.getElementById(id)?.scrollIntoView({behavior:"smooth",block:"start"});
  if(!courier.is_approved)return <EmptyState title="طلبك قيد المراجعة" body="لم تعتمد الإدارة حساب المندوب بعد. لن يمكنك الاتصال أو استقبال الطلبات قبل الموافقة."/>
  return <>
    <div className="courier-reference-hero"><div className="courier-hero-copy"><span className="courier-logo-word">JIB</span><b>Livreur</b><small>جيب · كلشي قريب ليك</small><strong>مندوب التوصيل المعتمد</strong></div><div className="courier-rider-art" aria-hidden="true"><span className="rider-sun"></span><span className="rider-city">▥　▥　▥</span><span className="rider-bike">🛵</span><span className="rider-box">JIB</span></div><span className="courier-hero-star">✦</span></div>
    <div className="courier-profile-card"><div className="courier-avatar">J</div><div><h2>{courier.legal_name||"مندوب JIB"} <span>✓</span></h2><b>مندوب معتمد</b><small>{courier.city||"الرباط"} · {courier.vehicle_type||"مندوب توصيل"}</small></div><span className="profile-chevron">›</span></div>
    <div className="reference-workspace-tiles courier-tiles">
      <button onClick={()=>jump("courier-wallet")}><span className="tile-red">▣</span><b>محفظتي وأرباحي</b><small>{money(earned)}</small></button>
      <button onClick={()=>jump("courier-jobs")}><span className="tile-green">▤</span><b>الطلبات المقبولة</b><small>{jobs.length} طلب</small></button>
      <button onClick={()=>jump("courier-jobs")}><span className="tile-red">⌖</span><b>الطلبات القريبة</b><small>حسب الإسناد الآلي</small></button>
      <button onClick={()=>jump("courier-support")}><span className="tile-green">☏</span><b>الدعم والمساعدة</b><small>مركز المساعدة</small></button>
      <button onClick={()=>jump("courier-wallet")}><span className="tile-red">▥</span><b>إحصائياتي</b><small>الأداء والمستحقات</small></button>
      <button onClick={()=>jump("courier-jobs")}><span className="tile-green">➤</span><b>خريطة الطلبات</b><small>المهام المسندة</small></button>
    </div>
    <section className={"courier-online-panel "+(online?"is-online":"")}><div><b>حالتك الآن</b><small>{online?"أنت متصل ويمكن إسناد الطلبات إليك":"أنت غير متصل حالياً"}</small></div><button className={online?"danger":"primary"} disabled={busy} onClick={()=>setOnline(!online)}>{online?"إيقاف استقبال الطلبات":"متاح لاستلام الطلبات"}</button></section>
    {warning&&<div className="warning-box">{warning}</div>}
    <section className="courier-earnings-panel" id="courier-wallet"><div className="earnings-heading">أرباحك ومستحقاتك</div><div className="earnings-values"><div><strong>{money(earned)}</strong><b>أجرة التوصيل المستحقة</b></div><i></i><div><strong>{jobs.length}</strong><b>الطلبات النشطة</b></div></div><div className="cod-note">COD المحصل بانتظار التسليم إلى JIB: {money(cod)}</div></section>
    <div className="courier-action-row"><button onClick={()=>jump("courier-jobs")}>⌖　خريطة الطلبات</button><button onClick={()=>jump("courier-jobs")}>◷　سجل الطلبات</button></div>
    <section className="reference-panel" id="courier-pool"><div className="reference-panel-heading"><h3>طلبات متاحة للاستلام</h3><small>إسناد ذري لأول مندوب يستلم</small></div>
      {!online?<p className="muted-note">اتصل أولاً لتظهر الطلبات المتاحة في نطاق مدينتك.</p>:!availableOrders.length?<p className="muted-note">لا توجد طلبات متاحة حالياً.</p>:<div className="order-list">{availableOrders.map(item=><article className="order-card" key={item.order_id}>
        <div className="row-between"><b>{item.store_name}</b><span className="status status-pending">متاح</span></div>
        <div className="pickup-details"><b>{item.branch_name}</b><span>{item.branch_address}</span></div>
        <div className="order-details"><span>يبعد عنك {Number(item.distance_to_branch_km).toFixed(1)} كم · مسافة التوصيل {Number(item.estimated_distance_km).toFixed(1)} كم</span><strong>أجرتك {money(item.courier_fee_mad)}</strong></div>
        <div className="order-details"><span>مبلغ الشراء التقديري</span><strong>{money(item.purchase_total_mad)}</strong></div>
        <button className="primary full" disabled={busy} onClick={()=>claim(item.order_id)}>استلام هذا الطلب</button>
      </article>)}</div>}
    </section>
    <section className="reference-panel" id="courier-jobs"><div className="reference-panel-heading"><h3>الطلبات المسندة إليك</h3><small>الإسناد تلقائي</small></div>
      {!jobs.length?<EmptyState title="لا توجد طلبات مسندة" body="عندما يتوفر طلب مناسب أثناء اتصالك سيُسند إليك تلقائياً."/>:<div className="order-list">{jobs.map(job=><article className="order-card" key={job.id}><div className="row-between"><b>طلب #{job.id.slice(0,8).toUpperCase()}</b><span className={"status status-"+job.status}>{STATUS_LABEL[job.status]}</span></div><div className="pickup-details"><b>الاستلام من: {job.store?.name||"المتجر"}</b><span>{job.branch?.name||""} · {job.branch?.address||"عنوان الفرع غير متوفر"}</span>
          <div className="courier-map-links">
            {courier.current_latitude!=null&&job.branch?.latitude!=null&&<a href={"https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route="+courier.current_latitude+"%2C"+courier.current_longitude+"%3B"+job.branch.latitude+"%2C"+job.branch.longitude} target="_blank" rel="noopener noreferrer">المسار إلى الفرع على OpenStreetMap</a>}
            {job.branch?.latitude!=null&&job.branch?.longitude!=null&&<a href={"https://www.openstreetmap.org/?mlat="+job.branch.latitude+"&mlon="+job.branch.longitude+"#map=17/"+job.branch.latitude+"/"+job.branch.longitude} target="_blank" rel="noopener noreferrer">افتح موقع الفرع على OpenStreetMap</a>}
            {job.branch?.latitude!=null&&job.customer_latitude!=null&&<a href={"https://www.openstreetmap.org/directions?engine=fossgis_osrm_car&route="+job.branch.latitude+"%2C"+job.branch.longitude+"%3B"+job.customer_latitude+"%2C"+job.customer_longitude} target="_blank" rel="noopener noreferrer">مسار الفرع ← الزبون على OpenStreetMap</a>}
            {job.branch?.maps_url&&<a href={job.branch.maps_url} target="_blank" rel="noopener noreferrer">رابط خرائط الفرع</a>}
          </div>
        </div><div className="order-details"><span>التوصيل إلى: {job.delivery_address}</span><strong>مستحقك: {money(job.courier_fee_mad)}</strong></div><p>هاتف الزبون: <a href={job.customer_phone?"tel:"+job.customer_phone:undefined}>{job.customer_phone||"غير متوفر"}</a></p><button type="button" className="primary full cashier-display-button" disabled={busy} onClick={()=>setCashierDisplayOrders(current=>({...current,[job.id]:!current[job.id]}))}>{cashierDisplayOrders[job.id]?"إخفاء عرض الكاشير":"اعرض للكاشير · قائمة الشراء"}</button>
        <div className={"item-snapshot courier-purchase-list "+(cashierDisplayOrders[job.id]?"cashier-mode":"")}>{(job.order_items||[]).map((item,i)=><div className="courier-item-price-row" key={item.id||i}>
          <label className="courier-purchase-check"><input type="checkbox" checked={Boolean(checkedPurchaseItems[item.id])} onChange={event=>setCheckedPurchaseItems(current=>({...current,[item.id]:event.target.checked}))}/><b>{item.product_name_snapshot} × {item.quantity}</b></label>
          {(item.customization_snapshot||[]).filter(entry=>entry.option_name).map(entry=><small key={entry.option_id}>• {entry.group_title}: {entry.option_name}</small>)}
          {(item.customization_snapshot||[]).find(entry=>entry.customer_note)?.customer_note&&<small>ملاحظة الزبون: {(item.customization_snapshot||[]).find(entry=>entry.customer_note).customer_note}</small>}
          {["shopping","awaiting_customer_decision"].includes(job.status)&&<div className="courier-price-entry">
            <input type="number" min="0.01" step="0.01" inputMode="decimal" placeholder="سعر الوحدة بالكاشير" value={cashierPrices[item.id]??item.cashier_unit_price_mad??""} onChange={e=>setCashierPrices(current=>({...current,[item.id]:e.target.value}))}/>
            <button className="secondary small-button" disabled={busy||job.status==="awaiting_customer_decision"||!cashierPrices[item.id]} onClick={()=>recordCashierPrice(job.id,item.id,Number(cashierPrices[item.id]))}>حفظ السعر</button>
          </div>}
          {item.cashier_unit_price_mad!=null&&<small>سعر الكاشير المسجل: {money(item.cashier_unit_price_mad)}</small>}
        </div>)}</div>
        {job.status==="awaiting_customer_decision"&&<div className="warning-box">الشراء متوقف. انتظر قرار الزبون داخل التطبيق قبل دفع ثمن المنتجات.</div>}
        {job.status==="shopping"&&<div className="courier-receipt-form">
          <b>إرفاق فاتورة الكاشير</b>
          <label>إجمالي المبلغ المدفوع<input type="number" min="0" step="0.01" inputMode="decimal" value={receiptTotals[job.id]??""} onChange={e=>setReceiptTotals(current=>({...current,[job.id]:e.target.value}))}/></label>
          <label>صورة الفاتورة أو PDF<input type="file" accept="image/jpeg,image/png,application/pdf" onChange={e=>setReceiptFiles(current=>({...current,[job.id]:e.target.files?.[0]||null}))}/></label>
          <button className="primary small-button" disabled={busy||!(job.order_items||[]).every(item=>item.cashier_unit_price_mad!=null)||!receiptFiles[job.id]||receiptTotals[job.id]==null} onClick={()=>uploadPurchaseReceipt(job.id,receiptFiles[job.id],receiptTotals[job.id])}>رفع الفاتورة وتأكيد الدفع</button>
        </div>}
        {job.status==="paid_at_cashier"&&<button className="primary small-button" disabled={busy} onClick={()=>step(job.id,"en_route")}>بدء التوصيل إلى الزبون</button>}
        {job.status==="en_route"&&<button className="primary small-button" disabled={busy} onClick={()=>step(job.id,"delivered")}>تأكيد التسليم والتحصيل النقدي</button>}
        {job.status==="assigned"&&!job.courier_accepted_at&&<div className="courier-accept-panel"><p>أكّد قبول المهمة قبل: {job.courier_acceptance_deadline_at?new Date(job.courier_acceptance_deadline_at).toLocaleTimeString("ar-MA"):"نهاية المهلة المحددة"}</p><button className="primary full" disabled={busy} onClick={()=>step(job.id,"accept")}>قبول الطلب والبدء بالشراء</button></div>}
        {job.status==="assigned"&&job.courier_accepted_at&&job.fulfillment_mode_snapshot==="courier_purchase"&&<div className="courier-accept-panel"><p>بعد قبول الطلب، اتجه إلى الفرع الموضح أعلاه.</p><button className="primary full" disabled={busy} onClick={()=>step(job.id,"arrived_at_store")}>وصلت إلى المحل</button></div>}
        {job.status==="arrived_at_store"&&<div className="courier-accept-panel"><p>وصلت إلى الفرع. راجع قائمة الأصناف والاختيارات والملاحظات قبل عرضها للكاشير.</p><button className="primary full" disabled={busy} onClick={()=>step(job.id,"shopping")}>ابدأ الشراء وقائمة الكاشير</button></div>}
        {job.status==="assigned"&&job.courier_accepted_at&&job.fulfillment_mode_snapshot==="merchant_accept"&&<button className="primary small-button" disabled={busy} onClick={()=>step(job.id,"picked_up")}>تأكيد استلام الطلب</button>}
        {job.status==="picked_up"&&<button className="primary small-button" disabled={busy} onClick={()=>step(job.id,"delivered")}>تأكيد التسليم والتحصيل النقدي</button>}</article>)}</div>}
    </section>
    <section className="reference-panel" id="courier-support"><h3>الدعم والمساعدة</h3><p className="muted-note">للمساعدة في الطلبات أو الحساب، تواصل مع إدارة JIB.</p></section>
    <nav className="reference-bottom-nav workspace-bottom-nav"><button className="active" onClick={()=>window.scrollTo({top:0,behavior:"smooth"})}><span>⌂</span><b>الرئيسية</b></button><button onClick={()=>jump("courier-wallet")}><span>▥</span><b>الأرباح</b></button><button onClick={()=>jump("courier-jobs")}><span>♧</span><b>الإشعارات</b></button><button onClick={()=>jump("courier-support")}><span>♙</span><b>حسابي</b></button></nav>
  </>;
}
export { CourierApply };
export default CourierScreen;
