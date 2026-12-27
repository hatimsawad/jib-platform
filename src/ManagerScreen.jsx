import React, { useEffect, useState } from "react";

const CATEGORY_LABEL = {
  all:"الكل",restaurant:"مطاعم",cafe:"مقاهي",grocery:"بقالة",bakery:"مخبزة",
  pharmacy:"صيدلية",retail:"متاجر",other:"أخرى"
};
const STATUS_LABEL = {
  pending:"قيد المراجعة",approved:"معتمد",rejected:"مرفوض",suspended:"موقوف",
  placed:"تم الطلب — بانتظار الإسناد",accepted:"قبله المتجر",assigned:"أُسند للمندوب",
  arrived_at_store:"وصل المندوب للفرع",shopping:"المندوب يشتري من المتجر",
  paid_at_cashier:"تم الدفع في الكاشير",en_route:"في الطريق",
  awaiting_customer_decision:"بانتظار قرارك",picked_up:"في الطريق",
  delivered:"تم التسليم",cancelled:"ملغى",refunded:"مسترجع"
};
const money = (value) => new Intl.NumberFormat("ar-MA",{style:"currency",currency:"MAD",maximumFractionDigits:2}).format(Number(value || 0));
function EmptyState({title,body,action}) {
  return <div className="empty-state"><span className="empty-icon">⌖</span><h3>{title}</h3><p>{body}</p>{action}</div>;
}
function extractGoogleMapsCoordinates(input) {
  const value=String(input||"").trim();
  if(!value)return null;
  const patterns=[
    /@(-?\d{1,2}(?:\.\d+)?),\s*(-?\d{1,3}(?:\.\d+)?)/,
    /!3d(-?\d{1,2}(?:\.\d+)?)!4d(-?\d{1,3}(?:\.\d+)?)/,
    /[?&](?:q|query|ll|destination)=(-?\d{1,2}(?:\.\d+)?)[,%2C\s]+(-?\d{1,3}(?:\.\d+)?)/i
  ];
  for(const pattern of patterns){
    const match=value.match(pattern);
    if(match){
      const latitude=Number(match[1]),longitude=Number(match[2]);
      if(Number.isFinite(latitude)&&Number.isFinite(longitude)&&Math.abs(latitude)<=90&&Math.abs(longitude)<=180)return {latitude,longitude};
    }
  }
  return null;
}

function downloadCsv(filename,headers,rows){
  const quote=value=>'"'+String(value??"").replace(/"/g,'""').replace(/\r?\n/g," ")+'"';
  const content=[headers.map(quote).join(","),...rows.map(row=>row.map(quote).join(","))].join("\r\n");
  const blob=new Blob(["\ufeff",content],{type:"text/csv;charset=utf-8;"});
  const url=URL.createObjectURL(blob);
  const link=document.createElement("a");
  link.href=url;link.download=filename;document.body.appendChild(link);link.click();link.remove();
  setTimeout(()=>URL.revokeObjectURL(url),1000);
}
function ManagerScreen({stores,products,branches,couriers,settlements,orders,auditEvents,customers,importBranches,saveImportBranch,updateOrderStatus,uploadBranchConsentEvidence,openBranchConsentEvidence,uploadCatalogEvidence,openCatalogEvidence,priceTemplates,branchPriceOverrides,savePriceTemplate,saveBranchPriceOverride,clearBranchPriceOverride,optionTemplates,saveOptionTemplate,applyOptionTemplate,createSettlement,markSettlementPaid,reconcileCOD,review,assignCourier,optionDrafts,reviewOptionDrafts,catalogStaging,reviewCatalogProducts,pendingImages,uploadCatalogImage,approveCatalogImage,saveBranchProfile,setBranchVisibility,busy,deliveryFee,setDeliveryFee,saveDeliverySettings,deliveryFeeEnabled,courierCompensationModel,setCourierCompensationModel,courierAcceptanceDeadline,setCourierAcceptanceDeadline}){
  const dayStart=new Date();dayStart.setHours(0,0,0,0);
  const todayOrders=(orders||[]).filter(order=>new Date(order.created_at).getTime()>=dayStart.getTime());
  const todaySales=todayOrders.filter(order=>order.status==="delivered").reduce((sum,order)=>sum+Number(order.total_mad||0),0);
  const ongoingOrders=(orders||[]).filter(order=>!["delivered","cancelled","rejected"].includes(order.status));
  const waitingCourier=(orders||[]).filter(order=>order.status==="placed"&&!order.courier_id);
  const missingCount=(catalogStaging||[]).filter(row=>row.approval_status==="pending").length+
    (optionDrafts||[]).filter(row=>["needs_price","needs_confirmation","draft"].includes(row.review_status)).length;
  return <>
    <div className="section-title"><div><h2>JIB Manager</h2><p>لوحة المدير المعتمد — مراقبة الطلبات، النواقص، الفروع والكتالوج.</p></div></div>
    <div className="stats-grid manager-dashboard-stats">
      <div className="stat-card"><span>طلبات اليوم</span><strong>{todayOrders.length}</strong></div>
      <div className="stat-card"><span>الطلبات الجارية</span><strong>{ongoingOrders.length}</strong></div>
      <div className="stat-card"><span>بانتظار مندوب</span><strong>{waitingCourier.length}</strong></div>
      <div className="stat-card"><span>مبيعات اليوم (المسلّمة)</span><strong>{money(todaySales)}</strong></div>
      <div className="stat-card"><span>نواقص المراجعة</span><strong>{missingCount}</strong></div>
    </div>
    <ProductPriceManager products={products} branches={branches} templates={priceTemplates||[]} overrides={branchPriceOverrides||[]} saveTemplate={savePriceTemplate} saveOverride={saveBranchPriceOverride} clearOverride={clearBranchPriceOverride} busy={busy}/>
    <ProductOptionTemplateManager products={products} templates={optionTemplates||[]} save={saveOptionTemplate} apply={applyOptionTemplate} busy={busy}/>
    <form className="pricing-card fee-settings-card" onSubmit={saveDeliverySettings}>
      <div><b>رسوم التوصيل وأجرة المندوب</b><p>هذه الإعدادات محفوظة في قاعدة jib-test فقط. لا تغيّر إعدادات الإنتاج.</p></div>
      <label>رسوم التوصيل للزبون (DH)
        <input type="number" min="0" step="0.5" required placeholder="أدخل القيمة المتفق عليها بالدرهم" value={deliveryFee} onChange={e=>setDeliveryFee(e.target.value)}/>
      </label>
      <label>نموذج أجرة المندوب
        <select value={courierCompensationModel} onChange={e=>setCourierCompensationModel(e.target.value)}>
          <option value="A">A — 10 حتى 5 كم، 20 حتى 13 كم، 25 فوق 13 كم</option>
          <option value="B">B — 10 حتى 6 كم، 20 حتى 11 كم، 25 حتى 15 كم، 30 فوق 15 كم</option>
          <option value="unconfigured">لم يتم الاختيار بعد</option>
        </select>
      </label>
      <label>مهلة تأكيد المندوب قبل إعادة الإسناد (60–900 ثانية؛ الفحص كل دقيقة)
        <input type="number" min="60" max="900" step="1" required value={courierAcceptanceDeadline} onChange={e=>setCourierAcceptanceDeadline(e.target.value)}/>
      </label>
      <p className="muted-note">لم يتم اختيار نموذج الأجرة أو مبلغ التوصيل بعد. لن يُفعّل تأكيد الطلب حتى يحدد المدير القيمتين صراحةً في لوحة الاختبار.</p>
      <button className="primary" disabled={busy}>{deliveryFeeEnabled?"حفظ إعدادات الرسوم والأجور":"تفعيل إعدادات الاختبار"}</button>
    </form>
    <div className="section-title"><div><h3>مراقبة الطلبات ودفتر COD</h3><p>تأكيد استلام COD بعد استلام النقدية فعلياً من المندوب.</p></div></div>
    {!orders.length?<EmptyState title="لا توجد طلبات" body="ستظهر الطلبات الحقيقية هنا بعد بدء استقبال الطلبات."/>:
      <div className="order-list">{orders.map(order=><article className="order-card" key={order.id}>
        <div className="row-between"><b>طلب #{order.id.slice(0,8).toUpperCase()} · {order.store?.name||"متجر"}</b><span className={"status status-"+order.status}>{STATUS_LABEL[order.status]||order.status}</span></div>
        <div className="order-details"><span>{order.customer_phone} · {order.branch?.address||""}</span><strong>{money(order.total_mad)}</strong></div>
        <p>{order.delivery_address}</p>
        <div className="item-snapshot">{(order.order_items||[]).map((item,i)=><div key={i}><span>{item.product_name_snapshot} × {item.quantity}</span>{(item.customization_snapshot||[]).filter(entry=>entry.option_name).map(entry=><small key={entry.option_id}>• {entry.group_title}: {entry.option_name}</small>)}{(item.customization_snapshot||[]).find(entry=>entry.customer_note)?.customer_note&&<small>ملاحظة: {(item.customization_snapshot||[]).find(entry=>entry.customer_note).customer_note}</small>}</div>)}</div>
        {!["delivered","cancelled"].includes(order.status)&&<ManagerOrderActions order={order} couriers={couriers} assign={assignCourier} updateStatus={updateOrderStatus} busy={busy}/>}
        <div className="row-between"><small>COD: {order.payment_status==="reconciled"?"تم تسليمه إلى JIB":order.payment_status==="collected"?"محصل من الزبون — بانتظار تسليمه":"بانتظار التحصيل"}</small>
          {order.payment_status==="collected"&&<button className="primary small-button" disabled={busy} onClick={()=>reconcileCOD(order.id)}>تأكيد استلام COD من المندوب</button>}
        </div>
      </article>)}</div>}
    <BranchPublicationManager branches={branches} save={saveBranchProfile} setVisibility={setBranchVisibility} uploadConsentEvidence={uploadBranchConsentEvidence} openConsentEvidence={openBranchConsentEvidence} busy={busy}/>
    <CatalogImageReview rows={pendingImages} approve={approveCatalogImage} uploadEvidence={uploadCatalogEvidence} openEvidence={openCatalogEvidence} busy={busy}/>
    <CatalogImportReview rows={catalogStaging} review={reviewCatalogProducts} uploadImage={uploadCatalogImage} busy={busy}/>
    <CatalogBranchReview rows={importBranches||[]} save={saveImportBranch} uploadConsentEvidence={uploadBranchConsentEvidence} openConsentEvidence={openBranchConsentEvidence} busy={busy}/>
    <OptionDraftReview rows={optionDrafts} review={reviewOptionDrafts} busy={busy}/>
    <ReviewList title="متاجر تنتظر المراجعة" rows={stores} getName={x=>x.name} getExtra={x=>(CATEGORY_LABEL[x.category]||x.category)+" · "+x.city+" · "+(x.phone||"بدون هاتف")+(x.description?" · "+x.description:"")} review={(id,status)=>review("admin_review_store",id,status)} busy={busy}/>
    <ReviewList title="فروع تنتظر المراجعة" rows={branches} getName={x=>x.name} getExtra={x=>(x.store?.name||"متجر")+" · "+x.city+" · "+x.address+" · "+STATUS_LABEL[x.status]} review={(id,status)=>review("admin_review_branch",id,status)} busy={busy}/>
    <ReviewList title="منتجات تنتظر المراجعة" rows={products} getName={x=>x.name} getExtra={x=>(x.store?.name||"متجر")+" · "+money(x.price_mad)+(x.description?" · "+x.description:"")} review={(id,status)=>review("admin_review_product",id,status)} busy={busy}/>
    <div className="section-title"><div><h3>طلبات اعتماد المندوبين</h3><p>تتبع الموقع لا يبدأ إلا بعد الموافقة وبدء العمل.</p></div></div>
    {!couriers.length?<EmptyState title="لا توجد طلبات مندوبين" body="ستظهر هنا طلبات الانضمام."/>:<div className="simple-list">{couriers.map(c=><div className="list-row" key={c.user_id}><div><b>{c.legal_name||"مقدم طلب جديد"}</b><small>{c.user_id.slice(0,8)} · {c.city} · {c.vehicle_type}</small>{c.identity_document_url&&<a href={c.identity_document_url} target="_blank" rel="noopener noreferrer">فتح وثيقة الهوية (رابط مؤقت)</a>}</div><span className={"status "+(c.is_approved?"status-approved":c.kyc_status==="rejected"?"status-rejected":"status-pending")}>{c.is_approved?"معتمد":c.kyc_status==="rejected"?"مرفوض":"قيد المراجعة"}</span>{!c.is_approved&&<div className="row-actions"><button className="secondary" disabled={busy||!c.identity_document_url} onClick={()=>review("admin_review_courier",c.user_id,"approved")}>اعتماد</button><button className="danger" disabled={busy} onClick={()=>review("admin_review_courier",c.user_id,"rejected")}>رفض</button></div>}</div>)}</div>}
    <div className="section-title"><div><h3>التسويات كل 15 يوماً</h3><p>أنشئ كشفاً لفترة 15 يوماً، ثم سجّل الدفع بعد تحويل المستحق فعلياً.</p></div></div>
    <div className="simple-list">{couriers.filter(c=>c.is_approved).map(c=><div className="list-row" key={c.user_id}><span>مندوب {c.user_id.slice(0,8)} · {c.city}</span><button className="secondary" disabled={busy} onClick={()=>createSettlement(c.user_id)}>إنشاء كشف آخر 15 يوماً</button></div>)}</div>
    <div className="simple-list settlement-list">{settlements.map(item=><div className="list-row" key={item.id}><div><b>مندوب {item.courier_id.slice(0,8)}</b><small>{item.period_start} — {item.period_end}</small></div><strong>{money(item.delivery_earnings_mad)}</strong><span className={"status "+(item.status==="paid"?"status-approved":"status-pending")}>{item.status==="paid"?"مدفوعة":"بانتظار الدفع"}</span>{item.status==="pending"&&<button className="primary" disabled={busy} onClick={()=>markSettlementPaid(item.id)}>سجّل الدفع</button>}</div>)}</div>
    <p className="muted-note">كشف التسوية يحتسب أجور التوصيل المسجلة في الفترة فقط. مبالغ COD تظهر في بند مستقل ولا تخصم من أجرة المندوب. زر «سجّل الدفع» يجب استخدامه بعد الدفع الفعلي فقط.</p>
    <CustomerManager customers={customers||[]}/>
    <section className="manager-audit-log">
      <div className="section-title"><div><h3>سجل التعديلات الإدارية</h3><p>آخر 100 عملية مسجلة في قاعدة الاختبار.</p></div></div>
      {!auditEvents?.length?<EmptyState title="لا توجد تعديلات مسجلة" body="ستظهر هنا عمليات الأسعار والتخصيصات والفروع والقرارات الإدارية."/>:
        <div className="manager-audit-list">{auditEvents.map(event=><details key={event.id} className="manager-audit-event">
          <summary><span>{new Date(event.created_at).toLocaleString("ar-MA")}</span><b>{event.entity_type} · {event.action}</b><small>{event.entity_id||"—"} · {event.actor_id?event.actor_id.slice(0,8):"تعديل نظامي/ترحيل"}</small></summary>
          <div className="manager-audit-state"><b>قبل</b><pre>{event.before_state?JSON.stringify(event.before_state,null,2):"—"}</pre><b>بعد</b><pre>{event.after_state?JSON.stringify(event.after_state,null,2):"—"}</pre></div>
        </details>)}</div>}
    </section>
    <div className="notice-box"><b>حساب المدير لا يُنشأ من شاشة التسجيل</b><p>إضافة أول مدير تتم يدوياً من SQL بعد التسجيل، ولا يستطيع المستخدم منح نفسه دور الإدارة أو التاجر أو المندوب.</p></div>
  </>;
}
function CustomerManager({customers}){
  const [search,setSearch]=useState("");
  const [page,setPage]=useState(0);
  const pageSize=20;
  const filtered=(customers||[]).filter(customer=>(customer.full_name+" "+(customer.phone||"")).toLocaleLowerCase("ar").includes(search.trim().toLocaleLowerCase("ar")));
  const pages=Math.max(1,Math.ceil(filtered.length/pageSize));
  const visible=filtered.slice(page*pageSize,(page+1)*pageSize);
  const sales=filtered.reduce((sum,item)=>sum+Number(item.total_spent_mad||0),0);
  return <section className="manager-customer-list">
    <div className="section-title"><div><h3>الزبائن</h3><p>{customers.length} حساباً · المبيعات المسجلة للطلبات المسلّمة: {money(sales)}</p></div></div>
    <input value={search} onChange={event=>{setSearch(event.target.value);setPage(0);}} placeholder="ابحث بالاسم أو رقم الهاتف"/>
    {!filtered.length?<EmptyState title="لا يوجد زبائن مطابقون" body="جرّب اسماً أو رقم هاتف آخر."/>:
      <div className="manager-customer-items">{visible.map(customer=><article key={customer.customer_id}>
        <div><b>{customer.full_name}</b><small>{customer.phone||"لا يوجد هاتف مسجل"}</small></div>
        <div><b>{customer.orders_count} طلب</b><small>{customer.delivered_orders} تم تسليمها</small></div>
        <strong>{money(customer.total_spent_mad)}</strong>
        <small>انضم: {new Date(customer.created_at).toLocaleDateString("ar-MA")} · آخر طلب: {customer.last_order_at?new Date(customer.last_order_at).toLocaleDateString("ar-MA"):"لا يوجد"}</small>
      </article>)}</div>}
    <div className="option-draft-pagination"><button className="secondary" disabled={page===0} onClick={()=>setPage(value=>Math.max(0,value-1))}>السابق</button><span>صفحة {page+1} من {pages} · {filtered.length} زبون</span><button className="secondary" disabled={page+1>=pages} onClick={()=>setPage(value=>Math.min(pages-1,value+1))}>التالي</button></div>
  </section>;
}

function ProductOptionTemplateManager({products,templates,save,apply,busy}){
  const [templateId,setTemplateId]=useState("");
  const selectedTemplate=templates.find(item=>item.id===templateId)||null;
  const [name,setName]=useState("");
  const [description,setDescription]=useState("");
  const [groupTitle,setGroupTitle]=useState("");
  const [selectionType,setSelectionType]=useState("single");
  const [required,setRequired]=useState(true);
  const [minSelect,setMinSelect]=useState("1");
  const [maxSelect,setMaxSelect]=useState("1");
  const [optionLines,setOptionLines]=useState("");
  const [productSearch,setProductSearch]=useState("");
  const [selectedProducts,setSelectedProducts]=useState([]);
  useEffect(()=>{
    const group=selectedTemplate?.group_definition;
    setName(selectedTemplate?.name||"");
    setDescription(selectedTemplate?.description||"");
    setGroupTitle(group?.title||"");
    setSelectionType(group?.selection_type||"single");
    setRequired(group?.is_required??true);
    setMinSelect(String(group?.min_select??1));
    setMaxSelect(String(group?.max_select??1));
    setOptionLines((group?.options||[]).map(option=>option.name+"|"+option.price_delta_mad).join("\n"));
  },[templateId,selectedTemplate?.updated_at]);
  const parsedOptions=optionLines.split(/\r?\n/).map(line=>line.trim()).filter(Boolean).map(line=>{
    const split=line.lastIndexOf("|");
    if(split<1)return null;
    const optionName=line.slice(0,split).trim(),deltaText=line.slice(split+1).trim(),delta=Number(deltaText);
    if(!optionName||!deltaText||!Number.isFinite(delta)||delta<0)return null;
    return {name:optionName,price_delta_mad:delta,display_order:0,is_active:true};
  });
  const lineCount=optionLines.split(/\r?\n/).map(line=>line.trim()).filter(Boolean).length;
  const min=Number(minSelect),max=Number(maxSelect);
  const valid=Boolean(name.trim().length>=2&&groupTitle.trim().length>=2&&lineCount>0&&parsedOptions.length===lineCount&&
    Number.isInteger(min)&&Number.isInteger(max)&&min>=0&&max>=1&&min<=max&&
    (selectionType!=="single"||max===1)&&(!required||min>=1));
  const filteredProducts=products.filter(item=>(item.name+" "+(item.store?.name||"")).toLowerCase().includes(productSearch.toLowerCase()));
  function toggleProduct(id){
    setSelectedProducts(current=>current.includes(id)?current.filter(value=>value!==id):[...current,id]);
  }
  async function submit(event){
    event.preventDefault();
    if(!valid)return;
    await save({id:templateId||null,name:name.trim(),description:description.trim(),group_definition:{
      title:groupTitle.trim(),selection_type:selectionType,is_required:required,
      min_select:min,max_select:max,display_order:0,options:parsedOptions
    }});
  }
  return <section className="option-template-manager">
    <div className="section-title"><div><h3>قوالب التخصيص بالجملة</h3><p>أنشئ قالباً لمشروب أو صلصة أو حجم، ثم طبّقه على منتجات متعددة. لا تُدخل إلا فروق أسعار مؤكدة.</p></div></div>
    <label>قالب محفوظ
      <select value={templateId} onChange={event=>setTemplateId(event.target.value)}>
        <option value="">إنشاء قالب جديد</option>
        {templates.map(item=><option key={item.id} value={item.id}>{item.name} · طُبق على {item.applied_products} منتج</option>)}
      </select>
    </label>
    <form className="option-template-form" onSubmit={submit}>
      <label>اسم القالب<input required minLength={2} value={name} onChange={event=>setName(event.target.value)} placeholder="مثلاً: مشروب الوجبة"/></label>
      <label>وصف مختصر<input value={description} onChange={event=>setDescription(event.target.value)} placeholder="اختيارات المشروب"/></label>
      <div className="price-template-fields">
        <label>اسم مجموعة الخيارات<input required value={groupTitle} onChange={event=>setGroupTitle(event.target.value)} placeholder="المشروب"/></label>
        <label>نوع الاختيار<select value={selectionType} onChange={event=>{setSelectionType(event.target.value);if(event.target.value==="single")setMaxSelect("1");}}><option value="single">اختيار واحد</option><option value="multiple">عدة اختيارات</option></select></label>
        <label>الحد الأدنى<input type="number" min="0" step="1" value={minSelect} onChange={event=>setMinSelect(event.target.value)}/></label>
        <label>الحد الأقصى<input type="number" min="1" step="1" value={maxSelect} disabled={selectionType==="single"} onChange={event=>setMaxSelect(event.target.value)}/></label>
      </div>
      <label className="option-template-required"><input type="checkbox" checked={required} onChange={event=>{setRequired(event.target.checked);if(event.target.checked&&Number(minSelect)<1)setMinSelect("1");}}/> هذه المجموعة إجبارية</label>
      <label>الخيارات — سطر لكل خيار بصيغة الاسم | فرق السعر بالدرهم
        <textarea rows={5} value={optionLines} onChange={event=>setOptionLines(event.target.value)} placeholder={"كولا كبيرة|0\nعصير كبير|0\nميلك شيك|[سعر مؤكد فقط]"}/>
      </label>
      <small className="muted-note">لا تكتب نصاً مكان السعر. الخيار الذي لا تعرف فرق سعره يبقى في «مسودات التخصيص» ولا يُضاف إلى القالب المنشور.</small>
      <button className="primary" disabled={busy||!valid}>{templateId?"تحديث القالب":"حفظ القالب"}</button>
    </form>
    <div className="option-template-apply">
      <div className="row-between"><b>تطبيق القالب على المنتجات</b><small>{selectedProducts.length} محدد</small></div>
      <input value={productSearch} onChange={event=>setProductSearch(event.target.value)} placeholder="ابحث عن منتج أو علامة"/>
      <div className="row-actions"><button type="button" className="secondary" onClick={()=>setSelectedProducts(filteredProducts.map(item=>item.id))}>تحديد النتائج</button><button type="button" className="secondary" onClick={()=>setSelectedProducts([])}>إلغاء التحديد</button></div>
      <div className="option-template-products">{filteredProducts.map(item=><label key={item.id}><input type="checkbox" checked={selectedProducts.includes(item.id)} onChange={()=>toggleProduct(item.id)}/><span>{item.store?.name||"علامة"} · {item.name}</span></label>)}</div>
      <button type="button" className="primary full" disabled={busy||!templateId||!selectedProducts.length} onClick={()=>apply(templateId,selectedProducts)}>تطبيق القالب على {selectedProducts.length} منتج</button>
    </div>
  </section>;
}

function ProductPriceManager({products,branches,templates,overrides,saveTemplate,saveOverride,clearOverride,busy}){
  const [productId,setProductId]=useState(products[0]?.id||"");
  useEffect(()=>{if(!productId&&products[0]?.id)setProductId(products[0].id);},[products,productId]);
  const product=products.find(item=>item.id===productId)||null;
  const template=templates.find(item=>item.product_id===productId)||null;
  const [reference,setReference]=useState("");
  const [addon,setAddon]=useState("2");
  const [status,setStatus]=useState("unverified");
  const [source,setSource]=useState("ملف Excel المقدم من صاحب المشروع");
  const [sourceUrl,setSourceUrl]=useState("");
  const [note,setNote]=useState("");
  useEffect(()=>{
    setReference(template?String(template.reference_price_mad):"");
    setAddon(template?String(template.jib_addon_mad):"2");
    setStatus(template?.verification_status||"unverified");
    setSource(template?.source||"ملف Excel المقدم من صاحب المشروع");
    setSourceUrl(template?.source_url||"");
    setNote(template?.verification_note||"");
  },[productId,template?.reference_price_mad,template?.jib_addon_mad,template?.verification_status]);
  const productBranches=branches.filter(branch=>branch.store_id===product?.store_id);
  async function submitTemplate(event){
    event.preventDefault();
    if(!productId||!reference||Number(reference)<=0||!source.trim()){return;}
    if(status==="verified"&&(!sourceUrl.startsWith("https://")||note.trim().length<8))return;
    await saveTemplate({product_id:productId,reference_price_mad:reference,jib_addon_mad:addon,verification_status:status,source:source.trim(),source_url:sourceUrl.trim(),verification_note:note.trim()});
  }
  return <section className="product-price-manager">
    <div className="section-title"><div><h3>أسعار العلامة والفروع</h3><p>سعر أساسي واحد للمنتج يرثه كل فرع، مع استثناء مستقل لأي فرع عند الحاجة.</p></div></div>
    {!products.length?<EmptyState title="لا توجد منتجات تشغيلية" body="اعتمد المنتجات واربطها بالعلامة أولاً؛ منتجات Excel المعلّقة لا تتحول تلقائياً إلى منتجات قابلة للبيع."/>:<>
      <label>المنتج / العلامة
        <select value={productId} onChange={event=>setProductId(event.target.value)}>
          {products.map(item=><option key={item.id} value={item.id}>{item.store?.name||"علامة"} · {item.name}</option>)}
        </select>
      </label>
      {product&&<form className="price-template-form" onSubmit={submitTemplate}>
        <div className="row-between"><b>السعر الأساسي للعلامة</b><span className={"status "+(template?.verification_status==="verified"?"status-approved":"status-pending")}>{template?.verification_status||"لا يوجد قالب"}</span></div>
        <div className="price-template-fields">
          <label>السعر المرجعي (DH)<input type="number" min="0.01" step="0.01" required value={reference} onChange={event=>setReference(event.target.value)}/></label>
          <label>إضافة JIB (DH)<select value={addon} onChange={event=>setAddon(event.target.value)}><option value="0">0</option><option value="1">1</option><option value="2">2</option><option value="5">5</option></select></label>
          <label>حالة التحقق<select value={status} onChange={event=>setStatus(event.target.value)}><option value="unverified">غير متحقق</option><option value="cross_checked">تمت المقارنة</option><option value="verified">مؤكد بالدليل</option><option value="stale">قديم</option><option value="rejected">مرفوض</option></select></label>
          <label>مصدر السعر<input required value={source} onChange={event=>setSource(event.target.value)} placeholder="مصدر السعر"/></label>
          <label className="wide">رابط المصدر (مطلوب عند التأكيد)<input type="url" value={sourceUrl} onChange={event=>setSourceUrl(event.target.value)} placeholder="https://…"/></label>
          <label className="wide">ملاحظة التحقق (مطلوبة عند التأكيد)<textarea rows={2} value={note} onChange={event=>setNote(event.target.value)} placeholder="تاريخ التحقق والفرع/المنيو الذي تمت مراجعته"/></label>
        </div>
        {status==="verified"&&(!sourceUrl.startsWith("https://")||note.trim().length<8)&&<p className="muted-note">لا يمكن اعتماد السعر دون رابط HTTPS وملاحظة تحقق موثقة.</p>}
        <button className="primary" disabled={busy||!reference||Number(reference)<=0||!source.trim()||(status==="verified"&&(!sourceUrl.startsWith("https://")||note.trim().length<8))}>حفظ سعر العلامة وتطبيقه على الفروع</button>
      </form>}
      <div className="simple-list price-template-branches">
        <b>استثناءات الفروع ({productBranches.length})</b>
        {!productBranches.length?<p className="muted-note">لا توجد فروع مسجلة لهذه العلامة.</p>:productBranches.map(branch=><BranchPriceOverrideEditor key={branch.id} branch={branch} productId={productId} template={template} override={overrides.find(row=>row.product_id===productId&&row.branch_id===branch.id)} save={saveOverride} clear={clearOverride} busy={busy}/>)}
      </div>
    </>}
  </section>;
}

function BranchPriceOverrideEditor({branch,productId,template,override,save,clear,busy}){
  const [open,setOpen]=useState(false);
  const [reference,setReference]=useState(override?String(override.reference_price_mad):"");
  const [addon,setAddon]=useState(override?String(override.jib_addon_mad):String(template?.jib_addon_mad??"2"));
  const [status,setStatus]=useState(override?.verification_status||"unverified");
  const [source,setSource]=useState(override?.source||"استثناء فرع");
  const [sourceUrl,setSourceUrl]=useState(override?.source_url||"");
  const [note,setNote]=useState(override?.verification_note||"");
  useEffect(()=>{
    setReference(override?String(override.reference_price_mad):"");
    setAddon(override?String(override.jib_addon_mad):String(template?.jib_addon_mad??"2"));
    setStatus(override?.verification_status||"unverified");
    setSource(override?.source||"استثناء فرع");
    setSourceUrl(override?.source_url||"");
    setNote(override?.verification_note||"");
  },[override?.id,override?.reference_price_mad,override?.jib_addon_mad,override?.verification_status,override?.source,template?.jib_addon_mad]);
  async function submit(event){
    event.preventDefault();
    if(!reference||Number(reference)<=0||!source.trim())return;
    if(status==="verified"&&(!sourceUrl.startsWith("https://")||note.trim().length<8))return;
    await save({product_id:productId,branch_id:branch.id,reference_price_mad:reference,jib_addon_mad:addon,verification_status:status,source:source.trim(),source_url:sourceUrl.trim(),verification_note:note.trim()});
  }
  return <article className="branch-price-override">
    <div className="row-between"><div><b>{branch.name}</b><small>{branch.address||branch.city}</small></div><span className="status">{override?"استثناء فرع":"يرث سعر العلامة"}</span></div>
    <button type="button" className="secondary small-button" onClick={()=>setOpen(value=>!value)}>{open?"إغلاق":"تعديل سعر هذا الفرع"}</button>
    {open&&<form className="price-template-form" onSubmit={submit}>
      <div className="price-template-fields">
        <label>السعر المرجعي<input type="number" min="0.01" step="0.01" required value={reference} onChange={event=>setReference(event.target.value)}/></label>
        <label>إضافة JIB<select value={addon} onChange={event=>setAddon(event.target.value)}><option value="0">0</option><option value="1">1</option><option value="2">2</option><option value="5">5</option></select></label>
        <label>حالة التحقق<select value={status} onChange={event=>setStatus(event.target.value)}><option value="unverified">غير متحقق</option><option value="cross_checked">تمت المقارنة</option><option value="verified">مؤكد بالدليل</option><option value="stale">قديم</option><option value="rejected">مرفوض</option></select></label>
        <label>المصدر<input required value={source} onChange={event=>setSource(event.target.value)}/></label>
        <label className="wide">رابط المصدر<input type="url" value={sourceUrl} onChange={event=>setSourceUrl(event.target.value)}/></label>
        <label className="wide">ملاحظة التحقق<textarea rows={2} value={note} onChange={event=>setNote(event.target.value)}/></label>
      </div>
      <div className="row-actions"><button className="primary" disabled={busy||!reference||Number(reference)<=0||!source.trim()||(status==="verified"&&(!sourceUrl.startsWith("https://")||note.trim().length<8))}>حفظ استثناء الفرع</button>{override&&<button type="button" className="danger" disabled={busy} onClick={()=>clear(productId,branch.id)}>العودة لسعر العلامة</button>}</div>
    </form>}
  </article>;
}

function BranchPublicationManager({branches,save,setVisibility,uploadConsentEvidence,openConsentEvidence,busy}){
  return <section className="branch-publication-manager">
    <div className="section-title"><div><h3>الفروع والموافقة والنشر</h3><p>{branches.length} فرعاً · لا يظهر للزبائن إلا الفرع المنشور صراحة بعد استكمال التحقق.</p></div></div>
    {!branches.length?<p className="muted-note">لا توجد فروع مسجلة.</p>:branches.map(branch=><BranchPublicationEditor key={branch.id} branch={branch} save={save} setVisibility={setVisibility} uploadConsentEvidence={uploadConsentEvidence} openConsentEvidence={openConsentEvidence} busy={busy}/>)}
  </section>;
}

function BranchPublicationEditor({branch,save,setVisibility,uploadConsentEvidence,openConsentEvidence,busy}){
  const week=[
    ["mon","الاثنين"],["tue","الثلاثاء"],["wed","الأربعاء"],["thu","الخميس"],
    ["fri","الجمعة"],["sat","السبت"],["sun","الأحد"]
  ];
  const [form,setForm]=useState(()=>({
    address:branch.address||"",
    city:branch.city||"Rabat",
    latitude:branch.latitude==null?"":String(branch.latitude),
    longitude:branch.longitude==null?"":String(branch.longitude),
    maps_url:branch.maps_url||"",
    location_source:branch.location_source||"manual",
    hours_mode:branch.hours_mode||"manual",
    opening_hours:branch.opening_hours||{},
    timezone:branch.timezone||"Africa/Casablanca",
    consent_contact_name:branch.consent_contact_name||"",
    consent_contact_role:branch.consent_contact_role||"",
    consent_method:branch.consent_method||"in_person",
    consent_recorded_at:branch.consent_recorded_at?new Date(branch.consent_recorded_at).toISOString().slice(0,16):"",
    consent_evidence_url:branch.consent_evidence_url||""
  }));
  const [note,setNote]=useState("");
  const [dirty,setDirty]=useState(false);
  function field(key,value){setDirty(true);setForm(current=>({...current,[key]:value}));}
  function setDay(day,key,value){
    setDirty(true);
    setForm(current=>({
      ...current,
      opening_hours:{
        ...current.opening_hours,
        [day]:{...(current.opening_hours?.[day]||{open:"08:00",close:"17:00",closed:false}),[key]:value}
      }
    }));
  }
  async function useCurrentLocation(){
    if(!navigator.geolocation){setNote("هذا الجهاز لا يتيح GPS.");return;}
    setNote("جارٍ تحديد موقع الفرع…");
    navigator.geolocation.getCurrentPosition(position=>{
      field("latitude",String(position.coords.latitude));
      field("longitude",String(position.coords.longitude));
      field("location_source","gps");
      setNote("تم أخذ الموقع الحالي. احفظ التغييرات لتثبيته.");
    },error=>setNote(error.code===1?"اسمح بإذن الموقع أو أدخل رابط الخرائط.":"تعذر تحديد الموقع؛ تحقق من GPS."));
  }
  function applyMapsLink(value){
    field("maps_url",value);
    const coords=extractGoogleMapsCoordinates(value);
    if(coords){
      field("latitude",String(coords.latitude));
      field("longitude",String(coords.longitude));
      field("location_source","google_maps");
      setNote("استُخرجت الإحداثيات من رابط Google Maps. احفظ لتثبيتها.");
    }else if(value.trim()){
      setNote("احتفظنا بالرابط، لكن لم نستخرج إحداثياته. استخدم رابطاً كاملاً يظهر الإحداثيات أو زر «استعمل موقعي الحالي».");
    }else setNote("");
  }
  async function submit(){
    if(!form.latitude||!form.longitude){setNote("أدخل الإحداثيات أو استعمل GPS/رابط خرائط واضح.");return false;}
    const hours=form.hours_mode==="always_open"?Object.fromEntries(week.map(([day])=>[day,{open:"00:00",close:"23:59",closed:false}])):form.opening_hours;
    const saved=await save(branch.id,{...form,opening_hours:hours});
    if(saved){setDirty(false);setNote("تم حفظ بيانات الفرع.");}
    return Boolean(saved);
  }
  async function toggleVisibility(){
    if(!branch.customer_visible&&dirty){
      const saved=await submit();
      if(!saved)return;
    }
    setVisibility(branch.id,!branch.customer_visible);
  }
  const consentReady=branch.consent_status==="test_fixture"||
    (form.consent_contact_name.trim()&&form.consent_contact_role.trim()&&form.consent_method&&form.consent_recorded_at&&(/^(https:\/\/|storage:\/\/jib-branch-consents\/)/i.test(form.consent_evidence_url)));
  return <article className="branch-publication-card">
    <div className="row-between">
      <div><b>{branch.store?.name||"علامة"} · {branch.name}</b><small>{branch.city} · {branch.status==="approved"?"معتمد داخلياً":"بانتظار الاعتماد"}</small></div>
      <span className={"status "+(branch.customer_visible?"status-approved":"status-pending")}>{branch.customer_visible?"ظاهر للزبائن":"مخفي عن الزبائن"}</span>
    </div>
    {branch.consent_status==="test_fixture"&&<span className="test-fixture-label">TEST ONLY — لا يمثل موافقة شراكة حقيقية</span>}
    <label>العنوان الكامل
      <input value={form.address} onChange={event=>field("address",event.target.value)} placeholder="العنوان والحي والمدينة"/>
    </label>
    <div className="branch-location-grid">
      <label>المدينة
        <input value={form.city} onChange={event=>field("city",event.target.value)} placeholder="Rabat"/>
      </label>
      <label>خط العرض
        <input inputMode="decimal" value={form.latitude} onChange={event=>{field("latitude",event.target.value);field("location_source","manual");}} placeholder="Latitude"/>
      </label>
      <label>خط الطول
        <input inputMode="decimal" value={form.longitude} onChange={event=>{field("longitude",event.target.value);field("location_source","manual");}} placeholder="Longitude"/>
      </label>
    </div>
    <button type="button" className="secondary" disabled={busy} onClick={useCurrentLocation}>استعمل موقعي الحالي وأنا في المحل</button>
    <label>رابط Google Maps
      <input value={form.maps_url} onChange={event=>applyMapsLink(event.target.value)} placeholder="الصق رابط Google Maps"/>
    </label>
    {form.maps_url&&<a href={form.maps_url} target="_blank" rel="noopener noreferrer">فتح الموقع على Google Maps</a>}
    <small>مصدر الإحداثيات: {form.location_source==="gps"?"GPS":form.location_source==="google_maps"?"Google Maps":form.location_source==="test_fixture"?"TEST fixture":"إدخال يدوي"}</small>
    <label>نظام ساعات العمل
      <select value={form.hours_mode} onChange={event=>field("hours_mode",event.target.value)}>
        <option value="manual">جدول أسبوعي</option>
        <option value="automatic">حسب الجدول الآلي</option>
        <option value="always_open">مفتوح دائماً — يتطلب تأكيداً</option>
      </select>
    </label>
    {form.hours_mode!=="always_open"&&<div className="branch-hours-grid">{week.map(([day,label])=>{
      const row=form.opening_hours?.[day]||{open:"08:00",close:"17:00",closed:false};
      return <div className="branch-hours-day" key={day}>
        <b>{label}</b>
        <label><input type="checkbox" checked={Boolean(row.closed)} onChange={event=>setDay(day,"closed",event.target.checked)}/> مغلق</label>
        <input type="time" value={row.open||"08:00"} disabled={row.closed} onChange={event=>setDay(day,"open",event.target.value)}/>
        <input type="time" value={row.close||"17:00"} disabled={row.closed} onChange={event=>setDay(day,"close",event.target.value)}/>
      </div>;
    })}</div>}
    <label>المنطقة الزمنية
      <input value={form.timezone} onChange={event=>field("timezone",event.target.value)}/>
    </label>
    <div className="branch-consent-fields">
      <b>بيانات موافقة المتجر/الفرع</b>
      <label>اسم المسؤول
        <input value={form.consent_contact_name} onChange={event=>field("consent_contact_name",event.target.value)} placeholder="الاسم الكامل"/>
      </label>
      <label>صفة المسؤول
        <input value={form.consent_contact_role} onChange={event=>field("consent_contact_role",event.target.value)} placeholder="مدير الفرع / مالك / مفوض"/>
      </label>
      <label>طريقة الموافقة
        <select value={form.consent_method} onChange={event=>field("consent_method",event.target.value)}>
          <option value="in_person">مباشرة في المحل</option>
          <option value="written">موافقة مكتوبة</option>
          <option value="email">البريد الإلكتروني</option>
          <option value="phone">اتصال موثق</option>
        </select>
      </label>
      <label>تاريخ ووقت الموافقة
        <input type="datetime-local" value={form.consent_recorded_at} onChange={event=>field("consent_recorded_at",event.target.value)}/>
      </label>
      <label>رابط دليل الموافقة أو مسار الملف الخاص
        <input value={form.consent_evidence_url} onChange={event=>field("consent_evidence_url",event.target.value)} placeholder="https://… أو ملف مرفوع"/>
      </label>
      <label>رفع صورة الموافقة من الكاميرا أو المعرض (JPG/PNG/WebP/PDF، حتى 5MB)
        <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" capture="environment" disabled={busy} onChange={async event=>{const file=event.target.files?.[0];const path=await uploadConsentEvidence?.(branch.id,file);if(path){field("consent_evidence_url",path);setNote("تم رفع دليل الموافقة الخاص. اضغط حفظ بيانات الفرع لتسجيله.");}}}/>
      </label>
      {form.consent_evidence_url.startsWith("storage://jib-branch-consents/")&&<button type="button" className="secondary small-button" disabled={busy} onClick={()=>openConsentEvidence?.(form.consent_evidence_url)}>عرض دليل الموافقة الخاص (رابط مؤقت)</button>}
      <small>{consentReady?"بيانات الموافقة مكتملة مبدئياً.":"النشر يتطلب اسم المسؤول وصفته والطريقة والتاريخ ودليل موافقة."} {dirty?"· توجد تغييرات غير محفوظة":""}</small>
    </div>
    <div className="row-actions">
      <button type="button" className="secondary" disabled={busy} onClick={submit}>حفظ بيانات الفرع</button>
      <button type="button" className={branch.customer_visible?"danger":"primary"} disabled={busy||branch.status!=="approved"||!consentReady} onClick={toggleVisibility}>{branch.customer_visible?"إخفاء لدى الزبائن":"إظهار لدى الزبائن"}</button>
    </div>
    {!consentReady&&<p className="muted-note">النواقص: أدخل بيانات الموافقة ودليلها. بعدها سيتحقق الخادم أيضاً من السعر المؤكد للفرع.</p>}
    {note&&<p className="muted-note" role="status">{note}</p>}
  </article>;
}

function CatalogImageReview({rows,approve,uploadEvidence,openEvidence,busy}){
  const [evidence,setEvidence]=useState({});
  const [notes,setNotes]=useState({});
  return <section className="catalog-image-review">
    <div className="section-title"><div><h3>الصور المعلّقة</h3><p>{rows.length} صورة خاصة تنتظر دليل الإذن واعتماد المدير. لا يمكن للزبون رؤيتها.</p></div></div>
    {!rows.length?<p className="muted-note">لا توجد صور معلّقة حالياً. ارفع صورة من قائمة منتجات Excel لتظهر هنا.</p>:
      <div className="catalog-image-list">{rows.map(row=><article className="catalog-image-card" key={row.product_id}>
        {row.image_preview_url?<img src={row.image_preview_url} alt={row.product_name} loading="lazy"/>:<div className="catalog-image-placeholder">تعذر تحميل المعاينة الخاصة</div>}
        <div className="catalog-image-meta"><b>{row.store_name} · {row.product_name}</b><small>رُفعت: {row.image_pending_uploaded_at?new Date(row.image_pending_uploaded_at).toLocaleString("ar-MA"):"—"} · WebP / خاص</small></div>
        <label>رابط دليل الإذن أو المسار الخاص
          <input value={evidence[row.product_id]||""} onChange={event=>setEvidence(current=>({...current,[row.product_id]:event.target.value}))} placeholder="https://… أو مسار ملف خاص"/>
        </label>
        <label>رفع دليل الإذن من الكاميرا أو المعرض (JPG/PNG/WebP/PDF، حتى 5MB)
          <input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" capture="environment" disabled={busy} onChange={async event=>{const file=event.target.files?.[0];const path=await uploadEvidence?.(row.product_id,file);if(path)setEvidence(current=>({...current,[row.product_id]:path}));}}/>
        </label>
        {evidence[row.product_id]?.startsWith("storage://jib-branch-consents/")&&<button type="button" className="secondary small-button" disabled={busy} onClick={()=>openEvidence?.(evidence[row.product_id])}>عرض دليل الإذن الخاص (رابط مؤقت)</button>}
        <label>ملاحظة توثيق الإذن
          <textarea value={notes[row.product_id]||""} onChange={event=>setNotes(current=>({...current,[row.product_id]:event.target.value}))} rows={2} maxLength={500} placeholder="من صاحب الصورة؟ وما طريقة الإذن وتاريخه؟"/>
        </label>
        <button type="button" className="primary full" disabled={busy||!evidence[row.product_id]||String(notes[row.product_id]||"").trim().length<8} onClick={()=>approve(row,evidence[row.product_id],notes[row.product_id])}>اعتماد الصورة ونقلها إلى العام</button>
      </article>)}</div>}
  </section>;
}

function CatalogBranchReview({rows,save,uploadConsentEvidence,openConsentEvidence,busy}){
  const [search,setSearch]=useState("");
  const [filter,setFilter]=useState("all");
  const [page,setPage]=useState(0);
  const [editingId,setEditingId]=useState(null);
  const [form,setForm]=useState({});
  const [locationBusy,setLocationBusy]=useState(false);
  const pageSize=12;
  const days=[["mon","الاثنين"],["tue","الثلاثاء"],["wed","الأربعاء"],["thu","الخميس"],["fri","الجمعة"],["sat","السبت"],["sun","الأحد"]];
  const filtered=(rows||[]).filter(row=>{
    const haystack=[row.import_store?.store_name,row.branch_name,row.address,row.city].join(" ").toLocaleLowerCase("ar");
    const matches=haystack.includes(search.trim().toLocaleLowerCase("ar"));
    const status=filter==="all"||
      (filter==="missing_coordinates"&&(!row.latitude||!row.longitude))||
      (filter==="missing_hours"&&row.hours_status==="unknown")||
      (filter==="missing_evidence"&&row.consent_status!=="documented")||
      (filter==="ready"&&row.is_ready_for_order);
    return matches&&status;
  });
  const ready=(rows||[]).filter(row=>row.is_ready_for_order).length;
  const pages=Math.max(1,Math.ceil(filtered.length/pageSize));
  const visible=filtered.slice(page*pageSize,(page+1)*pageSize);
  function startEdit(row){
    setEditingId(row.id);
    setForm({
      maps_url:row.maps_url||"",
      maps_url_type:row.maps_url_type||"none",
      latitude:row.latitude==null?"":String(row.latitude),
      longitude:row.longitude==null?"":String(row.longitude),
      opening_hours:row.opening_hours||Object.fromEntries(days.map(([key])=>[key,{open:"",close:"",closed:false}])),
      hours_status:row.hours_status==="unknown"?"branch_confirmed":row.hours_status,
      hours_text:row.hours_text||"",
      consent_contact_name:row.consent_contact_name||"",
      consent_contact_role:row.consent_contact_role||"",
      consent_method:row.consent_method||"",
      consent_recorded_at:row.consent_recorded_at?new Date(row.consent_recorded_at).toISOString().slice(0,16):"",
      consent_evidence_storage_path:row.consent_evidence_storage_path||""
    });
  }
  function setHour(day,key,value){
    setForm(current=>({...current,opening_hours:{...current.opening_hours,[day]:{...(current.opening_hours?.[day]||{}),[key]:value}}}));
  }
  function useCurrentLocation(){
    if(!navigator.geolocation){alert("المتصفح لا يدعم تحديد الموقع.");return;}
    setLocationBusy(true);
    navigator.geolocation.getCurrentPosition(position=>{
      const lat=Number(position.coords.latitude.toFixed(6));
      const lng=Number(position.coords.longitude.toFixed(6));
      setForm(current=>({...current,latitude:String(lat),longitude:String(lng),maps_url:"https://www.google.com/maps/search/?api=1&query="+lat+","+lng,maps_url_type:"place_pin"}));
      setLocationBusy(false);
    },error=>{alert(error.message||"تعذر تحديد الموقع. أدخل رابط خرائط Google.");setLocationBusy(false);},{enableHighAccuracy:true,timeout:15000,maximumAge:0});
  }
  function updateMapsUrl(value){
    const coords=extractGoogleMapsCoordinates(value);
    setForm(current=>({...current,maps_url:value,maps_url_type:coords?"place_pin":value.trim()?"search_query":"none",...(coords?{latitude:String(coords.lat),longitude:String(coords.lng)}:{})}));
  }
  async function saveBranch(row){
    const lat=Number(form.latitude),lng=Number(form.longitude);
    const hasCoords=form.latitude.trim()!==""&&form.longitude.trim()!==""&&Number.isFinite(lat)&&Number.isFinite(lng)&&lat>=-90&&lat<=90&&lng>=-180&&lng<=180;
    const hasHours=days.every(([key])=>form.opening_hours?.[key]?.closed===true||(form.opening_hours?.[key]?.open&&form.opening_hours?.[key]?.close));
    const hasConsent=Boolean(form.consent_contact_name.trim()&&form.consent_contact_role.trim()&&form.consent_method&&form.consent_recorded_at&&form.consent_evidence_storage_path.startsWith("storage://jib-branch-consents/"));
    const patch={
      maps_url:form.maps_url.trim()||null,
      maps_url_type:form.maps_url_type,
      latitude:hasCoords?lat:null,
      longitude:hasCoords?lng:null,
      location_status:hasCoords?"verified_coordinates":"address_only",
      opening_hours:hasHours?form.opening_hours:null,
      hours_status:hasHours?(form.hours_status||"branch_confirmed"):"unknown",
      hours_text:form.hours_text.trim()||null,
      consent_contact_name:form.consent_contact_name.trim()||null,
      consent_contact_role:form.consent_contact_role.trim()||null,
      consent_method:form.consent_method||null,
      consent_recorded_at:form.consent_recorded_at?new Date(form.consent_recorded_at).toISOString():null,
      consent_evidence_storage_path:form.consent_evidence_storage_path||null,
      consent_status:hasConsent?"documented":"owner_attested"
    };
    const ok=await save?.(row.id,patch);
    if(ok)setEditingId(null);
  }
  const csvRows=filtered.map(row=>[row.import_store?.store_name,row.branch_name,row.branch_type,row.address,row.city,row.latitude,row.longitude,row.maps_url,row.maps_url_type,row.hours_text,row.hours_status,row.location_status,row.approval_status,row.consent_status,row.source_url]);
  return <section className="catalog-branch-review">
    <div className="section-title"><div><h3>دليل الفروع المرشحة</h3><p>{rows.length} فرعاً من المصادر · {ready} جاهز فعلياً للطلب · بقية الفروع مسودات غير منشورة</p></div>
      <button className="secondary" onClick={()=>downloadCsv("JIB-branch-directory.csv",["العلامة","الفرع","النوع","العنوان","المدينة","خط العرض","خط الطول","رابط خرائط","نوع رابط الخرائط","الساعات","حالة الساعات","الموقع","الموافقة","دليل الموافقة","المصدر"],csvRows)}>تصدير الفروع إلى Excel (CSV)</button>
    </div>
    <div className="catalog-branch-toolbar">
      <input value={search} onChange={event=>{setSearch(event.target.value);setPage(0);}} placeholder="ابحث بالعلامة أو الفرع أو العنوان…"/>
      <select value={filter} onChange={event=>{setFilter(event.target.value);setPage(0);}}>
        <option value="all">كل الفروع</option>
        <option value="missing_coordinates">تحتاج GPS</option>
        <option value="missing_hours">تحتاج ساعات عمل</option>
        <option value="missing_evidence">تحتاج دليل موافقة موثق</option>
        <option value="ready">جاهزة للطلب</option>
      </select>
    </div>
    {!visible.length?<EmptyState title="لا توجد فروع مطابقة" body="غيّر البحث أو الفلتر."/>:
      <div className="catalog-branch-cards">{visible.map(row=><article key={row.id}>
        <div className="catalog-branch-heading"><div><b>{row.import_store?.store_name||"علامة غير محددة"} · {row.branch_name}</b><small>{row.city||"المدينة غير محددة"} · {row.branch_type==="online_only"?"متجر إلكتروني فقط":"فرع مادي"}</small></div>
          <span className={row.is_ready_for_order?"status-pill approved":"status-pill pending"}>{row.is_ready_for_order?"جاهز للطلب":"غير منشور"}</span></div>
        <p>{row.address||"لا يوجد عنوان مادي — قناة إلكترونية"}</p>
        <div className="catalog-branch-statuses">
          <span>الموقع: {row.location_status==="verified_coordinates"?"إحداثيات مسجلة":"يحتاج تثبيت GPS"}</span>
          <span>الساعات: {row.hours_status==="official_weekly"?"أسبوعية من المصدر":row.hours_status==="branch_confirmed"?"مؤكدة عند الفرع":row.hours_status==="official_today_only"?"ساعات اليوم فقط":row.hours_status==="third_party_weekly"?"من قائمة طرف ثالث":"غير موثقة"}</span>
          <span>الموافقة: {row.consent_status==="documented"?"دليل محفوظ":"إقرار المالك فقط — الدليل مطلوب"}</span>
        </div>
        {row.hours_text&&<small>{row.hours_text}</small>}
        <div className="catalog-branch-links">
          {row.maps_url&&<a href={row.maps_url} target="_blank" rel="noreferrer">فتح بحث Google Maps</a>}
          {row.source_url&&<a href={row.source_url} target="_blank" rel="noreferrer">فتح المصدر</a>}
          {row.consent_evidence_storage_path&&<button type="button" className="secondary small-button" onClick={()=>openConsentEvidence?.(row.consent_evidence_storage_path)}>عرض دليل الموافقة</button>}
        </div>
        {row.branch_type==="online_only"&&<small className="availability-confirm">لا يمكن تفعيل الشراء المباشر للمندوب قبل وجود نقطة استلام مادية.</small>}
        <button type="button" className="secondary" onClick={()=>editingId===row.id?setEditingId(null):startEdit(row)}>إكمال بيانات الفرع</button>
        {editingId===row.id&&<div className="catalog-branch-editor">
          <label>رابط Google Maps (رابط دبوس مباشر يملأ الإحداثيات إن أمكن)
            <input value={form.maps_url} onChange={event=>updateMapsUrl(event.target.value)} placeholder="الصق رابط Google Maps"/>
          </label>
          <button type="button" className="secondary" disabled={locationBusy} onClick={useCurrentLocation}>استعمل موقعي الحالي (وأنا داخل الفرع)</button>
          <div className="branch-coordinate-grid">
            <label>خط العرض<input inputMode="decimal" value={form.latitude} onChange={event=>setForm(current=>({...current,latitude:event.target.value}))}/></label>
            <label>خط الطول<input inputMode="decimal" value={form.longitude} onChange={event=>setForm(current=>({...current,longitude:event.target.value}))}/></label>
          </div>
          <label>ملخص ساعات العمل<input value={form.hours_text} onChange={event=>setForm(current=>({...current,hours_text:event.target.value}))} placeholder="مثال: يومياً 09:00–22:00"/></label>
          <label>مصدر الساعات
            <select value={form.hours_status} onChange={event=>setForm(current=>({...current,hours_status:event.target.value}))}>
              <option value="branch_confirmed">أكدها الفرع مباشرة</option>
              <option value="official_weekly">جدول أسبوعي رسمي</option>
              <option value="third_party_weekly">جدول طرف ثالث</option>
              <option value="official_today_only">ساعات اليوم فقط</option>
              <option value="unknown">غير مؤكدة</option>
            </select>
          </label>
          <div className="branch-hours-editor"><b>جدول الأسبوع</b>{days.map(([key,label])=><div className="branch-hours-row" key={key}>
            <strong>{label}</strong>
            <label>من<input type="time" value={form.opening_hours?.[key]?.open||""} disabled={form.opening_hours?.[key]?.closed} onChange={event=>setHour(key,"open",event.target.value)}/></label>
            <label>إلى<input type="time" value={form.opening_hours?.[key]?.close||""} disabled={form.opening_hours?.[key]?.closed} onChange={event=>setHour(key,"close",event.target.value)}/></label>
            <label className="branch-closed-check"><input type="checkbox" checked={Boolean(form.opening_hours?.[key]?.closed)} onChange={event=>setHour(key,"closed",event.target.checked)}/> مغلق</label>
          </div>)}</div>
          <label>اسم المسؤول الذي أكد الموافقة<input value={form.consent_contact_name} onChange={event=>setForm(current=>({...current,consent_contact_name:event.target.value}))}/></label>
          <label>صفة المسؤول<input value={form.consent_contact_role} onChange={event=>setForm(current=>({...current,consent_contact_role:event.target.value}))}/></label>
          <label>طريقة الموافقة<select value={form.consent_method} onChange={event=>setForm(current=>({...current,consent_method:event.target.value}))}><option value="">اختر الطريقة</option><option value="written">وثيقة مكتوبة</option><option value="email">بريد إلكتروني</option><option value="in_person">موافقة حضورية موثقة</option><option value="phone">مكالمة مع دليل مكتوب</option></select></label>
          <label>تاريخ الموافقة<input type="datetime-local" value={form.consent_recorded_at} onChange={event=>setForm(current=>({...current,consent_recorded_at:event.target.value}))}/></label>
          <label>رفع صورة/وثيقة الموافقة من الهاتف<input type="file" accept="image/jpeg,image/png,image/webp,application/pdf" capture="environment" disabled={busy} onChange={async event=>{const path=await uploadConsentEvidence?.(row.id,event.target.files?.[0]);if(path)setForm(current=>({...current,consent_evidence_storage_path:path}));}}/></label>
          {form.consent_evidence_storage_path&&<small>دليل خاص محفوظ: {form.consent_evidence_storage_path.split("/").slice(-1)[0]}</small>}
          <div className="catalog-branch-editor-actions"><button className="primary" disabled={busy} onClick={()=>saveBranch(row)}>حفظ بيانات الفرع</button><button className="secondary" onClick={()=>setEditingId(null)}>إلغاء</button></div>
          <small>لا يصبح الفرع جاهزاً للطلب إلا بعد تثبيت دبوس الموقع، إكمال جدول الأسبوع، وإرفاق دليل الموافقة.</small>
        </div>}
      </article>)}</div>}
    <div className="option-draft-pagination"><button className="secondary" disabled={page===0} onClick={()=>setPage(value=>Math.max(0,value-1))}>السابق</button><span>صفحة {page+1} من {pages} · {filtered.length} فرع</span><button className="secondary" disabled={page+1>=pages} onClick={()=>setPage(value=>Math.min(pages-1,value+1))}>التالي</button></div>
  </section>;
}


function CatalogImportReview({rows,review,uploadImage,busy}){
  const [statusFilter,setStatusFilter]=useState("pending");
  const [storeFilter,setStoreFilter]=useState("all");
  const [customizationFilter,setCustomizationFilter]=useState("all");
  const [search,setSearch]=useState("");
  const [selected,setSelected]=useState([]);
  const [page,setPage]=useState(0);
  const pageSize=25;
  const stores=[...new Set((rows||[]).map(row=>row.store_name))].sort((a,b)=>a.localeCompare(b));
  const filtered=(rows||[]).filter(row=>
    (statusFilter==="all"||row.approval_status===statusFilter)&&
    (storeFilter==="all"||row.store_name===storeFilter)&&
    (customizationFilter==="all"||row.customization_status===customizationFilter)&&
    [row.store_name,row.product_name,row.category].join(" ").toLocaleLowerCase("ar").includes(search.trim().toLocaleLowerCase("ar"))
  );
  const pages=Math.max(1,Math.ceil(filtered.length/pageSize));
  const visible=filtered.slice(page*pageSize,(page+1)*pageSize);
  const pending=(rows||[]).filter(row=>row.approval_status==="pending").length;
  const approved=(rows||[]).filter(row=>row.approval_status==="approved_for_import").length;
  const allVisibleSelected=visible.length>0&&visible.every(row=>selected.includes(row.product_id));
  function toggle(id){setSelected(current=>current.includes(id)?current.filter(x=>x!==id):[...current,id]);}
  function togglePage(){
    setSelected(current=>allVisibleSelected?current.filter(id=>!visible.some(row=>row.product_id===id)):[...new Set([...current,...visible.map(row=>row.product_id)])]);
  }
  function changeStatus(value){setStatusFilter(value);setPage(0);setSelected([]);}
  return <section className="catalog-import-review">
    <div className="section-title"><div><h3>مراجعة كتالوج Excel</h3><p>{rows.length} منتجاً · {stores.length} علامة · {pending} ينتظر المراجعة · {approved} معتمد للاستيراد فقط · {(rows||[]).filter(row=>row.customization_status!=="approved").length} يحتاج استكمال تخصيصات</p></div></div>
    <div className="catalog-import-toolbar">
      <button type="button" className="secondary" onClick={()=>downloadCsv("JIB-catalog-review.csv",["العلامة","المنتج","الفئة","السعر المرجعي","سعر JIB","إضافة JIB","نوع السعر","حالة الاستيراد","حالة التخصيص","عدد مسودات الخيارات","خيارات تحتاج سعراً","ملاحظات"],filtered.map(row=>[row.store_name,row.product_name,row.category,row.observed_price_text,row.jib_price_text,row.jib_addon_mad,row.price_kind,row.approval_status,row.customization_status,row.option_draft_count,row.needs_price_count,row.import_note]))}>تصدير CSV لفتحها في Excel</button>
      <input value={search} onChange={event=>{setSearch(event.target.value);setPage(0);}} placeholder="ابحث عن علامة أو منتج…"/>
      <select value={storeFilter} onChange={event=>{setStoreFilter(event.target.value);setPage(0);setSelected([]);}}>
        <option value="all">كل العلامات</option>
        {stores.map(store=><option key={store} value={store}>{store}</option>)}
      </select>
      <select value={statusFilter} onChange={event=>changeStatus(event.target.value)}>
        <option value="pending">ينتظر المراجعة</option>
        <option value="approved_for_import">معتمد للاستيراد</option>
        <option value="rejected">مرفوض</option>
        <option value="all">كل الحالات</option>
      </select>
      <select value={customizationFilter} onChange={event=>{setCustomizationFilter(event.target.value);setPage(0);setSelected([]);}}>
        <option value="all">كل حالات التخصيص</option>
        <option value="needs_review">لا توجد مسودات — يحتاج مراجعة</option>
        <option value="drafts_present">لديه مسودات خيارات</option>
        <option value="approved">تخصيصاته معتمدة</option>
      </select>
    </div>
    <div className="option-draft-bulk">
      <label><input type="checkbox" checked={allVisibleSelected} onChange={togglePage}/> تحديد الصفحة ({visible.length})</label>
      <span>{selected.length} محدد</span>
      <div className="row-actions">
        <button className="secondary" disabled={busy||!selected.length} onClick={()=>review(selected,"approved_for_import")}>اعتماد للاستيراد فقط</button>
        <button className="danger" disabled={busy||!selected.length} onClick={()=>review(selected,"rejected")}>رفض</button>
      </div>
    </div>
    {!filtered.length?<EmptyState title="لا توجد منتجات بهذا الفلتر" body="غيّر العلامة أو حالة المراجعة."/>:
      <div className="option-draft-list">{visible.map(row=><article className="option-draft-row" key={row.product_id}>
        <label className="option-draft-check"><input type="checkbox" checked={selected.includes(row.product_id)} onChange={()=>toggle(row.product_id)}/></label>
        <div className="option-draft-copy">
          <div className="row-between"><b>{row.store_name} · {row.product_name}</b><span className={"status "+(row.approval_status==="approved_for_import"?"status-approved":row.approval_status==="rejected"?"status-rejected":"status-pending")}>{row.approval_status==="approved_for_import"?"معتمد للاستيراد":row.approval_status==="rejected"?"مرفوض":"قيد المراجعة"}</span></div>
          <strong>{row.jib_price_text||"السعر غير ثابت"} DH</strong>
          <small>{row.category||"بدون فئة"} · إضافة JIB {money(row.jib_addon_mad)} · {row.price_kind==="range"?"نطاق سعري":"سعر ثابت"}</small>
          <small>التخصيصات: {row.customization_status==="approved"?"معتمدة":row.customization_status==="drafts_present"?"توجد مسودات ("+row.option_draft_count+")":"لم تُسجّل بعد"} · أسعار خيارات تحتاج تأكيد: {row.needs_price_count||0}</small>
          <small>اعتماد العلامة: {row.store_approval_status==="approved_for_import"?"معتمدة للاستيراد":"لم تعتمد بعد"} · الصور: {row.image_rights_status==="original_required"?"تحتاج إذن/صورة أصلية":row.image_rights_status}</small>
          {row.import_note&&<p>{row.import_note}</p>}
          <label className="catalog-image-upload">رفع صورة أصلية بإذن صاحبها (كاميرا أو معرض)
            <input type="file" accept="image/*" capture="environment" disabled={busy} onChange={event=>{const file=event.target.files?.[0];if(file)uploadImage(row.product_id,file);event.target.value="";}}/>
          </label>
        </div>
      </article>)}</div>}
    <div className="option-draft-pagination">
      <button className="secondary" disabled={page===0} onClick={()=>setPage(v=>Math.max(0,v-1))}>السابق</button>
      <span>صفحة {page+1} من {pages} · {filtered.length} نتيجة</span>
      <button className="secondary" disabled={page+1>=pages} onClick={()=>setPage(v=>Math.min(pages-1,v+1))}>التالي</button>
    </div>
    <p className="muted-note">موافقة المنتج في هذه القائمة تحفظه في staging فقط. لا يصبح قابلاً للطلب قبل اعتماد العلامة والفرع، وربط السعر المؤكد وصورة مرخصة.</p>
  </section>;
}

function OptionDraftReview({rows,review,busy}){
  const [statusFilter,setStatusFilter]=useState("needs_price");
  const [search,setSearch]=useState("");
  const [selected,setSelected]=useState([]);
  const [page,setPage]=useState(0);
  const pageSize=15;
  const statusLabels={
    needs_price:"ينتظر السعر",
    needs_confirmation:"ينتظر تأكيد المتجر/الربط",
    draft:"مسودة",
    approved:"اعتمده المدير — غير منشور",
    rejected:"مرفوض"
  };
  const filtered=(rows||[]).filter(row=>{
    const matchesStatus=statusFilter==="all"||row.review_status===statusFilter;
    const hay=[row.store_name,row.product_name,row.group_title,row.option_name,row.source_note].join(" ").toLocaleLowerCase("ar");
    return matchesStatus&&hay.includes(search.trim().toLocaleLowerCase("ar"));
  });
  const pages=Math.max(1,Math.ceil(filtered.length/pageSize));
  const visible=filtered.slice(page*pageSize,(page+1)*pageSize);
  const allVisibleSelected=visible.length>0&&visible.every(row=>selected.includes(row.id));
  function toggle(id){
    setSelected(current=>current.includes(id)?current.filter(x=>x!==id):[...current,id]);
  }
  function togglePage(){
    setSelected(current=>{
      if(allVisibleSelected)return current.filter(id=>!visible.some(row=>row.id===id));
      return [...new Set([...current,...visible.map(row=>row.id)])];
    });
  }
  function setFilter(value){setStatusFilter(value);setPage(0);setSelected([]);}
  return <section className="option-draft-review">
    <div className="section-title"><div><h3>مسودات تخصيصات المنتجات</h3><p>{rows.length} خياراً مقترحاً من ملف الأسعار والمنيو. لا يظهر أي منها للزبون قبل ربطه ومراجعته.</p></div></div>
    <div className="option-draft-toolbar">
      <button type="button" className="secondary" onClick={()=>downloadCsv("JIB-option-drafts.csv",["العلامة","المنتج","المجموعة","الخيار","نوع الاختيار","إجباري","الحد الأدنى","الحد الأقصى","فرق السعر","الحالة","المصدر/الملاحظة"],filtered.map(row=>[row.store_name,row.product_name,row.group_title,row.option_name,row.selection_type,row.is_required,row.min_select,row.max_select,row.price_delta_mad,row.review_status,row.source_note]))}>تصدير مسودات CSV لفتحها في Excel</button>
      <input value={search} onChange={event=>{setSearch(event.target.value);setPage(0);}} placeholder="ابحث عن العلامة أو المنتج أو الخيار…"/>
      <select value={statusFilter} onChange={event=>setFilter(event.target.value)}>
        <option value="needs_price">ينتظر السعر</option>
        <option value="needs_confirmation">ينتظر التأكيد</option>
        <option value="draft">مسودة</option>
        <option value="approved">معتمد — غير منشور</option>
        <option value="rejected">مرفوض</option>
        <option value="all">كل الحالات</option>
      </select>
    </div>
    <div className="option-draft-bulk">
      <label><input type="checkbox" checked={allVisibleSelected} onChange={togglePage}/> تحديد عناصر الصفحة ({visible.length})</label>
      <span>{selected.length} محدد</span>
      <div className="row-actions">
        <button className="secondary" disabled={busy||!selected.length||selected.some(id=>rows.find(r=>r.id===id)?.price_delta_mad==null)} onClick={()=>review(selected,"approved")}>اعتماد المسودات المحددة</button>
        <button className="danger" disabled={busy||!selected.length} onClick={()=>review(selected,"rejected")}>رفض</button>
      </div>
    </div>
    {!filtered.length?<EmptyState title="لا توجد مسودات بهذا الفلتر" body="غيّر حالة المراجعة أو عبارة البحث."/>:
      <div className="option-draft-list">{visible.map(row=><article className="option-draft-row" key={row.id}>
        <label className="option-draft-check"><input type="checkbox" checked={selected.includes(row.id)} onChange={()=>toggle(row.id)}/></label>
        <div className="option-draft-copy">
          <div className="row-between"><b>{row.store_name} · {row.product_name}</b><span className={"status "+(row.review_status==="approved"?"status-approved":row.review_status==="rejected"?"status-rejected":"status-pending")}>{statusLabels[row.review_status]||row.review_status}</span></div>
          <strong>{row.group_title}: {row.option_name}</strong>
          <small>{row.price_delta_mad==null?"فرق السعر غير محدد":("فرق السعر: "+money(row.price_delta_mad))} · {row.selection_type==="multiple"?"اختيارات متعددة":"اختيار واحد"} · {row.is_required?"إجباري":"اختياري"}</small>
          {row.source_note&&<p>{row.source_note}</p>}
        </div>
      </article>)}</div>}
    <div className="option-draft-pagination">
      <button className="secondary" disabled={page===0} onClick={()=>setPage(v=>Math.max(0,v-1))}>السابق</button>
      <span>صفحة {page+1} من {pages} · {filtered.length} نتيجة</span>
      <button className="secondary" disabled={page+1>=pages} onClick={()=>setPage(v=>Math.min(pages-1,v+1))}>التالي</button>
    </div>
    <p className="muted-note">اعتماد المسودة يسجل قرار المراجعة فقط؛ لا يحولها إلى خيار تشغيلي ولا ينشر سعراً قبل ربطها بمنتج وفرع معتمد ومراجعة سعره.</p>
  </section>;
}

function ManagerOrderActions({order,couriers,assign,updateStatus,busy}){
  const [selected,setSelected]=useState("");
  const [reason,setReason]=useState("");
  const [nextStatus,setNextStatus]=useState(order.status);
  const available=(couriers||[]).filter(c=>c.is_approved&&c.is_online);
  const canReassign=["placed","accepted","assigned","arrived_at_store"].includes(order.status);
  const statuses=[
    ["placed","تم الطلب"],["accepted","مقبول"],["assigned","أُسند للمندوب"],
    ["arrived_at_store","وصل للمحل"],["shopping","قيد الشراء"],
    ["paid_at_cashier","تم الدفع"],["en_route","في الطريق"],
    ["awaiting_customer_decision","بانتظار قرار الزبون"],["delivered","تم التسليم"],["cancelled","ملغى"]
  ];
  const deliveredBlocked=nextStatus==="delivered"&&!["collected","reconciled"].includes(order.payment_status);
  return <div className="manager-order-actions">
    {canReassign&&<div className="manual-courier-assignment">
      <label>{order.courier_id?"إعادة إسناد لمندوب متصل":"إسناد يدوي لمندوب متصل"}
        <select value={selected} onChange={event=>setSelected(event.target.value)}>
          <option value="">اختر المندوب</option>
          {available.map(c=><option key={c.user_id} value={c.user_id}>{c.legal_name||c.user_id.slice(0,8)} · {c.city}</option>)}
        </select>
      </label>
      <button type="button" className="secondary small-button" disabled={busy||!selected||selected===order.courier_id||reason.trim().length<5} onClick={()=>assign(order.id,selected,reason)}>{order.courier_id?"إعادة إسناد":"إسناد الطلب"}</button>
    </div>}
    <label>تغيير الحالة
      <select value={nextStatus} onChange={event=>setNextStatus(event.target.value)}>
        {statuses.map(([value,label])=><option key={value} value={value}>{label}</option>)}
      </select>
    </label>
    <label>سبب التعديل / الإلغاء (إجباري)
      <textarea rows={2} maxLength={300} value={reason} onChange={event=>setReason(event.target.value)} placeholder="اكتب السبب الذي سيُحفظ في سجل الطلب."/>
    </label>
    {deliveredBlocked&&<small className="muted-note">لا يمكن وضع «تم التسليم» قبل تسجيل تحصيل COD.</small>}
    <button type="button" className={nextStatus==="cancelled"?"danger":"secondary"} disabled={busy||nextStatus===order.status||reason.trim().length<5||deliveredBlocked} onClick={()=>updateStatus(order.id,nextStatus,reason)}>حفظ الحالة</button>
  </div>;
}

function ReviewList({title,rows,getName,getExtra,review,busy}){
  const pending=rows.filter(row=>row.status==="pending");
  return <div className="review-section"><div className="section-title"><div><h3>{title}</h3><p>{pending.length} قيد المراجعة</p></div></div>
    {!pending.length?<p className="muted-note">لا توجد عناصر قيد المراجعة.</p>:<div className="simple-list">{pending.map(row=><div className="list-row" key={row.id}><div><b>{getName(row)}</b><small>{getExtra(row)}</small></div><div className="row-actions"><button className="secondary" disabled={busy} onClick={()=>review(row.id,"approved")}>اعتماد</button><button className="danger" disabled={busy} onClick={()=>review(row.id,"rejected")}>رفض</button></div></div>)}</div>}
  </div>;
}

export default ManagerScreen;
