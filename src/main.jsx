import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
const JibV2Review = lazy(()=>import("./JibV2Review.jsx"));
const LegalPages = lazy(()=>import("./LegalPages.jsx"));
import { createRoot } from "react-dom/client";
import { Bell } from "lucide-react";
import { supabase, supabaseConfigured } from "./lib/supabase.js";
import { canManageStoreCatalog, getWorkspaceRecoveryPath, isValidContactPhone, resolveWorkspace } from "./lib/workspaces.js";
import "./styles.css";

const CATEGORIES = [
  ["all","الكل"],["restaurant","مطاعم"],["cafe","مقاهي"],["grocery","بقالة"],["bakery","مخبزة"],
  ["pharmacy","صيدلية"],["retail","متاجر"],["other","أخرى"]
];
const CATEGORY_LABEL = Object.fromEntries(CATEGORIES);
const STATUS_LABEL = {
  pending:"قيد المراجعة",approved:"معتمد",rejected:"مرفوض",suspended:"موقوف",
  placed:"تم الطلب — بانتظار الإسناد",accepted:"قبله المتجر",assigned:"أُسند للمندوب",arrived_at_store:"وصل المندوب للفرع",shopping:"المندوب يشتري من المتجر",paid_at_cashier:"تم الدفع في الكاشير",en_route:"في الطريق",awaiting_customer_decision:"بانتظار قرارك",picked_up:"في الطريق",delivered:"تم التسليم",cancelled:"ملغى",refunded:"مسترجع"
};
const money = (value) => new Intl.NumberFormat("ar-MA",{style:"currency",currency:"MAD",maximumFractionDigits:2}).format(Number(value || 0));
const errorText = (error) => {
  const message = String(error?.message || error || "وقع خطأ غير متوقع");
  const known = {
    AUTH_REQUIRED:"سجّل الدخول أولاً.",
    ADMIN_REQUIRED:"هذا الإجراء متاح لمدير JIB المعتمد فقط.",
    STORE_NAME_REQUIRED:"أدخل اسم المتجر.",
    INVALID_STORE_CATEGORY:"اختر تصنيفاً صحيحاً.",
    BRANCH_NOT_AVAILABLE:"هذا الفرع غير متاح للطلب حالياً.",
    PRODUCT_NOT_AVAILABLE:"أحد المنتجات لم يعد متاحاً أو تغيّر اعتماده. حدّث السلة.",
    PRODUCT_NOT_APPROVED:"هذا المنتج غير معتمد للطلب حالياً.",
    PRICE_CHANGED:"تغير سعر أحد المنتجات منذ فتح السلة. حدّث الصفحة وراجع الإجمالي الجديد.",
    DELIVERY_FEE_CHANGED:"تغيرت رسوم التوصيل. حدّث الصفحة لمراجعة المبلغ الجديد.",
    DELIVERY_PRICING_NOT_CONFIGURED:"لم يحدد المدير رسوم التوصيل بعد؛ لا يمكن تأكيد الطلب قبل ضبطها.",
    COURIER_COMPENSATION_NOT_CONFIGURED:"لم يعتمد JIB أجرة المندوب بعد؛ تأكيد الطلبات متوقف حتى اعتمادها.",
    PRICE_NOT_VERIFIED:"سعر هذا المنتج غير مؤكد لهذا الفرع؛ لا يمكن طلبه حالياً.",
    INVALID_PRODUCT_OPTION_SELECTION:"راجع الاختيارات المطلوبة لهذا المنتج.",
    INVALID_PRODUCT_OPTION:"أحد اختيارات المنتج غير صالح أو لم يعد متاحاً.",
    DUPLICATE_OPTION_SELECTION:"تم اختيار الخيار نفسه أكثر من مرة؛ حدّث اختيارات المنتج.",
    VALID_DELIVERY_LOCATION_REQUIRED:"نحتاج إلى موقع توصيل صالح لإرسال الطلب.",
    CUSTOMER_PHONE_REQUIRED:"أدخل رقم هاتف صالحاً في حسابك قبل الطلب.",
    MINIMUM_ORDER_NOT_MET:"الحد الأدنى للطلب هو 69 درهماً قبل رسوم التوصيل.",
    COD_NOT_READY_FOR_RECONCILIATION:"لا يمكن مطابقة COD قبل إتمام التسليم وتحصيل المبلغ من الزبون.",
    COURIER_NOT_APPROVED:"حساب المندوب ما زال ينتظر اعتماد الإدارة.",
    COURIER_KYC_DOCUMENT_REQUIRED:"لا يمكن اعتماد المندوب قبل إرفاق وثيقة الهوية.",
    KYC_DOCUMENT_NOT_UPLOADED:"لم يتم رفع وثيقة الهوية الخاصة بك بشكل صحيح.",
    LEGAL_NAME_REQUIRED:"أدخل الاسم الكامل كما يظهر في الوثيقة.",
    OWN_KYC_DOCUMENT_PATH_REQUIRED:"مسار وثيقة الهوية غير صالح.",
    COURIER_NOT_ONLINE:"فعّل حالة الاتصال قبل إرسال الموقع.",
    ORDER_NOT_AVAILABLE_TO_MERCHANT:"الطلب غير متاح أو سبق أن عالجه المتجر.",
    ORDER_NOT_ASSIGNED_TO_YOU:"هذا الطلب غير مسند إلى حسابك.",
    INVALID_ORDER_STATE_TRANSITION:"حالة الطلب لا تسمح بهذه الخطوة.",
    INVALID_CASHIER_PRICE:"أدخل سعراً صحيحاً من فاتورة الكاشير.",
    ORDER_ITEM_NOT_FOUND:"الصنف غير موجود داخل هذا الطلب.",
    CASHIER_PRICES_INCOMPLETE:"أكمل تسجيل أسعار الكاشير لكل الأصناف قبل تأكيد الفاتورة.",
    CUSTOMER_DECISION_PENDING:"ينتظر الطلب قرار الزبون قبل تأكيد الشراء.",
    RECEIPT_FILE_NOT_UPLOADED:"لم يتم العثور على ملف الفاتورة المرفوع.",
    INVALID_RECEIPT_PATH:"مسار الفاتورة غير صالح.",
    INVALID_CASHIER_TOTAL:"أدخل إجمالي فاتورة صحيحاً.",
    RECEIPT_TOTAL_DOES_NOT_MATCH_ITEMS:"إجمالي الفاتورة لا يطابق مجموع أسعار الأصناف المسجلة. راجع الأسعار أو سجّل الأكياس كأصناف في الطلب.",
    INVALID_CUSTOMER_DECISION:"اختر قراراً صحيحاً بشأن فرق السعر.",
    ADJUSTMENT_NOT_PENDING:"تمت معالجة قرار فرق السعر بالفعل.",
    ORDER_NOT_OWNED_BY_CUSTOMER:"هذا الطلب لا يتبع حسابك.",
    REPLACEMENT_PRODUCT_REQUIRED:"اختر المنتج البديل أولاً.",
    REPLACEMENT_PRODUCT_NOT_AVAILABLE:"المنتج البديل غير متاح أو غير معتمد."
  };
  const key = Object.keys(known).find((candidate) => message.includes(candidate));
  return key ? known[key] : message.replace(/^.*?ERROR:\s*/,"");
};
const ROUTE_ROLE = resolveWorkspace(window.location.pathname);
const PREVIEW_READ_ONLY = import.meta.env.VITE_JIB_PREVIEW_READ_ONLY === "true";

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
    const parts=Object.fromEntries(new Intl.DateTimeFormat("en-US",{
      timeZone:tz,weekday:"short",hour:"2-digit",minute:"2-digit",hourCycle:"h23"
    }).formatToParts(probe).map(part=>[part.type,part.value]));
    const key=dayMap[parts.weekday];
    const schedule=hours[key];
    if(!schedule||schedule.closed)continue;
    const [openH,openM]=String(schedule.open||"").split(":").map(Number);
    const [closeH,closeM]=String(schedule.close||"").split(":").map(Number);
    if(!Number.isFinite(openH)||!Number.isFinite(openM)||!Number.isFinite(closeH)||!Number.isFinite(closeM))continue;
    const openMinutes=openH*60+openM;
    const currentMinutes=Number(parts.hour)*60+Number(parts.minute);
    if(offset===0&&currentMinutes<openMinutes)return "يفتح اليوم "+String(schedule.open);
    if(offset>0){
      const dayName=new Intl.DateTimeFormat("ar-MA",{timeZone:tz,weekday:"long"}).format(probe);
      return "يفتح "+dayName+" "+String(schedule.open);
    }
  }
  return "ساعات العمل غير محددة";
}

function extractGoogleMapsCoordinates(input){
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
      if(Number.isFinite(latitude)&&Number.isFinite(longitude)&&latitude>=-90&&latitude<=90&&longitude>=-180&&longitude<=180){
        return {latitude,longitude};
      }
    }
  }
  return null;
}

async function compressCatalogImageToWebP(file){
  if(!file||!String(file.type||"").startsWith("image/"))throw new Error("اختر صورة صحيحة من الكاميرا أو المعرض.");
  let bitmap;
  try{bitmap=await createImageBitmap(file);}
  catch(_error){throw new Error("تعذر قراءة الصورة. جرّب JPG أو PNG.");}
  try{
    const maxDimension=1600;
    const scale=Math.min(1,maxDimension/Math.max(bitmap.width,bitmap.height));
    const width=Math.max(1,Math.round(bitmap.width*scale));
    const height=Math.max(1,Math.round(bitmap.height*scale));
    const canvas=document.createElement("canvas");
    canvas.width=width;canvas.height=height;
    const ctx=canvas.getContext("2d",{alpha:false});
    if(!ctx)throw new Error("تعذر ضغط الصورة.");
    ctx.drawImage(bitmap,0,0,width,height);
    const blob=await new Promise(resolve=>canvas.toBlob(resolve,"image/webp",0.82));
    if(!blob||blob.type!=="image/webp")throw new Error("المتصفح لم يتمكن من تحويل الصورة إلى WebP.");
    if(blob.size>5*1024*1024)throw new Error("الصورة أكبر من 5 MB بعد الضغط. اختر صورة أصغر.");
    return blob;
  }finally{bitmap.close?.();}
}

function App() {
  const [session,setSession] = useState(null);
  const [profile,setProfile] = useState(null);
  const [isAdmin,setIsAdmin] = useState(false);
  const [merchantStores,setMerchantStores] = useState([]);
  const [courier,setCourier] = useState(null);
  const role = ROUTE_ROLE;
  const [loading,setLoading] = useState(true);
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState("");
  const [authOpen,setAuthOpen] = useState(false);
  const [authMode,setAuthMode] = useState("signin");
  const [email,setEmail] = useState("");
  const [password,setPassword] = useState("");
  const [fullName,setFullName] = useState("");
  const [phone,setPhone] = useState("");
  const [profilePhone,setProfilePhone] = useState("");
  const [customerLocation,setCustomerLocation] = useState(null);
  const [customerLocationLabel,setCustomerLocationLabel] = useState("تحديد الموقع");
  const [locationPickerOpen,setLocationPickerOpen] = useState(false);
  const [notifications,setNotifications] = useState([]);
  const [notificationOpen,setNotificationOpen] = useState(false);
  const [menuOpen,setMenuOpen] = useState(false);
  const [notificationUnavailable,setNotificationUnavailable] = useState(false);
  const unreadNotifications=notifications.filter(item=>!item.read_at).length;
  const [screen,setScreen] = useState("home");
  const [stores,setStores] = useState([]);
  const [homeProducts,setHomeProducts] = useState([]);
  const [category,setCategory] = useState("all");
  const [search,setSearch] = useState("");
  const [selectedStore,setSelectedStore] = useState(null);
  const [branches,setBranches] = useState([]);
  const [products,setProducts] = useState([]);
  const [cart,setCart] = useState([]);
  const [customizingProduct,setCustomizingProduct] = useState(null);
  const [deliveryAddress,setDeliveryAddress] = useState("");
  const [customerDeliverySettings,setCustomerDeliverySettings] = useState(null);
  const [orders,setOrders] = useState([]);
  const [merchantOrders,setMerchantOrders] = useState([]);
  const [pendingProducts,setPendingProducts] = useState([]);
  const [pendingBranches,setPendingBranches] = useState([]);
  const [managerCouriers,setManagerCouriers] = useState([]);
  const [managerStores,setManagerStores] = useState([]);
  const [managerProducts,setManagerProducts] = useState([]);
  const [managerSettlements,setManagerSettlements] = useState([]);
  const [managerOrders,setManagerOrders] = useState([]);
  const [managerOptionDrafts,setManagerOptionDrafts] = useState([]);
  const [managerCatalogStaging,setManagerCatalogStaging] = useState([]);
  const [managerPendingImages,setManagerPendingImages] = useState([]);
  const [deliveryFee,setDeliveryFee] = useState("");
  const [deliveryFeeEnabled,setDeliveryFeeEnabled] = useState(false);
  const [courierCompensationModel,setCourierCompensationModel] = useState("unconfigured");
  const [courierAcceptanceDeadline,setCourierAcceptanceDeadline] = useState("60");
  const [courierOnline,setCourierOnline] = useState(false);
  const [courierJobs,setCourierJobs] = useState([]);
  const [availableCourierOrders,setAvailableCourierOrders] = useState([]);
  const [ledger,setLedger] = useState([]);
  const [walletSummary,setWalletSummary] = useState({delivery_balance_mad:0,cod_held_mad:0});
  const [locationWarning,setLocationWarning] = useState("");
  const [newStore,setNewStore] = useState({name:"",category:"restaurant",city:"Rabat",phone:"",description:""});
  const [newProduct,setNewProduct] = useState({name:"",price:"",category:"",description:"",image_url:""});
  const [newBranch,setNewBranch] = useState({name:"",address:"",city:"Rabat",latitude:"",longitude:""});
  const [courierForm,setCourierForm] = useState({legal_name:"",city:"Rabat",vehicle_type:"motorcycle"});
  const [kycFile,setKycFile] = useState(null);
  const [merchantStoreId,setMerchantStoreId] = useState("");
  const lastSentAt = useRef(0);
  const orderRequestRef = useRef(null);
  const lastLocationAtRef = useRef(null);
  const watchRef = useRef(null);
  const noticeTimer = useRef(null);

  const toast = useCallback((message) => {
    setNotice(message);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(()=>setNotice(""),5000);
  },[]);
  const guardWrite = () => {
    if (!PREVIEW_READ_ONLY) return false;
    toast("هذه معاينة JIB للقراءة فقط؛ لم يتم إرسال أي تغيير إلى قاعدة الاختبار.");
    return true;
  };
  useEffect(() => {
    orderRequestRef.current = null;
  },[cart,deliveryAddress]);

  function requestCustomerLocation(){
    setLocationPickerOpen(true);
  }

  async function getCurrentCustomerLocation(){
    if(!navigator.geolocation)throw new Error("هذا الجهاز لا يتيح تحديد الموقع.");
    const position=await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(
      resolve,reject,{enableHighAccuracy:true,timeout:20000,maximumAge:60000}
    ));
    return {latitude:position.coords.latitude,longitude:position.coords.longitude};
  }

  async function applyCustomerLocation(location,label){
    if(!Number.isFinite(Number(location?.latitude))||!Number.isFinite(Number(location?.longitude))){
      toast("اختر دبوساً صالحاً على الخريطة.");
      return;
    }
    const cleanLabel=String(label||"").trim();
    if(cleanLabel.length<2){toast("اكتب الحي أو المنطقة لتسمية موقع التوصيل.");return;}
    setBusy(true);
    try{
      const nextStores=await loadStores({
        latitude:Number(location.latitude),
        longitude:Number(location.longitude)
      });
      setCustomerLocation({latitude:Number(location.latitude),longitude:Number(location.longitude)});
      setCustomerLocationLabel(cleanLabel);
      if(selectedStore){
        const updated=nextStores?.find(store=>store.id===selectedStore.id);
        const openBranches=(updated?.approvedOpenBranches||[]).filter(branch=>branch.is_open_now);
        const nearest=openBranches.slice().sort((a,b)=>Number(a.distance_km)-Number(b.distance_km))[0]||null;
        const previousBranchId=selectedStore.nearestBranch?.id;
        if(nearest?.id!==previousBranchId){
          if(cart.length)setCart([]);
          toast(nearest
            ?"تغيّر الفرع الأقرب. أفرغنا السلة القديمة حتى تُحمّل أسعار الفرع الجديد."
            :"لا يوجد فرع مفتوح لهذا المتجر قرب موقعك الجديد. أُفرغت السلة.");
        }else{
          toast("تم تحديث موقع التوصيل. الفرع الأقرب لم يتغير.");
        }
        setSelectedStore(updated?{...updated,nearestBranch:nearest}:null);
        if(!updated)setScreen("home");
      }else{
        toast("تم تحديد موقع التوصيل. رتبنا المتاجر حسب أقرب فرع مفتوح ومعتمد.");
      }
      setLocationPickerOpen(false);
    }catch(error){
      toast(errorText(error));
    }finally{setBusy(false);}
  }

  const loadNotifications = useCallback(async () => {
    if(role!=="customer"||!session||notificationUnavailable||!supabaseConfigured)return;
    const {data,error}=await supabase.from("notifications")
      .select("id,order_id,notification_type,title,body,read_at,created_at")
      .order("created_at",{ascending:false}).limit(25);
    if(error){
      setNotificationUnavailable(true);
      setNotifications([]);
      return;
    }
    setNotifications(data||[]);
  },[role,session,notificationUnavailable]);

  async function openNotification(item){
    setNotificationOpen(false);
    if(!item.read_at && !PREVIEW_READ_ONLY){
      const readAt=new Date().toISOString();
      const {error}=await supabase.from("notifications").update({read_at:readAt}).eq("id",item.id);
      if(!error)setNotifications(current=>current.map(row=>row.id===item.id?{...row,read_at:readAt}:row));
    }
    if(item.order_id)setScreen("orders");
  }

  useEffect(()=>{
    if(!session||!supabaseConfigured)return;
    const channel=supabase.channel("jib-user-notifications-"+session.user.id)
      .on("postgres_changes",{
        event:"INSERT",
        schema:"public",
        table:"notifications",
        filter:"user_id=eq."+session.user.id
      },payload=>{
        const item=payload.new||{};
        if(role==="customer"){
          setNotifications(current=>[item,...current.filter(row=>row.id!==item.id)].slice(0,25));
        }
        setNotificationOpen(true);
        toast(item.title||"لديك إشعار جديد من JIB");
        try{
          if(typeof navigator!=="undefined"&&navigator.vibrate)navigator.vibrate([120,60,120]);
          const AudioContextClass=window.AudioContext||window.webkitAudioContext;
          if(AudioContextClass){
            const context=new AudioContextClass();
            const oscillator=context.createOscillator();
            const gain=context.createGain();
            oscillator.type="sine";
            oscillator.frequency.setValueAtTime(880,context.currentTime);
            gain.gain.setValueAtTime(0.12,context.currentTime);
            oscillator.connect(gain);gain.connect(context.destination);
            oscillator.start();
            oscillator.stop(context.currentTime+0.18);
            oscillator.onended=()=>context.close();
          }
        }catch(_error){}
      })
      .subscribe();
    return ()=>{supabase.removeChannel(channel);};
  },[session,role,toast]);

  const loadCustomerDeliverySettings = useCallback(async () => {
    if (!supabaseConfigured) return;
    const {data,error}=await supabase.from("delivery_settings")
      .select("customer_delivery_fee_mad,delivery_fee_enabled,courier_compensation_model,courier_compensation_bands,courier_acceptance_deadline_seconds")
      .eq("singleton",true).maybeSingle();
    if(error){toast(errorText(error));setCustomerDeliverySettings(null);}
    else{
      setCustomerDeliverySettings(data||null);
      if(data){
        setDeliveryFee(data.delivery_fee_enabled?String(data.customer_delivery_fee_mad??""):"");
        setDeliveryFeeEnabled(Boolean(data.delivery_fee_enabled));
        setCourierCompensationModel(data.courier_compensation_model==="A"?"A":data.courier_compensation_model==="B"?"B":"unconfigured");
        setCourierAcceptanceDeadline(String(data.courier_acceptance_deadline_seconds??60));
      }
    }
  },[toast]);

  const loadStores = useCallback(async (location=null) => {
    if (!supabaseConfigured) return;
    const [{data,error},{data:productRows,error:productError}] = await Promise.all([
      supabase.from("stores").select("id,name,category,description,city,logo_url,status")
        .eq("status","approved").order("name").limit(100),
      supabase.from("products").select("id,store_id,name,description,price_mad,image_url")
        .eq("status","approved").eq("is_available",true)
        .order("name").limit(60)
    ]);
    let branchRows=[];
    let branchError=null;
    if(location?.latitude!=null && location?.longitude!=null){
      const nearby=await supabase.rpc("get_nearby_branches",{
        p_customer_latitude:location.latitude,
        p_customer_longitude:location.longitude,
        p_limit:300
      });
      branchRows=(nearby.data||[]).map(branch=>({
        ...branch,
        id:branch.branch_id,
        name:branch.branch_name,
        city:branch.branch_city,
        address:branch.branch_address,
        distanceKm:Number(branch.distance_km),
        is_open:branch.is_open_now,
        is_open_now:branch.is_open_now,
        opening_hours:branch.opening_hours,
        hours_mode:branch.hours_mode,
        timezone:branch.timezone,
        availability_override:branch.availability_override,
        maps_url:branch.maps_url,
        has_verified_products:branch.has_verified_products,
        verified_product_count:branch.verified_product_count
      }));
      branchError=nearby.error;
    }
    const mappedStores=(data || []).map(store => ({
      ...store,
      approvedOpenBranches: branchRows.filter(branch => branch.store_id === store.id),
      productPreviews: (productRows || []).filter(product => product.store_id === store.id).slice(0,3)
    }));
    if (error) toast(errorText(error)); else setStores(mappedStores);
    if (productError) toast(errorText(productError)); else setHomeProducts(productRows || []);
    if (branchError) toast(errorText(branchError));
    return mappedStores;
  },[toast]);

  const loadBootstrap = useCallback(async (user) => {
    if (!supabaseConfigured || !user) {
      setProfile(null); setProfilePhone(""); setIsAdmin(false); setMerchantStores([]); setCourier(null);
      setCourierOnline(false); await Promise.all([loadStores(customerLocation),loadCustomerDeliverySettings()]); return;
    }
    const [p,a,m,c] = await Promise.all([
      supabase.from("profiles").select("id,full_name,phone,avatar_url").eq("id",user.id).maybeSingle(),
      supabase.from("admin_users").select("user_id").eq("user_id",user.id).maybeSingle(),
      supabase.from("store_members").select("store_id,member_role").eq("user_id",user.id),
      supabase.from("courier_profiles").select("user_id,legal_name,identity_document_path,kyc_status,kyc_review_note,city,vehicle_type,is_approved,is_online,last_seen_at,current_latitude,current_longitude").eq("user_id",user.id).maybeSingle()
    ]);
    if (p.error) toast(errorText(p.error));
    setProfile(p.data || null);
    setProfilePhone(p.data?.phone || "");
    setIsAdmin(Boolean(a.data));
    const memberIds = (m.data || []).map((row)=>row.store_id);
    if (memberIds.length) {
      const {data:owned,error} = await supabase.from("stores").select("id,name,category,status,city").in("id",memberIds).order("name");
      if (error) toast(errorText(error));
      setMerchantStores(owned || []);
    } else setMerchantStores([]);
    setCourier(c.data || null);
    if (c.data) setCourierForm(current=>({
      ...current,
      legal_name:c.data.legal_name || current.legal_name,
      city:c.data.city || current.city,
      vehicle_type:c.data.vehicle_type || current.vehicle_type
    }));
    setCourierOnline(Boolean(c.data?.is_online));
    await Promise.all([loadStores(customerLocation),loadCustomerDeliverySettings()]);
  },[loadStores,loadCustomerDeliverySettings,toast,customerLocation]);

  async function refreshWorkspaceStatus(){
    if(!session||!supabaseConfigured)return;
    if(role==="merchant"){
      const {data:members,error}=await supabase.from("store_members").select("store_id").eq("user_id",session.user.id);
      if(error)return;
      const ids=(members||[]).map(row=>row.store_id);
      if(!ids.length){setMerchantStores([]);return;}
      const {data,error:storesError}=await supabase.from("stores").select("id,name,category,status,city").in("id",ids).order("name");
      if(!storesError)setMerchantStores(data||[]);
    }else if(role==="courier"){
      const {data,error}=await supabase.from("courier_profiles")
        .select("user_id,legal_name,identity_document_path,kyc_status,kyc_review_note,city,vehicle_type,is_approved,is_online,last_seen_at")
        .eq("user_id",session.user.id).maybeSingle();
      if(!error){setCourier(data||null);setCourierOnline(Boolean(data?.is_online));}
    }
  }

  useEffect(()=>{
    if(!session||(role!=="merchant"&&role!=="courier"))return;
    refreshWorkspaceStatus();
    const timer=setInterval(refreshWorkspaceStatus,15000);
    return ()=>clearInterval(timer);
  },[role,session]);

  useEffect(() => {
    if (!supabaseConfigured) { setLoading(false); return; }
    let active = true;
    supabase.auth.getSession().then(async ({data,error}) => {
      if (error) toast(errorText(error));
      if (!active) return;
      setSession(data.session);
      await loadBootstrap(data.session?.user);
      if (active) setLoading(false);
    }).catch((error)=>{if(active){toast(errorText(error));setLoading(false);}});
    const {data:{subscription}} = supabase.auth.onAuthStateChange((_event,nextSession) => {
      if (!active) return;
      if(_event==="PASSWORD_RECOVERY"){setAuthMode("newpassword");setEmail(nextSession?.user?.email||"");setPassword("");setAuthOpen(true);}
      setSession(nextSession);
      queueMicrotask(()=>loadBootstrap(nextSession?.user));
    });
    return () => { active=false; subscription.unsubscribe(); if(noticeTimer.current) clearTimeout(noticeTimer.current); };
  },[loadBootstrap,toast]);

  useEffect(()=>{
    if(!session||role!=="customer"){setNotifications([]);setNotificationOpen(false);return undefined;}
    loadNotifications();
    if(notificationUnavailable)return undefined;
    const timer=setInterval(loadNotifications,20000);
    return ()=>clearInterval(timer);
  },[role,session,loadNotifications,notificationUnavailable]);

  useEffect(() => {
    if ("serviceWorker" in navigator) navigator.serviceWorker.register("/sw.js").catch(()=>{});
  },[]);

  useEffect(() => {
    if (!selectedStore || !supabaseConfigured) { setBranches([]); setProducts([]); return; }
    let active = true;
    setBranches(selectedStore.approvedOpenBranches||[]);
    supabase.from("products")
      .select("id,name,description,category,price_mad,image_url,is_available,price_snapshots(id,branch_id,reference_price_mad,jib_addon_mad,price_kind,verification_status,observed_at),product_option_groups(id,title,selection_type,is_required,min_select,max_select,display_order,product_options(id,name,price_delta_mad,is_active,display_order))")
      .eq("store_id",selectedStore.id)
      .eq("status","approved")
      .eq("is_available",true)
      .order("name")
      .then(({data,error})=>{
        if (!active) return;
        if (error) toast(errorText(error)); else setProducts(data || []);
        setCart((current)=>current.filter((item)=>item.store_id===selectedStore.id));
      });
    return ()=>{active=false;};
  },[selectedStore,toast]);

  useEffect(() => {
    if (screen !== "orders" || !session || !supabaseConfigured) return;
    let active=true;
    const load=async()=>{
      let result=await supabase.from("orders").select("id,status,subtotal_mad,delivery_fee_mad,total_mad,created_at,delivery_address,store_id,branch_id,courier_fee_mad,payment_status,order_items(id,product_id,product_name_snapshot,quantity,line_total_mad,customization_snapshot),order_adjustments(id,order_item_id,reason,jib_unit_price_mad,cashier_unit_price_mad,difference_per_unit_mad,quantity,line_difference_mad,customer_decision)")
        .eq("customer_id",session.user.id).order("created_at",{ascending:false}).limit(50);
      if(result.error){
        result=await supabase.from("orders").select("id,status,subtotal_mad,delivery_fee_mad,total_mad,created_at,delivery_address,store_id,branch_id,courier_fee_mad,payment_status,order_items(id,product_id,product_name_snapshot,quantity,line_total_mad,customization_snapshot)")
          .eq("customer_id",session.user.id).order("created_at",{ascending:false}).limit(50);
      }
      if (!active) return;
      if(result.error) toast(errorText(result.error)); else setOrders(result.data||[]);
    };
    load();
    const timer=setInterval(load,15000);
    return ()=>{active=false;clearInterval(timer);};
  },[screen,session,toast]);

  useEffect(() => {
    if (PREVIEW_READ_ONLY || !courierOnline || !session || !supabaseConfigured) return;
    if (!("geolocation" in navigator)) { setLocationWarning("هذا الجهاز لا يتيح تحديد الموقع."); return; }
    setLocationWarning("");
    const reportLocation = async (position) => {
      const now=Date.now();
      lastLocationAtRef.current=now;
      if (now-lastSentAt.current<20000) return;
      lastSentAt.current=now;
      const {latitude,longitude,accuracy}=position.coords;
      const {error}=await supabase.rpc("courier_heartbeat",{p_latitude:latitude,p_longitude:longitude,p_accuracy_m:accuracy ?? null});
      if(error) setLocationWarning(errorText(error));
      else setLocationWarning("");
    };
    const locationError = (error) => {
      setLocationWarning(error.code===1?"لم تسمح بإذن الموقع؛ أوقفنا التتبع.": "تعذر تحديث موقع المندوب.");
    };
    navigator.geolocation.getCurrentPosition(reportLocation,locationError,{enableHighAccuracy:true,maximumAge:0,timeout:20000});
    watchRef.current=navigator.geolocation.watchPosition(reportLocation,locationError,{enableHighAccuracy:true,maximumAge:10000,timeout:20000});
    const heartbeatTimer=setInterval(()=>{
      navigator.geolocation.getCurrentPosition(reportLocation,locationError,{enableHighAccuracy:true,maximumAge:0,timeout:15000});
    },25000);
    const staleTimer=setInterval(()=>{
      if(lastLocationAtRef.current && Date.now()-lastLocationAtRef.current>60000) setLocationWarning("لم يصل تحديث موقع منذ أكثر من 60 ثانية. تحقق من GPS والاتصال.");
    },10000);
    return ()=>{
      if(watchRef.current!==null) navigator.geolocation.clearWatch(watchRef.current);
      watchRef.current=null; clearInterval(heartbeatTimer);clearInterval(staleTimer);
    };
  },[courierOnline,session]);



  async function submitAuth(event) {
    event.preventDefault(); if(!supabaseConfigured)return;
    if(PREVIEW_READ_ONLY && authMode!=="signin"){guardWrite();return;}
    setBusy(true);
    try {
      if(authMode==="reset"){
        const recoveryPath=getWorkspaceRecoveryPath(role);
        const {error}=await supabase.auth.resetPasswordForEmail(email.trim(),{redirectTo:window.location.origin+recoveryPath});
        if(error) throw error;
        toast("إذا كان البريد مسجلاً، فسيصلك رابط آمن لإعادة تعيين كلمة المرور.");
        setAuthOpen(false);
      } else if(authMode==="newpassword"){
        const {error}=await supabase.auth.updateUser({password});
        if(error) throw error;
        toast("تم تحديث كلمة المرور بنجاح.");
        setAuthOpen(false);setAuthMode("signin");
      } else if(authMode==="signup"){
        const {data,error}=await supabase.auth.signUp({email:email.trim(),password,options:{data:{full_name:fullName.trim(),phone:phone.trim()||null}}});
        if(error) throw error;
        if(data.session) toast("تم إنشاء الحساب وتسجيل الدخول.");
        else toast("تم استلام التسجيل. افتح رابط التأكيد الذي وصلك بالبريد.");
        setAuthOpen(false);
      } else {
        const {error}=await supabase.auth.signInWithPassword({email:email.trim(),password});
        if(error) throw error;
        toast("تم تسجيل الدخول.");
        setAuthOpen(false);
      }
      setPassword("");
    } catch(error) { toast(errorText(error)); }
    finally { setBusy(false); }
  }

  async function saveProfilePhone(event){
    if(guardWrite())return;
    event.preventDefault();
    if(!session)return;
    const value=profilePhone.trim();
    if(!isValidContactPhone(value)){toast("أدخل رقم هاتف صحيحاً مع رمز البلد عند الحاجة.");return;}
    setBusy(true);
    try{
      const {data,error}=await supabase.from("profiles").update({phone:value}).eq("id",session.user.id).select("id,full_name,phone,avatar_url").single();
      if(error)throw error;
      setProfile(data);toast("تم حفظ رقم الهاتف. يمكنك الآن إتمام الطلبات.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

  async function signOut(){
    if(courierOnline) await supabase.rpc("courier_set_online",{p_online:false,p_latitude:null,p_longitude:null});
    const {error}=await supabase.auth.signOut();
    if(error) toast(errorText(error));
    setScreen("home");setSelectedStore(null);setCart([]);
    setCourierOnline(false);setSession(null);
    if(window.location.pathname!=="/") window.location.assign("/");
  }

  async function openStore(store){
    if(cart.length && cart[0].store_id!==store.id){
      toast("سلتك تحتوي طلباً من متجر آخر. أفرغ السلة أولاً قبل الانتقال.");
      return;
    }
    setSelectedStore(store);setScreen("store");
  }

  function addConfiguredProduct(product,optionIds=[],optionNames=[],customizationTotal=0,note="",editing=false){
    setCart((current)=>{
      const sameStore=current.length===0 || current[0].store_id===selectedStore?.id;
      if(!sameStore){toast("السلة مخصصة لمتجر واحد. أفرغ السلة قبل اختيار متجر آخر.");return current;}
      const existing=current.find((item)=>item.id===product.id);
      const nextPrice=Number(product.price_mad)+Number(customizationTotal||0);
      if(existing){
        const sameOptions=JSON.stringify([...(existing.option_ids||[])].sort())===JSON.stringify([...optionIds].sort());
        return current.map((item)=>item.id===product.id?{
          ...item,
          option_ids:optionIds,
          option_names:optionNames,
          customization_total_mad:Number(customizationTotal||0),
          note:String(note||"").trim(),
          price_mad:nextPrice,
          quantity:!editing&&sameOptions?Math.min(50,item.quantity+1):item.quantity
        }:item);
      }
      return [...current,{...product,store_id:selectedStore.id,option_ids:optionIds,option_names:optionNames,note:String(note||"").trim(),customization_total_mad:Number(customizationTotal||0),price_mad:nextPrice,quantity:1}];
    });
    toast(editing?"تم تعديل خيارات المنتج في السلة.":"تم تحديث المنتج واختياراته في السلة.");
  }
  function addToCart(product){
    setCustomizingProduct({product,initialOptionIds:[],initialNote:"",editing:false});
  }
  function editCartItem(item){
    const product=products.find(row=>row.id===item.id);
    if(!product){toast("تعذر تحميل خيارات هذا المنتج للتعديل.");return;}
    setCustomizingProduct({
      product,
      initialOptionIds:item.option_ids||[],
      initialNote:item.note||"",
      editing:true
    });
  }
  function changeQuantity(productId,delta){
    setCart((current)=>current.map((item)=>item.id===productId?{...item,quantity:item.quantity+delta}:item).filter((item)=>item.quantity>0));
  }
  const cartTotal=cart.reduce((sum,item)=>sum+Number(item.price_mad)*item.quantity,0);

  async function placeOrder(branchId){
    if(guardWrite())return;
    if(!session){setAuthOpen(true);toast("سجّل الدخول أولاً لإتمام الطلب.");return;}
    if(!customerLocation){toast("حدّد موقعك من الشريط العلوي قبل إتمام الطلب.");return;}
    if(!selectedStore || cart.length===0){toast("السلة فارغة.");return;}
    if(cartTotal<69){toast("الحد الأدنى للطلب هو 69 درهماً قبل رسوم التوصيل.");return;}
    if(deliveryAddress.trim().length<8){toast("أدخل عنوان التوصيل بالتفصيل.");return;}
    if(!branches.some((branch)=>branch.is_open)){toast("لا يوجد فرع مفتوح ومعتمد لهذا المتجر.");return;}
    const branch=branches.find((item)=>item.id===branchId&&item.is_open);
    if(!branch){toast("اختر فرعاً مفتوحاً.");return;}
    if(!navigator.geolocation){toast("يتطلب إتمام الطلب تحديد موقع التوصيل.");return;}
    setBusy(true);
    try{
      const position=await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:true,timeout:20000,maximumAge:30000}));
      const {latitude,longitude}=position.coords;
      setCustomerLocation({latitude,longitude});
      const requestSignature=JSON.stringify({
        branch_id:branch.id,
        address:deliveryAddress.trim(),
        items:cart.map((item)=>({product_id:item.id,quantity:item.quantity,option_ids:item.option_ids||[],note:item.note||""}))
      });
      if(!orderRequestRef.current||orderRequestRef.current.signature!==requestSignature){
        orderRequestRef.current={signature:requestSignature,id:crypto.randomUUID()};
      }
      const {data,error}=await supabase.rpc("create_order_idempotent",{
        p_request_id:orderRequestRef.current.id,
        p_branch_id:branch.id,
        p_delivery_address:deliveryAddress.trim(),
        p_customer_latitude:latitude,
        p_customer_longitude:longitude,
        p_expected_delivery_fee:Number(customerDeliverySettings.customer_delivery_fee_mad),
        p_items:cart.map((item)=>({product_id:item.id,quantity:item.quantity,option_ids:item.option_ids||[],note:item.note||null}))
      });
      if(error) throw error;
      orderRequestRef.current=null;
      setCart([]);setDeliveryAddress("");setScreen("orders");
      toast("تم إرسال طلبك. ستظهر حالته في طلباتي.");
    }catch(error){toast(error.code===1?"اسمح بالوصول إلى الموقع لإتمام الطلب.":errorText(error));}
    finally{setBusy(false);}
  }

  async function requestStore(event){
    if(guardWrite())return;
    event.preventDefault();setBusy(true);
    try{
      const {error}=await supabase.rpc("request_store",{
        p_name:newStore.name,p_category:newStore.category,p_description:newStore.description,p_phone:newStore.phone,p_city:newStore.city
      });
      if(error) throw error;
      setNewStore({name:"",category:"restaurant",city:"Rabat",phone:"",description:""});
      toast("وصل طلب المتجر إلى JIB Manager للمراجعة. لن يظهر للزبائن قبل الموافقة.");window.location.assign("/merchant");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

  async function addProduct(event){
    if(guardWrite())return;
    event.preventDefault();if(!merchantStoreId)return;
    if(!canManageStoreCatalog(merchantStores.find(store=>store.id===merchantStoreId)?.status)){toast("لا يمكن إضافة منتجات قبل اعتماد المتجر.");return;}
    const name=newProduct.name.trim(),price=Number(newProduct.price);
    if(name.length<2||name.length>120||!Number.isFinite(price)||price<=0){toast("تحقق من اسم المنتج والسعر؛ الاسم من حرفين والسعر أكبر من صفر.");return;}
    setBusy(true);
    try{
      const {error}=await supabase.from("products").insert({
        store_id:merchantStoreId,name,price_mad:price,
        category:newProduct.category.trim()||null,description:newProduct.description.trim()||null,
        image_url:newProduct.image_url.trim()||null
      });
      if(error)throw error;
      setNewProduct({name:"",price:"",category:"",description:"",image_url:""});
      toast("أُرسل المنتج للمراجعة. لن يظهر قبل اعتماده.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

  async function setMerchantProductAvailable(productId,isAvailable){
    if(guardWrite())return;
    if(!canManageStoreCatalog(merchantStores.find(store=>store.id===merchantStoreId)?.status)){
      toast("لا يمكن تعديل المنتجات قبل اعتماد المتجر.");
      return;
    }
    setBusy(true);
    try{
      const {error}=await supabase.from("products").update({is_available:isAvailable})
        .eq("id",productId).eq("store_id",merchantStoreId);
      if(error)throw error;
      await loadMerchant();
      toast(isAvailable?"تم تفعيل المنتج للبيع.":"تم إيقاف المنتج مؤقتاً.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

  async function setMerchantBranchOpen(branchId,isOpen){
    if(guardWrite())return;
    if(!canManageStoreCatalog(merchantStores.find(store=>store.id===merchantStoreId)?.status)){toast("لا يمكن تعديل الفروع قبل اعتماد المتجر.");return;}
    setBusy(true);
    try{
      const {error}=await supabase.from("store_branches").update({is_open:isOpen}).eq("id",branchId);
      if(error)throw error;
      await loadMerchant();toast(isOpen?"تم فتح الفرع المعتمد.":"تم إغلاق الفرع.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

  async function addBranch(event){
    if(guardWrite())return;
    event.preventDefault();if(!merchantStoreId)return;
    if(!canManageStoreCatalog(merchantStores.find(store=>store.id===merchantStoreId)?.status)){toast("لا يمكن إضافة فروع قبل اعتماد المتجر.");return;}
    const name=newBranch.name.trim(),address=newBranch.address.trim(),city=newBranch.city.trim();
    const latitude=Number(newBranch.latitude),longitude=Number(newBranch.longitude);
    if(name.length<2||name.length>100||address.length<5||!city||!Number.isFinite(latitude)||latitude < -90||latitude > 90||!Number.isFinite(longitude)||longitude < -180||longitude > 180){
      toast("تحقق من اسم الفرع والعنوان والمدينة وإحداثيات الموقع.");
      return;
    }
    setBusy(true);
    try{
      const {error}=await supabase.from("store_branches").insert({
        store_id:merchantStoreId,name,address,city,latitude,longitude
      });
      if(error)throw error;
      setNewBranch({name:"",address:"",city:"Rabat",latitude:"",longitude:""});
      toast("أُرسل الفرع للمراجعة. سيظهر للزبائن بعد اعتماده وفتحه.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

  async function loadMerchant(){
    if(!merchantStoreId)return;
    const [ordersResult,productsResult,branchesResult]=await Promise.all([
      (async()=>{
        return await supabase.from("orders")
          .select("id,status,subtotal_mad,delivery_fee_mad,total_mad,created_at,delivery_address,branch_id,payment_status,customer_phone,fulfillment_mode_snapshot,order_items(product_name_snapshot,quantity,line_total_mad)")
          .eq("store_id",merchantStoreId).eq("fulfillment_mode_snapshot","merchant_accept")
          .order("created_at",{ascending:false}).limit(50);
      })(),
      supabase.from("products").select("id,name,price_mad,status,is_available").eq("store_id",merchantStoreId).order("created_at",{ascending:false}).limit(100),
      supabase.from("store_branches").select("id,name,status,is_open").eq("store_id",merchantStoreId).order("created_at",{ascending:false}).limit(50)
    ]);
    if(ordersResult.error)toast(errorText(ordersResult.error));
    else setMerchantOrders((ordersResult.data||[]).filter(order=>
      !("fulfillment_mode_snapshot" in order)||order.fulfillment_mode_snapshot==="merchant_accept"
    ));
    if(productsResult.error)toast(errorText(productsResult.error));else setPendingProducts(productsResult.data||[]);
    if(branchesResult.error)toast(errorText(branchesResult.error));else setPendingBranches(branchesResult.data||[]);
  }
  useEffect(()=>{if(role==="merchant"&&merchantStores.length){if(!merchantStoreId||!merchantStores.some(s=>s.id===merchantStoreId))setMerchantStoreId(merchantStores[0].id);}},[role,merchantStores,merchantStoreId]);
  useEffect(()=>{
    if(role!=="merchant"||!merchantStoreId)return;
    loadMerchant();
    const timer=setInterval(loadMerchant,15000);
    return ()=>clearInterval(timer);
  },[role,merchantStoreId]);

  async function acceptMerchantOrder(orderId){
    if(guardWrite())return;
    setBusy(true);
    try{
      const {data,error}=await supabase.rpc("merchant_accept_order",{p_order_id:orderId});
      if(error)throw error;
      await loadMerchant();toast(data==="assigned"?"قُبل الطلب وأُسند تلقائياً إلى مندوب متاح.":"قُبل الطلب؛ ينتظر إسناد مندوب متاح تلقائياً.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

  async function loadManager(){
    const [s,p,b,c,settings,settlements,allOrders,drafts,stagingPage1,stagingPage2,pendingImages]=await Promise.all([
      supabase.from("stores").select("id,name,category,city,phone,description,status,created_at").order("created_at",{ascending:false}).limit(200),
      supabase.from("products").select("id,name,store_id,status,price_mad,description,store:stores(name)").order("created_at",{ascending:false}).limit(200),
      supabase.from("store_branches").select("id,name,store_id,status,is_open,address,city,latitude,longitude,maps_url,location_source,hours_mode,opening_hours,timezone,availability_override,consent_status,consent_contact_name,consent_contact_role,consent_method,consent_recorded_at,consent_evidence_url,customer_visible,published_at,store:stores(name)").order("created_at",{ascending:false}).limit(200),
      supabase.from("courier_profiles").select("user_id,legal_name,identity_document_path,kyc_status,kyc_review_note,city,vehicle_type,is_approved,is_online,last_seen_at").order("created_at",{ascending:false}).limit(200),
      supabase.from("delivery_settings").select("customer_delivery_fee_mad,delivery_fee_enabled,courier_compensation_model,courier_compensation_bands,courier_acceptance_deadline_seconds").eq("singleton",true).maybeSingle(),
      supabase.from("courier_settlements").select("id,courier_id,period_start,period_end,delivery_earnings_mad,status,created_at,paid_at").order("created_at",{ascending:false}).limit(100),
      supabase.from("orders").select("id,status,total_mad,created_at,customer_phone,delivery_address,payment_status,courier_id,store:stores(name),branch:store_branches!orders_branch_store_match(name,address),order_items(product_name_snapshot,quantity,line_total_mad,customization_snapshot)").order("created_at",{ascending:false}).limit(200),
      supabase.rpc("admin_list_catalog_option_drafts",{p_limit:500}),
      supabase.rpc("admin_list_catalog_import_staging",{p_limit:500,p_offset:0,p_search:null,p_batch_id:"472c0420-8074-4a13-ab0f-b13d77962e53"}),
      supabase.rpc("admin_list_catalog_import_staging",{p_limit:500,p_offset:500,p_search:null,p_batch_id:"472c0420-8074-4a13-ab0f-b13d77962e53"}),
      supabase.rpc("admin_list_pending_catalog_images",{p_limit:200})
    ]);
    for(const e of [s.error,p.error,b.error,c.error,settings.error,settlements.error,allOrders.error,drafts.error,stagingPage1.error,stagingPage2.error,pendingImages.error])if(e)toast(errorText(e));
    setManagerStores(s.data||[]);setManagerProducts(p.data||[]);
    const courierRows=await Promise.all((c.data||[]).map(async row=>{
      if(!row.identity_document_path)return row;
      const {data,error}=await supabase.storage.from("jib-courier-kyc").createSignedUrl(row.identity_document_path,300);
      if(error)toast(errorText(error));
      return {...row,identity_document_url:data?.signedUrl||null};
    }));
    setManagerCouriers(courierRows);
    setPendingBranches(b.data||[]);setManagerSettlements(settlements.data||[]);setManagerOrders(allOrders.data||[]);setManagerOptionDrafts(drafts.data||[]);setManagerCatalogStaging([...(stagingPage1.data||[]),...(stagingPage2.data||[])]);
    const pendingImageRows=await Promise.all((pendingImages.data||[]).map(async row=>{
      const {data,error}=await supabase.storage.from("jib-catalog-pending").createSignedUrl(row.image_pending_path,300);
      if(error)toast(errorText(error));
      return {...row,image_preview_url:data?.signedUrl||null};
    }));
    setManagerPendingImages(pendingImageRows);
    if(settings.data){
      setDeliveryFee(String(settings.data.customer_delivery_fee_mad));
      setDeliveryFeeEnabled(settings.data.delivery_fee_enabled);
      setCourierCompensationModel(settings.data.courier_compensation_model==="A"?"A":settings.data.courier_compensation_model==="B"?"B":"unconfigured");
      setCourierAcceptanceDeadline(String(settings.data.courier_acceptance_deadline_seconds??60));
    }
  }
  useEffect(()=>{
    if(role!=="manager"||!isAdmin)return;
    loadManager();
    const timer=setInterval(loadManager,15000);
    return ()=>clearInterval(timer);
  },[role,isAdmin]);

  async function reviewEntity(rpc,id,status){
    if(guardWrite())return;
    setBusy(true);
    try{const {error}=await supabase.rpc(rpc,{[rpc==="admin_review_store"?"p_store_id":rpc==="admin_review_branch"?"p_branch_id":rpc==="admin_review_product"?"p_product_id":"p_courier_id"]:id,...(rpc==="admin_review_courier"?{p_approved:status==="approved",p_review_note:status==="rejected"?"لم تستوفِ وثائق الهوية شروط المراجعة.":null}:{p_status:status})});if(error)throw error;
      await loadManager();await loadStores(customerLocation);toast("تم تحديث القرار الإداري.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }
  function dateOnly(date){
    return [date.getFullYear(),String(date.getMonth()+1).padStart(2,"0"),String(date.getDate()).padStart(2,"0")].join("-");
  }
  async function createCourierSettlement(courierId){
    if(guardWrite())return;
    const end=new Date(); const start=new Date(end); start.setDate(end.getDate()-14);
    setBusy(true);
    try{
      const {error}=await supabase.rpc("admin_create_courier_settlement",{
        p_courier_id:courierId,p_period_start:dateOnly(start),p_period_end:dateOnly(end),
        p_note:"كشف مستحقات 15 يوماً — لا يشمل مبالغ COD"
      });
      if(error)throw error;
      await loadManager();toast("أُنشئ كشف التسوية للمراجعة. لا تعتبر المبالغ مدفوعة حتى تسجل الإدارة الدفع الفعلي.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }
  async function markCourierSettlementPaid(settlementId){
    if(guardWrite())return;
    setBusy(true);
    try{
      const {error}=await supabase.rpc("admin_mark_courier_settlement_paid",{p_settlement_id:settlementId,p_note:"تم تأكيد الدفع اليدوي من الإدارة"});
      if(error)throw error;
      await loadManager();toast("تم تسجيل التسوية كمدفوعة وإضافة قيد منفصل لسجل المندوب.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

  async function reconcileCOD(orderId){
    if(guardWrite())return;
    setBusy(true);
    try{
      const {error}=await supabase.rpc("admin_reconcile_cod",{p_order_id:orderId,p_note:"أكد JIB Manager استلام مبلغ COD نقداً من المندوب"});
      if(error)throw error;
      await loadManager();toast("تم تسجيل استلام COD في دفتر مستقل؛ لم تتغير أجرة المندوب.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

  async function assignCourierToOrder(orderId,courierId){
    if(guardWrite())return;
    if(!courierId){toast("اختر مندوباً متصلاً ومعتمداً أولاً.");return;}
    setBusy(true);
    try{
      const {error}=await supabase.rpc("admin_assign_order",{p_order_id:orderId,p_courier_id:courierId});
      if(error)throw error;
      await loadManager();
      toast("تم إسناد الطلب للمندوب. أرسلنا إليه إشعاراً ويجب أن يؤكد خلال المهلة.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

  async function uploadCatalogPendingImage(productId,file){
    if(guardWrite())return;
    if(!session?.user?.id){toast("سجّل الدخول كمدير معتمد لرفع الصور.");return;}
    setBusy(true);
    let storagePath=null;
    try{
      const webp=await compressCatalogImageToWebP(file);
      storagePath=productId+"/"+crypto.randomUUID()+".webp";
      const {error:uploadError}=await supabase.storage.from("jib-catalog-pending").upload(storagePath,webp,{
        upsert:false,contentType:"image/webp",cacheControl:"3600"
      });
      if(uploadError)throw uploadError;
      const {error:updateError}=await supabase.from("catalog_import_products").update({
        image_pending_path:storagePath,
        image_pending_uploaded_at:new Date().toISOString(),
        image_pending_uploaded_by:session.user.id
      }).eq("id",productId);
      if(updateError)throw updateError;
      await loadManager();
      toast("حُفظت الصورة بصيغة WebP في bucket المعلّق الخاص. لم تُنشر للزبائن.");
    }catch(error){
      if(storagePath)await supabase.storage.from("jib-catalog-pending").remove([storagePath]);
      toast(errorText(error));
    }finally{setBusy(false);}
  }

  async function approveCatalogPendingImage(row,evidenceUrl,note){
    if(guardWrite())return;
    if(!row?.image_pending_path){toast("لا توجد صورة معلّقة لهذا المنتج.");return;}
    if(!/^https:\/\//i.test(String(evidenceUrl||"").trim())||String(note||"").trim().length<8){
      toast("أدخل رابط دليل الإذن https وملاحظة توضح موافقة صاحب الصورة.");
      return;
    }
    if(!window.confirm("تأكيد نشر هذه الصورة علناً؟ يجب أن يكون دليل الإذن صحيحاً ومخصّصاً لهذه الصورة."))return;
    setBusy(true);
    let publicPath=null;
    try{
      const {data:blob,error:downloadError}=await supabase.storage.from("jib-catalog-pending").download(row.image_pending_path);
      if(downloadError)throw downloadError;
      publicPath=row.product_id+"/"+crypto.randomUUID()+".webp";
      const {error:uploadError}=await supabase.storage.from("jib-catalog-approved").upload(publicPath,blob,{
        upsert:false,contentType:"image/webp",cacheControl:"31536000"
      });
      if(uploadError)throw uploadError;
      const {data:publicData}=supabase.storage.from("jib-catalog-approved").getPublicUrl(publicPath);
      const {error:approvalError}=await supabase.rpc("admin_approve_catalog_product_image",{
        p_product_id:row.product_id,
        p_public_image_url:publicData.publicUrl,
        p_permission_evidence_url:evidenceUrl.trim(),
        p_permission_note:note.trim()
      });
      if(approvalError)throw approvalError;
      const {error:removeError}=await supabase.storage.from("jib-catalog-pending").remove([row.image_pending_path]);
      if(removeError)toast("نُشرت الصورة، لكن تعذر حذف النسخة المعلّقة. راجع التخزين.");
      await loadManager();
      toast("تم اعتماد صورة WebP بعد ربط دليل الإذن. أصبحت الصورة في bucket العام.");
    }catch(error){
      if(publicPath)await supabase.storage.from("jib-catalog-approved").remove([publicPath]);
      toast(errorText(error));
    }finally{setBusy(false);}
  }

  async function saveManagedBranchProfile(branchId,form){
    if(guardWrite())return;
    setBusy(true);
    try{
      const {error}=await supabase.rpc("admin_update_branch_profile",{
        p_branch_id:branchId,
        p_address:form.address,
        p_city:form.city,
        p_latitude:Number(form.latitude),
        p_longitude:Number(form.longitude),
        p_maps_url:form.maps_url||null,
        p_location_source:form.location_source,
        p_hours_mode:form.hours_mode,
        p_opening_hours:form.opening_hours,
        p_timezone:form.timezone||"Africa/Casablanca",
        p_consent_contact_name:form.consent_contact_name||null,
        p_consent_contact_role:form.consent_contact_role||null,
        p_consent_method:form.consent_method||null,
        p_consent_recorded_at:form.consent_recorded_at?new Date(form.consent_recorded_at).toISOString():null,
        p_consent_evidence_url:form.consent_evidence_url||null
      });
      if(error)throw error;
      await loadManager();
      toast("تم حفظ بيانات الفرع وسجل الموافقة. الفرع لم يُنشر تلقائياً.");
      return true;
    }catch(error){toast(errorText(error));return false;}
    finally{setBusy(false);}
  }

  async function setManagedBranchVisibility(branchId,visible){
    if(guardWrite())return;
    if(visible&&!window.confirm("إظهار هذا الفرع للزبائن؟ سيتحقق الخادم من العنوان والموقع والساعات والموافقة والسعر المؤكد."))return;
    if(!visible&&!window.confirm("إخفاء الفرع عن الزبائن الآن؟"))return;
    setBusy(true);
    try{
      const {error}=await supabase.rpc("admin_set_branch_customer_visibility",{
        p_branch_id:branchId,p_visible:visible
      });
      if(error)throw error;
      await loadManager();
      toast(visible?"تم نشر الفرع بعد اجتياز قائمة التحقق.":"تم إخفاء الفرع عن الزبائن.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

  async function reviewCatalogProducts(ids,status){
    if(guardWrite())return;
    if(!ids?.length){toast("حدد المنتجات أولاً.");return;}
    const actionLabel=status==="approved_for_import"?"اعتماد للاستيراد":status==="rejected"?"رفض":"إعادة إلى الانتظار";
    if(!window.confirm(actionLabel+" "+ids.length+" منتجاً؟ هذا لا ينشر المنتجات للزبائن."))return;
    setBusy(true);
    try{
      const {data,error}=await supabase.rpc("admin_review_catalog_import_products",{
        p_product_ids:ids,p_approval_status:status
      });
      if(error)throw error;
      await loadManager();
      toast("تم تحديث حالة "+Number(data||0)+" منتجاً. النشر للزبائن يتطلب موافقة العلامة والفرع والسعر والصور.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

  async function reviewOptionDrafts(ids,status){
    if(guardWrite())return;
    if(!ids?.length){toast("حدد المسودات أولاً.");return;}
    if(status==="approved"&&managerOptionDrafts.some(row=>ids.includes(row.id)&&row.price_delta_mad==null)){
      toast("لا يمكن اعتماد خيار لا يملك فرق سعر محدداً. أبقه في «ينتظر السعر».");
      return;
    }
    const actionLabel=status==="approved"?"اعتماد":status==="rejected"?"رفض":"إعادة إلى المراجعة";
    if(!window.confirm("تأكيد "+actionLabel+" "+ids.length+" خياراً؟ لن يتم نشره للزبائن تلقائياً."))return;
    setBusy(true);
    try{
      const {data,error}=await supabase.rpc("admin_review_catalog_option_drafts",{
        p_draft_ids:ids,p_review_status:status
      });
      if(error)throw error;
      await loadManager();
      toast("تم تحديث "+Number(data||0)+" مسودة. الاعتماد هنا لا ينشر الخيار على الفرع مباشرة.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

  async function saveDeliverySettings(event){
    if(guardWrite())return;
    event.preventDefault();setBusy(true);
    try{
      const model=courierCompensationModel;
      if(!["A","B"].includes(model)){toast("اختر نموذج أجرة المندوب A أو B.");return;}
      const bands=model==="A"
        ?[{max_km:5,fee_mad:10},{max_km:13,fee_mad:20},{max_km:null,fee_mad:25}]
        :[{max_km:6,fee_mad:10},{max_km:11,fee_mad:20},{max_km:15,fee_mad:25},{max_km:null,fee_mad:30}];
      const deadline=Number(courierAcceptanceDeadline);
      if(!Number.isInteger(deadline)||deadline<15||deadline>900){toast("مهلة تأكيد المندوب يجب أن تكون بين 15 و900 ثانية.");return;}
      const fee=Number(deliveryFee);
      if(!Number.isFinite(fee)||fee<0){toast("أدخل رسماً صالحاً للتوصيل.");return;}
      const {error}=await supabase.from("delivery_settings").update({
        customer_delivery_fee_mad:fee,
        delivery_fee_enabled:true,
        courier_compensation_model:model,
        courier_compensation_bands:bands,
        courier_acceptance_deadline_seconds:deadline
      }).eq("singleton",true);
      if(error)throw error;
      setDeliveryFeeEnabled(true);
      setCustomerDeliverySettings(current=>({...current,customer_delivery_fee_mad:fee,delivery_fee_enabled:true,courier_compensation_model:model,courier_compensation_bands:bands,courier_acceptance_deadline_seconds:deadline}));
      toast("تم حفظ رسوم التوصيل وأجرة المندوب ومهلة إعادة الإسناد على قاعدة الاختبار فقط.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

  async function applyCourier(event){
    if(guardWrite())return;
    event.preventDefault();if(!session)return;
    if(!courierForm.legal_name.trim()){toast("أدخل اسمك القانوني كما في وثيقة الهوية.");return;}
    if(!kycFile){toast("أرفق صورة أو PDF لوثيقة الهوية.");return;}
    const allowedTypes=["image/jpeg","image/png","application/pdf"];
    if(!allowedTypes.includes(kycFile.type)){toast("الصيغ المسموحة: JPG أو PNG أو PDF.");return;}
    if(kycFile.size>5*1024*1024){toast("حجم الوثيقة يجب ألا يتجاوز 5 ميغابايت.");return;}
    setBusy(true);
    let uploadedPath=null;
    try{
      const extension=kycFile.type==="image/jpeg"?"jpg":kycFile.type==="image/png"?"png":"pdf";
      uploadedPath=session.user.id+"/"+crypto.randomUUID()+"."+extension;
      const {error:uploadError}=await supabase.storage.from("jib-courier-kyc").upload(uploadedPath,kycFile,{
        cacheControl:"3600",upsert:false,contentType:kycFile.type
      });
      if(uploadError)throw uploadError;
      const {error}=await supabase.rpc("courier_resubmit_kyc",{
        p_legal_name:courierForm.legal_name.trim(),p_document_path:uploadedPath,
        p_city:courierForm.city,p_vehicle_type:courierForm.vehicle_type
      });
      if(error)throw error;
      if(courier?.identity_document_path){
        await supabase.storage.from("jib-courier-kyc").remove([courier.identity_document_path]);
      }
      setKycFile(null);
      await loadBootstrap(session.user);
      toast("وصل طلب المندوب ووثيقة الهوية إلى الإدارة في مساحة تخزين خاصة.");
    }catch(error){
      if(uploadedPath)await supabase.storage.from("jib-courier-kyc").remove([uploadedPath]);
      toast(errorText(error));
    }finally{setBusy(false);}
  }
  async function setOnline(next){
    if(next && guardWrite())return;
    if(!courier?.is_approved){toast("حساب المندوب غير معتمد بعد.");return;}
    setBusy(true);
    try{
      let latitude=null,longitude=null;
      if(next){
        if(!navigator.geolocation)throw new Error("جهازك لا يدعم تحديد الموقع.");
        const pos=await new Promise((resolve,reject)=>navigator.geolocation.getCurrentPosition(resolve,reject,{enableHighAccuracy:true,timeout:20000,maximumAge:0}));
        latitude=pos.coords.latitude;longitude=pos.coords.longitude;
      }
      const {error}=await supabase.rpc("courier_set_online",{p_online:next,p_latitude:latitude,p_longitude:longitude});
      if(error)throw error;
      setCourierOnline(next);lastLocationAtRef.current=next?Date.now():null;lastSentAt.current=0;setLocationWarning("");
      if(!next)toast("أُوقف التتبع وحالة الاتصال.");
      else toast("أنت متصل. يبدأ إرسال الموقع أثناء حالة الاتصال فقط.");
      await loadBootstrap(session.user);
    }catch(error){toast(error.code===1?"اسمح بإذن الموقع لتفعيل حالة الاتصال.":errorText(error));}
    finally{setBusy(false);}
  }
  async function loadCourierWork(){
    if(!session)return;
    let jobsQuery=await supabase.from("orders").select("id,status,total_mad,courier_fee_mad,delivery_address,customer_phone,customer_latitude,customer_longitude,created_at,store_id,courier_accepted_at,courier_acceptance_deadline_at,fulfillment_mode_snapshot,store:stores(name,phone),branch:store_branches!orders_branch_store_match(name,address,city,latitude,longitude,maps_url),order_items(id,product_name_snapshot,quantity,line_total_mad,cashier_unit_price_mad,customization_snapshot)").eq("courier_id",session.user.id).in("status",["assigned","arrived_at_store","picked_up","shopping","paid_at_cashier","en_route","awaiting_customer_decision"]).order("created_at");
    if(jobsQuery.error){
      jobsQuery=await supabase.from("orders").select("id,status,total_mad,courier_fee_mad,delivery_address,customer_phone,customer_latitude,customer_longitude,created_at,store_id,courier_accepted_at,courier_acceptance_deadline_at,fulfillment_mode_snapshot,store:stores(name,phone),branch:store_branches!orders_branch_store_match(name,address,city,latitude,longitude,maps_url),order_items(id,product_name_snapshot,quantity,line_total_mad,customization_snapshot)").eq("courier_id",session.user.id).in("status",["assigned","picked_up"]).order("created_at");
    }
    const [wallet,summary,pool]=await Promise.all([
      supabase.from("courier_wallet_ledger").select("id,order_id,entry_type,amount_mad,note,created_at").eq("courier_id",session.user.id).order("created_at",{ascending:false}).limit(100),
      supabase.rpc("courier_wallet_summary"),
      courierOnline&&courier?.is_approved?supabase.rpc("get_available_courier_orders"):Promise.resolve({data:[],error:null})
    ]);
    if(jobsQuery.error)toast(errorText(jobsQuery.error));else setCourierJobs(jobsQuery.data||[]);
    if(wallet.error)toast(errorText(wallet.error));else setLedger(wallet.data||[]);
    if(summary.error)toast(errorText(summary.error));else setWalletSummary(summary.data?.[0]||{delivery_balance_mad:0,cod_held_mad:0});
    if(pool.error){setAvailableCourierOrders([]);if(courierOnline)toast(errorText(pool.error));}
    else setAvailableCourierOrders(pool.data||[]);
  }
  useEffect(()=>{if(role==="courier"&&session){loadCourierWork();const timer=setInterval(loadCourierWork,15000);return()=>clearInterval(timer);}},[role,session,courierOnline,courier?.is_approved]);

  async function courierStep(orderId,nextStatus){
    if(guardWrite())return;
    setBusy(true);
    try{
      const result=nextStatus==="accept"
        ?await supabase.rpc("courier_accept_assigned_order",{p_order_id:orderId})
        :await supabase.rpc("courier_update_order_status",{p_order_id:orderId,p_next_status:nextStatus});
      if(result.error)throw result.error;
      await loadCourierWork();
      toast(nextStatus==="accept"?"تم قبول الطلب. اتجه إلى الفرع ثم أكّد وصولك.":nextStatus==="arrived_at_store"?"تم تسجيل وصولك للفرع. ابدأ الآن قائمة الشراء.":nextStatus==="shopping"?"بدأت مرحلة الشراء. سجّل سعر كل صنف كما يظهر في الكاشير.":nextStatus==="picked_up"?"تم تسجيل استلام الطلب.":nextStatus==="en_route"?"تم تأكيد دفع الكاشير. يمكنك التوجه إلى الزبون.":"تم تسجيل التسليم والتحصيل النقدي وإضافة المستحقات.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

  async function claimCourierOrder(orderId){
    if(guardWrite())return;
    setBusy(true);
    try{
      const {error}=await supabase.rpc("claim_available_courier_order",{p_order_id:orderId});
      if(error)throw error;
      await loadCourierWork();
      toast("تم استلام الطلب من قائمة الانتظار. أكّد استلامه قبل انتهاء المهلة.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

  async function recordCashierPrice(orderId,itemId,price){
    if(guardWrite())return;
    if(!Number.isFinite(Number(price))||Number(price)<=0){toast("أدخل سعراً صحيحاً من فاتورة الكاشير.");return;}
    setBusy(true);
    try{
      const {data,error}=await supabase.rpc("handle_cashier_delta",{
        p_order_id:orderId,p_item_id:itemId,p_cashier_price:Number(price)
      });
      if(error)throw error;
      await loadCourierWork();
      toast(data==="pending_customer"?"تم إيقاف الشراء مؤقتاً وإرسال فرق السعر لقرار الزبون.":data==="auto_refunded"?"تم تسجيل رصيد مستحق للزبون حسب فرق السعر.":data==="auto_absorbed"?"تم تسجيل الفرق ضمن سياسة JIB.":"تم حفظ سعر الكاشير.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

  async function uploadPurchaseReceipt(orderId,file,cashierTotal){
    if(guardWrite())return;
    if(!file){toast("اختر صورة الفاتورة أو ملف PDF.");return;}
    if(!Number.isFinite(Number(cashierTotal))||Number(cashierTotal)<0){toast("أدخل المبلغ الإجمالي المدفوع في الكاشير.");return;}
    if(!["image/jpeg","image/png","application/pdf"].includes(file.type)){toast("نوع الملف غير مدعوم. استخدم JPG أو PNG أو PDF.");return;}
    setBusy(true);
    let storagePath=null;
    try{
      const safeName=file.name.replace(/[^a-zA-Z0-9._-]/g,"_").slice(-90)||"receipt";
      storagePath=orderId+"/"+Date.now()+"-"+safeName;
      const {error:uploadError}=await supabase.storage.from("jib-order-purchase-receipts").upload(storagePath,file,{upsert:false,contentType:file.type});
      if(uploadError)throw uploadError;
      const {error}=await supabase.rpc("register_order_purchase_receipt",{
        p_order_id:orderId,p_storage_path:storagePath,p_cashier_total_mad:Number(cashierTotal),p_receipt_note:null
      });
      if(error)throw error;
      await loadCourierWork();
      toast("تم ربط فاتورة الكاشير بالطلب. يمكنك الآن بدء التوصيل.");
    }catch(error){
      toast(errorText(error));
    }finally{setBusy(false);}
  }

  async function decideOrderAdjustment(adjustmentId,decision,replacementProductId=null){
    if(guardWrite())return;
    setBusy(true);
    try{
      const {error}=await supabase.rpc("customer_resolve_order_adjustment",{
        p_adjustment_id:adjustmentId,p_decision:decision,
        p_replacement_product_id:replacementProductId,p_note:null
      });
      if(error)throw error;
      toast(decision==="accept_difference"?"تمت الموافقة على فرق السعر.":decision==="substitute"?"تم تسجيل اختيار البديل.":"تم إلغاء الصنف.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

  const visibleStores=(!customerLocation)?[]:stores.map(store=>{
    const branches=(store.approvedOpenBranches||[]).filter(branch=>branch.has_verified_products);
    const openBranches=branches.filter(branch=>branch.is_open_now)
      .sort((a,b)=>a.distanceKm-b.distanceKm);
    const allBranches=branches.slice().sort((a,b)=>a.distanceKm-b.distanceKm);
    const nearest=openBranches[0]||allBranches[0]||null;
    return {...store,approvedOpenBranches:branches,nearestBranch:nearest,hasOpenBranch:openBranches.length>0};
  }).filter(store=>store.nearestBranch)
    .filter(store=>(category==="all"||store.category===category)&&
      (String(store.name||"").toLocaleLowerCase("ar").includes(search.toLocaleLowerCase("ar"))||
       String(store.city||"").toLocaleLowerCase("ar").includes(search.toLocaleLowerCase("ar"))||
       String(store.nearestBranch?.name||"").toLocaleLowerCase("ar").includes(search.toLocaleLowerCase("ar"))))
    .sort((a,b)=>{
      if(a.hasOpenBranch!==b.hasOpenBranch)return a.hasOpenBranch?-1:1;
      return a.nearestBranch.distanceKm-b.nearestBranch.distanceKm;
    });
  if(window.location.pathname.startsWith("/legal/")) return <Suspense fallback={<div className="page-loading" role="status">جارٍ تحميل صفحة المعلومات…</div>}><LegalPages/></Suspense>;

  return <div className={"app-shell app-role-"+role}>
    {PREVIEW_READ_ONLY&&<div className="preview-readonly-banner" role="status">معاينة JIB للقراءة فقط — تسجيل الدخول مسموح، أما إنشاء الطلبات وتعديل البيانات فموقوف مؤقتاً.</div>}
    {role!=="courier"&&<header className={"topbar topbar-"+role}>
      {role==="customer"?<>
        <button className="header-menu" onClick={()=>setMenuOpen(value=>!value)} aria-label="فتح القائمة" aria-expanded={menuOpen}>☰</button>
        <div className="brand brand-centered" aria-label="JIB"><img className="brand-mark brand-logo-image" src="/jib-mark.svg" alt="شعار JIB"/><span className="brand-name"><b>JIB</b><small>كل شيأ تحبه في مكان واحد</small></span></div>
        <div className="customer-header-actions"><button type="button" className="location-chip" onClick={requestCustomerLocation} aria-label="تغيير موقع التوصيل"><b>📍</b><strong>{customerLocation?"التوصيل إلى: "+customerLocationLabel:"حدد موقع التوصيل"}</strong><small>تغيير</small></button><button className="notification-button" onClick={()=>session?setNotificationOpen(value=>!value):setAuthOpen(true)} aria-label="الإشعارات" aria-expanded={notificationOpen}><Bell size={21}/>{unreadNotifications>0&&<i>{unreadNotifications>99?"99+":unreadNotifications}</i>}</button></div>
      </>:<>
        <span className="workspace-symbol">{role==="merchant"?"▣":"▤"}</span>
        <div className="workspace-title"><b>JIB</b><strong>Manager</strong></div>
        <button className="notification-button" onClick={()=>setAuthOpen(true)} aria-label="الإشعارات">♧<i>3</i></button>
      </>}
    </header>}
    {role==="customer"&&menuOpen&&<nav className="customer-menu-panel" aria-label="القائمة الرئيسية">
      <button onClick={()=>{setScreen("home");setMenuOpen(false);}}>الرئيسية</button>
      <button onClick={()=>{setCategory("all");setMenuOpen(false);document.querySelector(".reference-category-grid")?.scrollIntoView({behavior:"smooth"});}}>الفئات</button>
      <button onClick={()=>{setMenuOpen(false);document.querySelector(".reference-offers")?.scrollIntoView({behavior:"smooth"});}}>العروض</button>
      <button onClick={()=>{setMenuOpen(false);session?setScreen("orders"):setAuthOpen(true);}}>طلباتي وحسابي</button>
      <button onClick={()=>{setMenuOpen(false);window.location.assign("/merchant");}}>بوابة التاجر</button>
    </nav>}
    {role==="customer"&&notificationOpen&&<section className="customer-notification-panel" aria-label="مركز الإشعارات">
      <div className="notification-panel-heading"><b>الإشعارات</b><button onClick={()=>setNotificationOpen(false)} aria-label="إغلاق">×</button></div>
      {notificationUnavailable?<p className="muted-note">مركز الإشعارات غير متصل بقاعدة الاختبار حالياً.</p>:
        notifications.length===0?<p className="muted-note">لا توجد إشعارات حالياً.</p>:
        <div className="notification-panel-list">{notifications.map(item=><button key={item.id} className={item.read_at?"notification-row":"notification-row unread"} onClick={()=>openNotification(item)}>
          <span className="notification-dot"></span><span><b>{item.title}</b><small>{item.body}</small><time>{new Date(item.created_at).toLocaleString("ar-MA")}</time></span>
        </button>)}</div>}
    </section>}
    <main>
      {role==="customer"&&<>
      <section className="hero reference-customer-hero">
        <div className="hero-copy">
          <span className="eyebrow">JIB DELIVERY · RABAT</span>
          <h1><em>Jib</em> وتكايس على Jib</h1>
          <p>كل شيأ تحبه في مكان واحد</p>
          <button className="hero-cta" onClick={()=>document.querySelector(".reference-offers")?.scrollIntoView({behavior:"smooth"})}>اكتشف العروض <span>‹</span></button>
        </div>
        <div className="hero-food-collage" aria-label="صور منتجات معتمدة من الكتالوج">{customerLocation&&homeProducts.slice(0,3).map(product=><img key={product.id} src={product.image_url} alt={product.name} loading="eager" onError={e=>{e.currentTarget.style.visibility="hidden";}}/>)}</div>
        <div className="hero-green-swoosh" aria-hidden="true"></div>
      </section>
      </>}

      <section className="content">
        {!supabaseConfigured?<SetupState/>:loading?<EmptyState title="جارٍ الاتصال" body="نجهز حسابك ونحمّل المتاجر الحقيقية المعتمدة."/>:
          role==="manager"&&!isAdmin?<EmptyState title="مساحة JIB Manager خاصة" body={session?"هذا الحساب لا يملك صلاحية إدارة JIB.":"سجّل الدخول بحساب المدير المعتمد للوصول إلى لوحة الإدارة."} action={!session?<button className="primary" onClick={()=>setAuthOpen(true)}>تسجيل الدخول</button>:null}/>:
          role==="manager"&&isAdmin?<ManagerScreen stores={managerStores} products={managerProducts} branches={pendingBranches} couriers={managerCouriers} settlements={managerSettlements} orders={managerOrders} createSettlement={createCourierSettlement} markSettlementPaid={markCourierSettlementPaid} reconcileCOD={reconcileCOD} review={reviewEntity} assignCourier={assignCourierToOrder} optionDrafts={managerOptionDrafts} reviewOptionDrafts={reviewOptionDrafts} catalogStaging={managerCatalogStaging} reviewCatalogProducts={reviewCatalogProducts} pendingImages={managerPendingImages} uploadCatalogImage={uploadCatalogPendingImage} approveCatalogImage={approveCatalogPendingImage} saveBranchProfile={saveManagedBranchProfile} setBranchVisibility={setManagedBranchVisibility} busy={busy} deliveryFee={deliveryFee} setDeliveryFee={setDeliveryFee} saveDeliverySettings={saveDeliverySettings} deliveryFeeEnabled={deliveryFeeEnabled} courierCompensationModel={courierCompensationModel} setCourierCompensationModel={setCourierCompensationModel} courierAcceptanceDeadline={courierAcceptanceDeadline} setCourierAcceptanceDeadline={setCourierAcceptanceDeadline}/>:
          role==="merchant"&&!merchantStores.length?<MerchantEntry session={session} auth={()=>setAuthOpen(true)} storeForm={newStore} setStoreForm={setNewStore} submitStore={requestStore} busy={busy}/>:
          role==="merchant"&&merchantStores.length?<MerchantScreen stores={merchantStores} selectedStoreId={merchantStoreId} setSelectedStoreId={setMerchantStoreId} orders={merchantOrders} products={pendingProducts} branches={pendingBranches.filter((b)=>b.store_id===merchantStoreId)} setBranchOpen={setMerchantBranchOpen} setProductAvailable={setMerchantProductAvailable} addProduct={addProduct} addBranch={addBranch} product={newProduct} setProduct={setNewProduct} branch={newBranch} setBranch={setNewBranch} accept={acceptMerchantOrder} busy={busy}/>:
          role==="courier"&&courier&&!courier.is_approved&&courier.kyc_status==="rejected"?<CourierApply courier={courier} form={courierForm} setForm={setCourierForm} kycFile={kycFile} setKycFile={setKycFile} submit={applyCourier} busy={busy}/>:
          role==="courier"&&courier?<CourierScreen courier={courier} online={courierOnline} setOnline={setOnline} warning={locationWarning} jobs={courierJobs} availableOrders={availableCourierOrders} claim={claimCourierOrder} ledger={ledger} walletSummary={walletSummary} step={courierStep} recordCashierPrice={recordCashierPrice} uploadPurchaseReceipt={uploadPurchaseReceipt} busy={busy}/>:
          role==="courier"&&!session?<EmptyState title="بوابة المندوب" body="سجّل الدخول أو أنشئ حساباً قبل تقديم طلب الانضمام كمندوب." action={<button className="primary" onClick={()=>setAuthOpen(true)}>تسجيل الدخول أو إنشاء حساب</button>}/>:
          role==="courier"&&!courier?<CourierApply form={courierForm} setForm={setCourierForm} kycFile={kycFile} setKycFile={setKycFile} submit={applyCourier} busy={busy}/>:
          screen==="store"&&selectedStore?<StoreScreen store={selectedStore} preferredBranchId={selectedStore.nearestBranch?.id} branches={branches} products={products} cart={cart} add={addToCart} edit={editCartItem} remove={changeQuantity} clearCart={()=>setCart([])} address={deliveryAddress} setAddress={setDeliveryAddress} total={cartTotal} deliverySettings={customerDeliverySettings} submit={placeOrder} busy={busy} back={()=>setScreen("home")}/>:
          screen==="orders"&&session?<OrdersScreen orders={orders} decide={decideOrderAdjustment} cancel={async(id)=>{if(guardWrite())return;const {error}=await supabase.rpc("customer_cancel_order",{p_order_id:id});if(error)toast(errorText(error));else toast("تم إلغاء الطلب.");}}/>:
          screen==="orders"&&!session?<EmptyState title="سجّل الدخول أولاً" body="تحتاج إلى حساب لمتابعة طلباتك." action={<button className="primary" onClick={()=>setAuthOpen(true)}>تسجيل الدخول</button>}/>:
          <>{session&&!isValidContactPhone(profile?.phone)&&<ProfilePhoneCard value={profilePhone} setValue={setProfilePhone} save={saveProfilePhone} busy={busy}/>}<CustomerHome stores={visibleStores} homeProducts={customerLocation?homeProducts:[]} category={category} setCategory={setCategory} search={search} setSearch={setSearch} openStore={openStore} session={session} auth={()=>setAuthOpen(true)} requestLocation={requestCustomerLocation} locationReady={Boolean(customerLocation)} locationLabel={customerLocationLabel} requestStore={()=>window.location.assign("/merchant")} orders={()=>session?setScreen("orders"):setAuthOpen(true)} cartCount={cart.reduce((sum,item)=>sum+item.quantity,0)} cartOpen={()=>{if(selectedStore)setScreen("store");else toast("اختر متجراً أولاً لعرض السلة.");}} storeForm={newStore} setStoreForm={setNewStore} submitStore={requestStore} busy={busy}/></>
        }
      </section>
    </main>
    <footer><span>JIB © {new Date().getFullYear()}</span><span>Jib وتكايس على jib · منصة مغربية</span><span>نسخة تجريبية — لا تمثل بعد خدمة تجارية مكتملة</span><nav className="legal-footer-links"><a href="/legal/terms">شروط الاستخدام</a><a href="/legal/privacy">الخصوصية</a><a href="/legal/refund">الاسترجاع</a><a href="/legal/cookies">الكوكيز</a><a href="/legal/delete-data">حذف البيانات</a></nav></footer>

    {locationPickerOpen&&<LocationPicker initialLocation={customerLocation} initialLabel={customerLocationLabel==="تحديد الموقع"?"":customerLocationLabel} getCurrentLocation={getCurrentCustomerLocation} onClose={()=>setLocationPickerOpen(false)} onConfirm={applyCustomerLocation} busy={busy}/>}
    {customizingProduct&&<ProductOptionsModal product={customizingProduct.product} initialOptionIds={customizingProduct.initialOptionIds} initialNote={customizingProduct.initialNote} onClose={()=>setCustomizingProduct(null)} onAdd={(ids,names,total,note)=>{addConfiguredProduct(customizingProduct.product,ids,names,total,note,customizingProduct.editing);setCustomizingProduct(null);}}/>}
    {authOpen&&<div className="modal-backdrop" onMouseDown={(event)=>{if(event.target===event.currentTarget)setAuthOpen(false);}}>
      <form className="modal" onSubmit={submitAuth}>
        <button type="button" className="modal-close" onClick={()=>setAuthOpen(false)} aria-label="إغلاق">×</button>
        <span className="eyebrow">حساب JIB</span><h2>{authMode==="signup"?"إنشاء حساب جديد":authMode==="reset"?"استعادة كلمة المرور":authMode==="newpassword"?"تعيين كلمة مرور جديدة":"تسجيل الدخول"}</h2>
        {authMode==="signup"&&<><label>الاسم الكامل</label><input autoComplete="name" required value={fullName} onChange={e=>setFullName(e.target.value)} placeholder="اسمك الكامل"/><label>رقم الهاتف</label><input type="tel" inputMode="tel" autoComplete="tel" required minLength="8" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="+212 6…"/></>}
        <label>البريد الإلكتروني</label><input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@example.com"/>
        {authMode!=="reset"&&<><label>{authMode==="newpassword"?"كلمة المرور الجديدة":"كلمة المرور"}</label><input type="password" autoComplete={authMode==="signup"||authMode==="newpassword"?"new-password":"current-password"} minLength="8" required value={password} onChange={e=>setPassword(e.target.value)} placeholder="8 أحرف على الأقل"/></>}
        <button className="primary full" disabled={busy}>{busy?"جارٍ التنفيذ…":authMode==="signup"?"إنشاء الحساب":authMode==="reset"?"إرسال رابط الاستعادة":authMode==="newpassword"?"تحديث كلمة المرور":"تسجيل الدخول"}</button>
        {(authMode==="signin"||authMode==="signup")&&<button type="button" className="text-button full" onClick={()=>setAuthMode(authMode==="signup"?"signin":"signup")}>{authMode==="signup"?"لديك حساب؟ سجّل الدخول":"ليس لديك حساب؟ أنشئ حساباً"}</button>}
        {authMode==="signin"&&<button type="button" className="text-button full" onClick={()=>setAuthMode("reset")}>نسيت كلمة المرور؟</button>}
        {(authMode==="reset"||authMode==="newpassword")&&<button type="button" className="text-button full" onClick={()=>setAuthMode("signin")}>العودة إلى تسجيل الدخول</button>}
      </form>
    </div>}
    {notice&&<div className="toast" role="status" aria-live="polite">{notice}</div>}
  </div>;
}

function ProfilePhoneCard({value,setValue,save,busy}){return <form className="form-card narrow-form" onSubmit={save}><div className="section-title"><div><h3>أكمل بيانات حسابك</h3><p>نحتاج رقم هاتف صحيحاً لتأكيد الطلب والتواصل بشأن التوصيل.</p></div></div><label>رقم الهاتف<input type="tel" inputMode="tel" autoComplete="tel" required minLength="8" value={value} onChange={e=>setValue(e.target.value)} placeholder="+212 6…"/></label><button className="primary" disabled={busy}>{busy?"جارٍ الحفظ…":"حفظ رقم الهاتف"}</button></form>;}
function SetupState(){return <EmptyState title="ربط قاعدة البيانات مطلوب" body="لم توضع بعد مفاتيح قاعدة بيانات JIB V2 في بيئة النشر. لا يتم عرض بيانات تجريبية أو متاجر وهمية."/>;}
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
function CustomerHome({stores,homeProducts=[],category,setCategory,search,setSearch,openStore,session,auth,requestLocation,locationReady,locationLabel,requestStore,orders,cartCount,cartOpen}){
  const categories=[["🍕","مطاعم","restaurant"],["🥤","مشروبات","cafe"],["🍰","حلويات","bakery"],["🛒","بقالة","grocery"],["▦","المزيد","all"]];
  return <>
    {!locationReady?
      <section className="customer-location-gate">
        <span className="customer-gate-icon">⌖</span>
        <h2>حدد موقعك لعرض المتاجر القريبة</h2>
        <p>تستطيع تصفح المتاجر المعتمدة قبل تسجيل الدخول. سنطلب تسجيل الدخول عند تأكيد الطلب فقط.</p>
        <button className="primary" onClick={requestLocation}>{locationLabel}</button>
      </section>
      :
      <>
        <div className="customer-tools reference-search-row">
          <label className="searchbar"><span>⌕</span><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="ابحث عن وجبتك المفضلة..." aria-label="البحث عن المتاجر"/></label>
          <button className="filter-round" onClick={()=>setCategory("all")} aria-label="تصفية الفئات">☷</button>
        </div>
        <div className="reference-category-grid">{categories.map(([icon,label,id],i)=><button key={label} className={"reference-category "+(category===id?"active":"")} onClick={()=>setCategory(id)}><span>{icon}</span><b>{label}</b><small>{i===4?"قريباً":"متاح تدريجياً"}</small></button>)}</div>
        <section className="reference-offers">
          <div className="reference-offers-head"><h2>أفضل عروض JIB <span>♨</span></h2><button onClick={()=>document.querySelector(".reference-stores-section")?.scrollIntoView({behavior:"smooth"})}>عرض الكل ‹</button></div>
          <div className="reference-offer-empty"><span>✦</span><b>لا توجد عروض موثقة حالياً</b><small>ستظهر التخفيضات بعد تسجيل السعر الأصلي وسعر العرض واعتمادهما من الإدارة.</small></div>
        </section>
        <div className="reference-payment-strip">
          <div><span className="payment-icon">▣</span><div><b>الدفع بالبطاقة</b><small>يفتح قريباً</small></div></div>
          <i></i>
          <div className="payment-cod-active"><span className="payment-icon">♧</span><div><b>الدفع عند الاستلام</b><small>متاح عند تهيئة رسوم التوصيل</small></div></div>
        </div>
        <section className="reference-stores-section">
          <div className="section-title"><div><h2>المتاجر القريبة منك</h2><p>{stores.length} علامة لها فرع منشور وسعر مؤكد</p></div></div>
          {stores.length===0?<EmptyState title="لا توجد فروع مفتوحة قريبة حالياً" body="ستظهر هنا المتاجر الحقيقية بعد اعتماد فروعها وفتحها. لن نعرض فروعاً غير معتمدة أو مغلقة."/>:
            <div className="store-grid">{stores.map(store=><button className="store-card" key={store.id} onClick={()=>openStore(store)}>
              <div className="store-art store-product-art">
                {store.productPreviews?.length>0?<><div className="store-art-products">{store.productPreviews.map(product=><img key={product.id} src={product.image_url} alt={product.name} loading="lazy" onError={event=>{event.currentTarget.style.display="none";}}/>)}</div><span className="store-art-name">{store.name}</span></>:
                  store.logo_url?<img src={store.logo_url} alt={store.name}/>:<span className="store-monogram">{store.name.slice(0,1)}</span>}
              </div>
              <div className="store-meta"><small>{store.nearestBranch?.name||CATEGORY_LABEL[store.category]||store.category} · {store.nearestBranch?.address||store.city}</small><span>{Number(store.nearestBranch?.distanceKm||0).toFixed(1)} كم · {store.nearestBranch?.is_open_now?"مفتوح الآن":nextBranchOpeningLabel(store.nearestBranch)} · الفرع الأقرب ←</span></div>
            </button>)}</div>}
        </section>
      </>
    }
    {session&&<div className="merchant-cta"><div><b>هل تملك متجراً؟</b><p>انضم إلى شبكة JIB للتجار.</p></div><button className="primary" onClick={requestStore}>بوابة التاجر</button></div>}
    <nav className="reference-bottom-nav" aria-label="التنقل الرئيسي">
      <button className="active" onClick={()=>{setCategory("all");window.scrollTo({top:0,behavior:"smooth"});}}><span>⌂</span><b>الرئيسية</b></button>
      <button onClick={()=>document.querySelector(".reference-offers")?.scrollIntoView({behavior:"smooth"})}><span>％</span><b>العروض</b></button>
      <button onClick={()=>document.querySelector(".reference-category-grid")?.scrollIntoView({behavior:"smooth"})}><span>▦</span><b>الفئات</b></button>
      <button onClick={cartOpen}><span>🛒</span><b>السلة {cartCount>0&&<i>{cartCount}</i>}</b></button>
      <button onClick={session?orders:auth}><span>♙</span><b>حسابي</b></button>
    </nav>
  </>;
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

function StoreScreen({store,preferredBranchId,branches,products,cart,add,edit,remove,clearCart,address,setAddress,total,deliverySettings,submit,busy,back}){
  const [branchId,setBranchId]=useState(preferredBranchId||"");
  useEffect(()=>{if(preferredBranchId)setBranchId(preferredBranchId);},[preferredBranchId]);
  const [activeCategory,setActiveCategory]=useState("الكل");
  const [productSearch,setProductSearch]=useState("");
  const openBranches=branches.filter(b=>b.is_open_now||b.is_open);
  const nearestBranch=branches.find(b=>b.id===preferredBranchId)||store.nearestBranch||branches[0]||null;
  const activeBranch=openBranches.find(b=>b.id===branchId)||openBranches[0]||nearestBranch;
  const categoryOrder=["الأكثر طلباً","Offres exclusives","Nouveautés","Menus","Burgers & Wraps","Happy Meal","P'tites Faims","À Partager","Glaces & Desserts","Frites","Boissons","Salades"];
  const availableCategories=categoryOrder.filter(name=>name==="الأكثر طلباً" ? products.length>0 : products.some(p=>p.category===name));
  const visibleProducts=products.filter(product=>{
    const matchesCategory=activeCategory==="الكل" || (activeCategory==="الأكثر طلباً"
      ? /big mac|big tasty|mccrispy|mcnuggets|menu duo/i.test(product.name)
      : product.category===activeCategory);
    const term=productSearch.trim().toLocaleLowerCase();
    const matchesSearch=!term || product.name.toLocaleLowerCase().includes(term) || String(product.description||"").toLocaleLowerCase().includes(term);
    return matchesCategory&&matchesSearch;
  });
  const quantityFor=(id)=>cart.find(item=>item.id===id)?.quantity||0;
  return <>
    <button className="back-button" onClick={back}>→ العودة للمتاجر</button>
    <div className="glovo-store-hero">
      <div className="glovo-store-logo" aria-hidden="true">{String(store.name||"J").trim().slice(0,1).toUpperCase()}</div>
      <div className="glovo-store-title"><h2>{store.name}</h2><p>{CATEGORY_LABEL[store.category]||"متجر"} · {store.city} · الطلب المباشر عبر JIB</p><span className="approved-tag">متجر معتمد</span></div>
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
        const snapshot=(product.price_snapshots||[])
          .filter(price=>price.branch_id===activeBranch?.id&&price.verification_status==="verified"&&price.price_kind==="exact")
          .sort((a,b)=>new Date(b.observed_at)-new Date(a.observed_at))[0];
        const verifiedPrice=snapshot?Number(snapshot.reference_price_mad)+Number(snapshot.jib_addon_mad):null;
        const activeOptionGroups=(product.product_option_groups||[]).filter(group=>group.is_active);
        const changesStartingPrice=activeOptionGroups.some(group=>(group.product_options||[]).some(option=>option.is_active&&Number(option.price_delta_mad)>0));
        return <article className="glovo-product-card" key={product.id}>
          <div className="glovo-product-photo">{product.image_url?<img src={product.image_url} alt={product.name} loading="lazy" onError={event=>{event.currentTarget.style.display="none";}}/>:<span>{product.name.slice(0,1)}</span>}</div>
          <div className="glovo-product-copy"><b>{product.name}</b>{product.description&&<small>{product.description}</small>}<span className="customizable-badge">قابل للتخصيص</span><small className={verifiedPrice!==null?"availability-live":"availability-confirm"}>{verifiedPrice!==null?"سعر مؤكد لهذا الفرع": "السعر غير مؤكد لهذا الفرع"}</small>
            <div className="glovo-product-buy"><strong>{verifiedPrice===null?"—":(changesStartingPrice?"ابتداءً من ":"")+money(verifiedPrice)}</strong>
              {quantity===0?<button className="glovo-add" disabled={verifiedPrice===null||activeOptionGroups.length===0} onClick={()=>add({...product,price_mad:verifiedPrice,option_ids:[]})} aria-label={"تخصيص وإضافة "+product.name+" إلى السلة"}>+</button>:
                <div className="glovo-quantity"><button onClick={()=>remove(product.id,-1)} aria-label="نقص الكمية">−</button><b>{quantity}</b><button onClick={()=>remove(product.id,1)} aria-label="زيادة الكمية">+</button></div>}
            </div>
            <small className="availability-confirm">{activeOptionGroups.length?"اختر كل المجموعات قبل إضافة المنتج.":"التخصيصات قيد الإعداد؛ لا يمكن طلب المنتج حالياً."}</small>
          </div>
        </article>;
      })}</div>}
    <section className="glovo-cart-panel">
      <div className="glovo-cart-heading"><div><h3>سلة الطلب</h3><p>{cart.reduce((sum,item)=>sum+item.quantity,0)} عنصر · {store.name}</p></div><span className="cart-bag-icon">▣</span></div>
      {cart.length===0?<p className="muted-note">أضف المنتجات التي تريدها، وستظهر هنا مع إمكانية تعديل الكمية.</p>:<>
        <div className="cart-actions"><button className="danger" onClick={clearCart}>إفراغ السلة</button></div>
        {cart.map(item=><div className="glovo-cart-line" key={item.id}>
          <div className="glovo-cart-item"><b>{item.name}</b><small>{money(item.price_mad)} للوحدة</small>{(item.option_names||[]).length>0&&<small>الاختيارات: {item.option_names.join("، ")}</small>}{item.note&&<small>ملاحظة: {item.note}</small>}<button type="button" className="text-action" onClick={()=>edit(item)}>تعديل الخيارات</button></div>
          <div className="glovo-quantity"><button onClick={()=>remove(item.id,-1)} aria-label="نقص الكمية">−</button><b>{item.quantity}</b><button onClick={()=>remove(item.id,1)} aria-label="زيادة الكمية">+</button></div>
          <strong>{money(item.price_mad*item.quantity)}</strong>
        </div>)}
      </>}
      <div className="cart-total"><span>مجموع المنتجات</span><b>{money(total)}</b></div>
      <div className="cart-total"><span>رسوم التوصيل</span><b>{deliverySettings?.delivery_fee_enabled?money(deliverySettings.customer_delivery_fee_mad):"لم يحددها المدير بعد"}</b></div>
      <div className="cart-total total-due"><span>الإجمالي عند الاستلام</span><b>{deliverySettings?.delivery_fee_enabled?money(total+Number(deliverySettings.customer_delivery_fee_mad)):"غير متاح قبل تحديد الرسوم"}</b></div>
      <label className="address-label">عنوان التوصيل<textarea value={address} onChange={e=>setAddress(e.target.value)} placeholder="الحي، الشارع، رقم المنزل، أقرب معلم…" rows="2"/></label>
      <div className="checkout-branch">
        <b>التوصيل داخل الرباط</b>
        {openBranches.length===0?<p className="muted-note">أقرب فرع منشور مغلق الآن ({nearestBranch?.name||"—"}). {nextBranchOpeningLabel(nearestBranch)}. يمكنك مراجعة المنتجات، لكن تأكيد الطلب يتاح عند فتح الفرع.</p>:<><label className="nearest-branch-picker">فرع الشراء<select value={activeBranch?.id||""} onChange={event=>{const next=event.target.value;if(next!==branchId&&cart.length)clearCart();setBranchId(next);}}>{openBranches.map(branch=><option key={branch.id} value={branch.id}>{branch.name} · {branch.address||branch.city}</option>)}</select></label><p>الفرع القريب المفتوح: <strong>{activeBranch?.name||"—"}</strong>. يشتري المندوب منه مباشرة.</p><small className="muted-note">عند تغيير الفرع تُفرغ السلة لتحديث الأسعار المؤكدة.</small></>}
      </div>
      <p className="muted-note">الدفع نقداً عند الاستلام. سيُطلب إذن الموقع عند التأكيد لتحديد عنوان التوصيل.</p>
      <p className="minimum-order-note">{total<69?`باقي ${money(69-total)} للوصول إلى الحد الأدنى 69 DH.`:"تم بلوغ الحد الأدنى للطلب (69 DH)."}</p>
      <button className="primary full" disabled={busy||!cart.length||total<69||!activeBranch||!(activeBranch.is_open_now||activeBranch.is_open)||!deliverySettings?.delivery_fee_enabled||address.trim().length<8} onClick={()=>submit(activeBranch?.id)}>{busy?"جارٍ إرسال الطلب…":"تأكيد الطلب — الدفع نقداً عند الاستلام"}</button>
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
        return <fieldset className="product-option-group" key={group.id}>
          <legend>{group.title} {group.is_required&&<span className="required-label">إجباري</span>}</legend>
          <small>اختر {min===max?(min===1?"خياراً واحداً":min+" خيارات"):"من "+min+" إلى "+max+" خيارات"}</small>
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

function ManagerScreen({stores,products,branches,couriers,settlements,orders,createSettlement,markSettlementPaid,reconcileCOD,review,assignCourier,optionDrafts,reviewOptionDrafts,catalogStaging,reviewCatalogProducts,pendingImages,uploadCatalogImage,approveCatalogImage,saveBranchProfile,setBranchVisibility,busy,deliveryFee,setDeliveryFee,saveDeliverySettings,deliveryFeeEnabled,courierCompensationModel,setCourierCompensationModel,courierAcceptanceDeadline,setCourierAcceptanceDeadline}){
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
      <label>مهلة تأكيد المندوب قبل إعادة الإسناد (ثانية)
        <input type="number" min="15" max="900" step="1" required value={courierAcceptanceDeadline} onChange={e=>setCourierAcceptanceDeadline(e.target.value)}/>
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
        {!order.courier_id&&["placed","accepted"].includes(order.status)&&<ManualCourierAssignment order={order} couriers={couriers} assign={assignCourier} busy={busy}/>}
        <div className="row-between"><small>COD: {order.payment_status==="reconciled"?"تم تسليمه إلى JIB":order.payment_status==="collected"?"محصل من الزبون — بانتظار تسليمه":"بانتظار التحصيل"}</small>
          {order.payment_status==="collected"&&<button className="primary small-button" disabled={busy} onClick={()=>reconcileCOD(order.id)}>تأكيد استلام COD من المندوب</button>}
        </div>
      </article>)}</div>}
    <BranchPublicationManager branches={branches} save={saveBranchProfile} setVisibility={setBranchVisibility} busy={busy}/>
    <CatalogImageReview rows={pendingImages} approve={approveCatalogImage} busy={busy}/>
    <CatalogImportReview rows={catalogStaging} review={reviewCatalogProducts} uploadImage={uploadCatalogImage} busy={busy}/>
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
    <div className="notice-box"><b>حساب المدير لا يُنشأ من شاشة التسجيل</b><p>إضافة أول مدير تتم يدوياً من SQL بعد التسجيل، ولا يستطيع المستخدم منح نفسه دور الإدارة أو التاجر أو المندوب.</p></div>
  </>;
}
function BranchPublicationManager({branches,save,setVisibility,busy}){
  return <section className="branch-publication-manager">
    <div className="section-title"><div><h3>الفروع والموافقة والنشر</h3><p>{branches.length} فرعاً · لا يظهر للزبائن إلا الفرع المنشور صراحة بعد استكمال التحقق.</p></div></div>
    {!branches.length?<p className="muted-note">لا توجد فروع مسجلة.</p>:branches.map(branch=><BranchPublicationEditor key={branch.id} branch={branch} save={save} setVisibility={setVisibility} busy={busy}/>)}
  </section>;
}

function BranchPublicationEditor({branch,save,setVisibility,busy}){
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
    (form.consent_contact_name.trim()&&form.consent_contact_role.trim()&&form.consent_method&&form.consent_recorded_at&&/^https:\/\//i.test(form.consent_evidence_url));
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
      <label>رابط دليل الموافقة (https)
        <input value={form.consent_evidence_url} onChange={event=>field("consent_evidence_url",event.target.value)} placeholder="صورة/وثيقة/رسالة موافقة"/>
      </label>
      <small>{consentReady?"بيانات الموافقة مكتملة مبدئياً.":"النشر يتطلب اسم المسؤول وصفته والطريقة والتاريخ ورابط دليل https."} {dirty?"· توجد تغييرات غير محفوظة":""}</small>
    </div>
    <div className="row-actions">
      <button type="button" className="secondary" disabled={busy} onClick={submit}>حفظ بيانات الفرع</button>
      <button type="button" className={branch.customer_visible?"danger":"primary"} disabled={busy||branch.status!=="approved"||!consentReady} onClick={toggleVisibility}>{branch.customer_visible?"إخفاء لدى الزبائن":"إظهار لدى الزبائن"}</button>
    </div>
    {!consentReady&&<p className="muted-note">النواقص: أدخل بيانات الموافقة ودليلها. بعدها سيتحقق الخادم أيضاً من السعر المؤكد للفرع.</p>}
    {note&&<p className="muted-note" role="status">{note}</p>}
  </article>;
}

function CatalogImageReview({rows,approve,busy}){
  const [evidence,setEvidence]=useState({});
  const [notes,setNotes]=useState({});
  return <section className="catalog-image-review">
    <div className="section-title"><div><h3>الصور المعلّقة</h3><p>{rows.length} صورة خاصة تنتظر دليل الإذن واعتماد المدير. لا يمكن للزبون رؤيتها.</p></div></div>
    {!rows.length?<p className="muted-note">لا توجد صور معلّقة حالياً. ارفع صورة من قائمة منتجات Excel لتظهر هنا.</p>:
      <div className="catalog-image-list">{rows.map(row=><article className="catalog-image-card" key={row.product_id}>
        {row.image_preview_url?<img src={row.image_preview_url} alt={row.product_name} loading="lazy"/>:<div className="catalog-image-placeholder">تعذر تحميل المعاينة الخاصة</div>}
        <div className="catalog-image-meta"><b>{row.store_name} · {row.product_name}</b><small>رُفعت: {row.image_pending_uploaded_at?new Date(row.image_pending_uploaded_at).toLocaleString("ar-MA"):"—"} · WebP / خاص</small></div>
        <label>رابط دليل الإذن (https)
          <input value={evidence[row.product_id]||""} onChange={event=>setEvidence(current=>({...current,[row.product_id]:event.target.value}))} placeholder="https://... رابط مستند الإذن"/>
        </label>
        <label>ملاحظة توثيق الإذن
          <textarea value={notes[row.product_id]||""} onChange={event=>setNotes(current=>({...current,[row.product_id]:event.target.value}))} rows={2} maxLength={500} placeholder="من صاحب الصورة؟ وما طريقة الإذن وتاريخه؟"/>
        </label>
        <button type="button" className="primary full" disabled={busy||!evidence[row.product_id]||String(notes[row.product_id]||"").trim().length<8} onClick={()=>approve(row,evidence[row.product_id],notes[row.product_id])}>اعتماد الصورة ونقلها إلى العام</button>
      </article>)}</div>}
  </section>;
}

function CatalogImportReview({rows,review,uploadImage,busy}){
  const [statusFilter,setStatusFilter]=useState("pending");
  const [storeFilter,setStoreFilter]=useState("all");
  const [search,setSearch]=useState("");
  const [selected,setSelected]=useState([]);
  const [page,setPage]=useState(0);
  const pageSize=25;
  const stores=[...new Set((rows||[]).map(row=>row.store_name))].sort((a,b)=>a.localeCompare(b));
  const filtered=(rows||[]).filter(row=>
    (statusFilter==="all"||row.approval_status===statusFilter)&&
    (storeFilter==="all"||row.store_name===storeFilter)&&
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
    <div className="section-title"><div><h3>مراجعة كتالوج Excel</h3><p>{rows.length} صفاً · {stores.length} علامة · {pending} منتجاً ينتظر المراجعة · {approved} معتمد للاستيراد فقط</p></div></div>
    <div className="catalog-import-toolbar">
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

function ManualCourierAssignment({order,couriers,assign,busy}){
  const [selected,setSelected]=useState("");
  const available=(couriers||[]).filter(c=>c.is_approved&&c.is_online);
  return <div className="manual-courier-assignment">
    <label>إسناد يدوي لمندوب متصل
      <select value={selected} onChange={event=>setSelected(event.target.value)}>
        <option value="">اختر المندوب</option>
        {available.map(c=><option key={c.user_id} value={c.user_id}>{c.legal_name||c.user_id.slice(0,8)} · {c.city}</option>)}
      </select>
    </label>
    <button type="button" className="secondary small-button" disabled={busy||!selected} onClick={()=>assign(order.id,selected)}>إسناد الطلب</button>
  </div>;
}

function ReviewList({title,rows,getName,getExtra,review,busy}){
  const pending=rows.filter(row=>row.status==="pending");
  return <div className="review-section"><div className="section-title"><div><h3>{title}</h3><p>{pending.length} قيد المراجعة</p></div></div>
    {!pending.length?<p className="muted-note">لا توجد عناصر قيد المراجعة.</p>:<div className="simple-list">{pending.map(row=><div className="list-row" key={row.id}><div><b>{getName(row)}</b><small>{getExtra(row)}</small></div><div className="row-actions"><button className="secondary" disabled={busy} onClick={()=>review(row.id,"approved")}>اعتماد</button><button className="danger" disabled={busy} onClick={()=>review(row.id,"rejected")}>رفض</button></div></div>)}</div>}
  </div>;
}

const isJibV2ReviewPath = window.location.pathname === "/v2" || window.location.pathname.startsWith("/v2/");
createRoot(document.getElementById("root")).render(
  <Suspense fallback={<div className="page-loading" role="status">جارٍ تحميل JIB…</div>}>
    {isJibV2ReviewPath ? <JibV2Review/> : <App/>}
  </Suspense>
);
