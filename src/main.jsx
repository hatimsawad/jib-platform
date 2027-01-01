import React, { Suspense, lazy, useCallback, useEffect, useRef, useState } from "react";
const LegalPages = lazy(()=>import("./LegalPages.jsx"));
const ManagerScreen = lazy(()=>import("./ManagerScreen.jsx"));
const AdminMfaGate = lazy(()=>import("./AdminMfaGate.jsx"));
const MerchantScreen = lazy(()=>import("./MerchantScreen.jsx"));
const MerchantEntry = lazy(()=>import("./MerchantScreen.jsx").then(m=>({default:m.MerchantEntry})));
const CourierScreen = lazy(()=>import("./CourierScreen.jsx"));
const CourierApply = lazy(()=>import("./CourierScreen.jsx").then(m=>({default:m.CourierApply})));
const CustomerHome = lazy(()=>import("./CustomerScreens.jsx").then(m=>({default:m.CustomerHome})));
const AccountScreen = lazy(()=>import("./CustomerScreens.jsx").then(m=>({default:m.AccountScreen})));
const LocationPicker = lazy(()=>import("./CustomerScreens.jsx").then(m=>({default:m.LocationPicker})));
const StoreScreen = lazy(()=>import("./CustomerScreens.jsx").then(m=>({default:m.StoreScreen})));
const ProductOptionsModal = lazy(()=>import("./CustomerScreens.jsx").then(m=>({default:m.ProductOptionsModal})));
const OrdersScreen = lazy(()=>import("./CustomerScreens.jsx").then(m=>({default:m.OrdersScreen})));
import { createRoot } from "react-dom/client";
import { Bell } from "lucide-react";
import { supabase, supabaseConfigured } from "./lib/supabase.js";
import { canManageStoreCatalog, getWorkspaceRecoveryPath, isValidContactPhone, resolveWorkspace } from "./lib/workspaces.js";
import { isRabatBranch, isEligibleCatalogBranch, selectNearestCatalogBranch, selectNearestOperationalBranch } from "./lib/catalogBranchSelection.js";
import "./styles.css";

// Keep a single JIB application; legacy /v2 links resolve into the matching main route.
if (/^\/v2(?:\/|$)/.test(window.location.pathname)) {
  const unifiedPath = window.location.pathname.replace(/^\/v2(?=\/|$)/, "") || "/";
  window.history.replaceState({}, "", unifiedPath + window.location.search + window.location.hash);
}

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
  const [adminMfaVerified,setAdminMfaVerified] = useState(false);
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
  const [phoneStepComplete,setPhoneStepComplete] = useState(false);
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
  const [catalogProducts,setCatalogProducts] = useState([]);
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
  const [managerOptionTemplates,setManagerOptionTemplates] = useState([]);
  const [managerAuditEvents,setManagerAuditEvents] = useState([]);
  const [managerCustomers,setManagerCustomers] = useState([]);
  const [managerImportBranches,setManagerImportBranches] = useState([]);
  const [managerCatalogStaging,setManagerCatalogStaging] = useState([]);
  const [managerPendingImages,setManagerPendingImages] = useState([]);
  const [managerPriceTemplates,setManagerPriceTemplates] = useState([]);
  const [managerBranchPriceOverrides,setManagerBranchPriceOverrides] = useState([]);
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
    if(!session){setAuthOpen(true);toast("سجّل الدخول أولاً قبل تحديد موقع التوصيل.");return;}
    if(profile?.id!==session.user.id||!isValidContactPhone(profile?.phone)){setScreen("account");toast("أضف رقم هاتف مغربي صحيحاً أولاً.");return;}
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
        const eligibleBranches=selectedStore.catalog_only
          ?(updated?.approvedOpenBranches||[]).filter(isEligibleCatalogBranch)
          :(updated?.approvedOpenBranches||[]).filter(branch=>branch.has_verified_products);
        const nearest=selectedStore.catalog_only
          ?selectNearestCatalogBranch(eligibleBranches)
          :selectNearestOperationalBranch(eligibleBranches);
        const displayNearest=nearest||updated?.nearestBranch||null;
        const previousBranchId=selectedStore.autoOrderBranch?.id||selectedStore.nearestBranch?.id;
        if(nearest?.id!==previousBranchId){
          toast(nearest
            ?"تم تحديث موقع التوصيل، وسيُحدَّد الفرع المؤهل الأقرب تلقائياً."
            :"لا يوجد حالياً فرع مؤهل وموثّق لهذه العلامة في الرباط. لن نرسل الطلب إلى فرع آخر عشوائياً.");
        }else{
          toast("تم تحديث موقع التوصيل والفرع الأنسب تلقائياً.");
        }
        setSelectedStore(updated?{
          ...updated,
          approvedOpenBranches:selectedStore.catalog_only?eligibleBranches:(updated.approvedOpenBranches||[]),
          nearestBranch:displayNearest,
          autoOrderBranch:nearest
        }:null);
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
        }else if(role==="courier"){
          loadCourierWork();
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
    const {data,error}=await supabase.rpc("get_delivery_settings");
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
      branchRows=(nearby.data||[])
        .filter(branch=>isRabatBranch({city:branch.branch_city||branch.store_city}))
        .map(branch=>({
        ...branch,
        id:branch.branch_id,
        name:branch.branch_name,
        city:branch.branch_city||branch.store_city,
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

    let importedCatalog={brands:[],branches:[],products:[]};
    if(location?.latitude!=null && location?.longitude!=null && session){
      const {data:catalogData,error:catalogError}=await supabase.rpc("get_customer_catalog");
      if(catalogError){
        toast("تعذر تحميل دليل المتاجر والمنتجات: "+errorText(catalogError));
      }else if(catalogData){
        importedCatalog={
          brands:Array.isArray(catalogData.brands)?catalogData.brands:[],
          branches:Array.isArray(catalogData.branches)?catalogData.branches:[],
          products:Array.isArray(catalogData.products)?catalogData.products:[]
        };
      }
    }

    const safeStores=(data || []).filter(store=>!/TEST/i.test(String(store.name||"")));
    const safeProducts=(productRows || []).filter(product=>!/TEST/i.test(String(product.name||"")));
    const operationalStores=safeStores.map(store => {
      const storeBranches=branchRows.filter(branch=>branch.store_id===store.id)
        .sort((a,b)=>(a.distanceKm??Number.POSITIVE_INFINITY)-(b.distanceKm??Number.POSITIVE_INFINITY));
      const nearestBranch=storeBranches.find(branch=>branch.distanceKm!=null)||storeBranches[0]||null;
      const autoOrderBranch=selectNearestOperationalBranch(storeBranches);
      return {
        ...store,
        catalog_only:false,
        approvedOpenBranches:storeBranches,
        nearestBranch,
        autoOrderBranch,
        distanceKm:nearestBranch?.distanceKm??null,
        productPreviews:safeProducts.filter(product=>product.store_id===store.id).slice(0,3)
      };
    });

    const importedBranches=importedCatalog.branches
      .filter(branch=>branch.branch_type==="physical"&&isRabatBranch(branch))
      .map(branch=>{
      let distanceKm=null;
      if(branch.has_confirmed_location===true && branch.latitude!=null && branch.longitude!=null && location){
        const rad=value=>value*Math.PI/180;
        const dLat=rad(Number(branch.latitude)-Number(location.latitude));
        const dLon=rad(Number(branch.longitude)-Number(location.longitude));
        const a=Math.sin(dLat/2)**2
          +Math.cos(rad(Number(location.latitude)))*Math.cos(rad(Number(branch.latitude)))*Math.sin(dLon/2)**2;
        distanceKm=6371*2*Math.atan2(Math.sqrt(a),Math.sqrt(1-a));
      }
      return {
        ...branch,
        store_id:"catalog:"+branch.brand_id,
        distanceKm,
        is_open:null,
        is_open_now:null,
        has_verified_products:false,
        requires_branch_confirmation:!branch.is_orderable
      };
    });
    const importedProductRows=importedCatalog.products.map(product=>{
      const jibPrice=product.jib_price_mad==null?null:Number(product.jib_price_mad);
      const referencePrice=product.observed_price_mad==null?null:Number(product.observed_price_mad);
      return {
        ...product,
        store_id:"catalog:"+product.brand_id,
        description:null,
        source_type:"catalog_import",
        jib_price_mad:jibPrice,
        reference_price_mad:referencePrice,
        price_mad:jibPrice,
        price_needs_confirmation:jibPrice===null,
        is_available:true,
        product_option_groups:Array.isArray(product.product_option_groups)?product.product_option_groups:[]
      };
    });
    const importedStores=importedCatalog.brands.map(brand=>{
      const brandBranches=importedBranches.filter(branch=>branch.brand_id===brand.id)
        .sort((a,b)=>(a.distanceKm??Number.POSITIVE_INFINITY)-(b.distanceKm??Number.POSITIVE_INFINITY));
      const brandProducts=importedProductRows.filter(product=>product.brand_id===brand.id);
      const orderableBranches=brandBranches.filter(isEligibleCatalogBranch);
      const autoOrderBranch=selectNearestCatalogBranch(orderableBranches);
      const nearestLocatedBranch=brandBranches.find(branch=>branch.has_confirmed_location===true&&branch.distanceKm!=null)||null;
      const nearestBranch=autoOrderBranch||nearestLocatedBranch;
      if(brandBranches.length===0 || brandProducts.length===0)return null;
      return {
        id:"catalog:"+brand.id,
        catalog_brand_id:brand.id,
        catalog_only:true,
        name:brand.name,
        category:brand.category||"other",
        city:"Rabat",
        description:null,
        logo_url:brand.logo_url||null,
        status:"catalog",
        branch_count:brandBranches.length,
        product_count:Number(brand.product_count||brandProducts.length),
        approvedOpenBranches:orderableBranches,
        nearestBranch,
        autoOrderBranch,
        distanceKm:nearestBranch?.distanceKm??null,
        hasOpenBranch:Boolean(autoOrderBranch),
        productPreviews:brandProducts.slice(0,3).map(product=>({
          id:product.id,name:product.name,image_url:product.image_url
        }))
      };
    }).filter(Boolean);
    const allStores=[...operationalStores,...importedStores]
      .filter(store=>!(/TEST/i.test(String(store.name||""))))
      .sort((a,b)=>{
        const da=a.distanceKm==null?Number.POSITIVE_INFINITY:Number(a.distanceKm);
        const db=b.distanceKm==null?Number.POSITIVE_INFINITY:Number(b.distanceKm);
        return da===db?String(a.name||"").localeCompare(String(b.name||""), "ar"):da-db;
      });
    const allHomeProducts=[...safeProducts,...importedProductRows.slice(0,80)];
    setCatalogProducts(importedProductRows);
    setStores(allStores);
    setHomeProducts(allHomeProducts);
    if(error)toast(errorText(error));
    if(productError)toast(errorText(productError));
    if(branchError)toast(errorText(branchError));
    return allStores;
  },[toast,session]);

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

  // Keep the auth subscription stable when bootstrap dependencies change.
  const loadBootstrapRef=useRef(loadBootstrap);
  loadBootstrapRef.current=loadBootstrap;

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
      setProfile(null);
      setProfilePhone("");
      setPhoneStepComplete(false);
      await loadBootstrapRef.current(data.session?.user);
      if (active) setLoading(false);
    }).catch((error)=>{if(active){toast(errorText(error));setLoading(false);}});
    const {data:{subscription}} = supabase.auth.onAuthStateChange((_event,nextSession) => {
      if (!active) return;
      if(_event==="PASSWORD_RECOVERY"){setAuthMode("newpassword");setEmail(nextSession?.user?.email||"");setPassword("");setAuthOpen(true);}
      setSession(nextSession);
      if(_event==="SIGNED_IN"||_event==="SIGNED_OUT"||_event==="INITIAL_SESSION"){
        setProfile(null);
        setProfilePhone("");
        setPhoneStepComplete(false);
      }
      queueMicrotask(()=>loadBootstrapRef.current(nextSession?.user));
    });
    return () => { active=false; subscription.unsubscribe(); if(noticeTimer.current) clearTimeout(noticeTimer.current); };
  },[toast]);

  useEffect(()=>{
    setAdminMfaVerified(false);
  },[session?.user?.id,role,isAdmin]);

  // Restore the phone step when a valid saved profile phone is loaded.
  useEffect(() => {
    if (session && profile?.id===session.user.id && isValidContactPhone(profile?.phone)) {
      setPhoneStepComplete(true);
    } else if (!session) {
      setPhoneStepComplete(false);
    }
  }, [session, profile?.phone]);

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
    const selectedBranches=selectedStore.approvedOpenBranches||[];
    setBranches(selectedBranches);
    if(selectedStore.catalog_only){
      const importedProducts=catalogProducts
        .filter(product=>product.brand_id===selectedStore.catalog_brand_id)
        .map(product=>({...product,store_id:selectedStore.id,source_type:"catalog_import"}))
        .sort((a,b)=>String(a.name).localeCompare(String(b.name),"ar"));
      setProducts(importedProducts);
      setCart(current=>current.filter(item=>item.store_id===selectedStore.id));
      return ()=>{active=false;};
    }
    supabase.from("products")
      .select("id,name,description,category,price_mad,image_url,is_available,price_snapshots(id,branch_id,reference_price_mad,jib_addon_mad,price_kind,verification_status,observed_at),product_price_templates(id,reference_price_mad,jib_addon_mad,verification_status,source,source_url,verification_note,updated_at),branch_price_overrides(id,branch_id,reference_price_mad,jib_addon_mad,verification_status,source,source_url,verification_note,updated_at),product_option_groups(id,title,selection_type,is_required,min_select,max_select,display_order,product_options(id,name,price_delta_mad,is_active,display_order))")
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
  },[selectedStore,catalogProducts,toast]);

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

  async function signOut(){
    setBusy(true);
    try{
      const {error}=await supabase.auth.signOut();
      if(error)throw error;
      setScreen("home");
      toast("تم تسجيل الخروج.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

  async function saveProfilePhone(event){
    event.preventDefault();
    if(!session)return;
    const value=profilePhone.trim();
    if(!isValidContactPhone(value)){toast("أدخل رقم هاتف صحيحاً مع رمز البلد عند الحاجة.");return;}
    setBusy(true);
    try{
      const {data,error}=await supabase.from("profiles").update({phone:value}).eq("id",session.user.id).select("id,full_name,phone,avatar_url").single();
      if(error)throw error;
      setProfile(data);setPhoneStepComplete(true);toast("تم حفظ رقم الهاتف. يمكنك الآن إتمام الطلبات.");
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

  async function repriceCartForBranch(nextBranchId,items=cart){
    if(!items?.length)return true;
    const productIds=[...new Set(items.map(item=>item.id))];
    const [overrideResult,templateResult,snapshotResult]=await Promise.all([
      supabase.from("branch_price_overrides").select("product_id,reference_price_mad,jib_addon_mad,verification_status").eq("branch_id",nextBranchId).eq("verification_status","verified").in("product_id",productIds),
      supabase.from("product_price_templates").select("product_id,reference_price_mad,jib_addon_mad,verification_status,updated_at").eq("verification_status","verified").in("product_id",productIds),
      supabase.from("price_snapshots").select("product_id,reference_price_mad,jib_addon_mad,verification_status,price_kind,observed_at").eq("branch_id",nextBranchId).eq("verification_status","verified").eq("price_kind","exact").in("product_id",productIds)
    ]);
    const error=overrideResult.error||templateResult.error||snapshotResult.error;
    if(error){toast(errorText(error));return false;}
    const overrides=new Map((overrideResult.data||[]).map(row=>[row.product_id,row]));
    const templates=new Map((templateResult.data||[]).map(row=>[row.product_id,row]));
    const snapshots=new Map((snapshotResult.data||[]).map(row=>[row.product_id,row]));
    let removed=0,changed=0;
    const nextItems=[];
    for(const item of items){
      const price=overrides.get(item.id)||templates.get(item.id)||snapshots.get(item.id);
      if(!price){removed++;continue;}
      const nextPrice=Number(price.reference_price_mad)+Number(price.jib_addon_mad)+Number(item.customization_total_mad||0);
      if(Math.abs(nextPrice-Number(item.price_mad||0))>0.001)changed++;
      nextItems.push({...item,branch_id:nextBranchId,price_mad:nextPrice});
    }
    setCart(nextItems);
    if(removed||changed)toast("أُعيد تسعير السلة للفرع الجديد. تغيّر سعر "+changed+" منتج، وأُزيل "+removed+" منتج لغياب سعر مؤكد.");
    return true;
  }

  function addConfiguredProduct(product,optionIds=[],optionNames=[],customizationTotal=0,note="",editing=false){
    setCart((current)=>{
      const sameStore=current.length===0 || current[0].store_id===selectedStore?.id;
      if(!sameStore){toast("السلة مخصصة لمتجر واحد. أفرغ السلة قبل اختيار متجر آخر.");return current;}
      const existing=current.find((item)=>item.id===product.id);
      const nextPrice=product.price_mad==null?null:Number(product.price_mad)+Number(customizationTotal||0);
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
      return [...current,{...product,store_id:selectedStore.id,branch_id:product.branch_id||null,option_ids:optionIds,option_names:optionNames,note:String(note||"").trim(),customization_total_mad:Number(customizationTotal||0),price_mad:nextPrice,quantity:1}];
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

  async function placeOrder(_branchId){
    if(guardWrite())return;
    if(!session){setAuthOpen(true);toast("سجّل الدخول أولاً لإتمام الطلب.");return;}
    if(!customerLocation){toast("حدّد موقعك من الشريط العلوي قبل إتمام الطلب.");return;}
    if(!selectedStore || cart.length===0){toast("السلة فارغة.");return;}
    if(deliveryAddress.trim().length<8){toast("أدخل عنوان التوصيل بالتفصيل.");return;}
    if(selectedStore.catalog_only){
      if(!Number.isFinite(Number(customerLocation.latitude))||!Number.isFinite(Number(customerLocation.longitude))){
        toast("أعد تحديد دبوس موقع التوصيل قبل إرسال الطلب.");
        return;
      }
      const chosenBranch=selectNearestCatalogBranch(branches);
      if(!chosenBranch){
        toast("لا يوجد حالياً فرع مؤهل وموثّق لهذه العلامة في الرباط. لم يتم إرسال أي طلب.");
        return;
      }
      setBusy(true);
      try{
        const {data,error}=await supabase.rpc("create_customer_catalog_request",{
          p_customer_phone:profile?.phone||profilePhone,
          p_delivery_address:deliveryAddress.trim(),
          p_delivery_city:chosenBranch.city||"Rabat",
          p_customer_latitude:Number(customerLocation.latitude),
          p_customer_longitude:Number(customerLocation.longitude),
          p_import_branch_id:chosenBranch.id,
          p_items:cart.map(item=>({
            product_id:item.id,
            quantity:item.quantity,
            option_draft_ids:item.option_ids||[],
            preparation_note:item.note||""
          })),
          p_customer_note:null
        });
        if(error)throw error;
        setCart([]);
        setDeliveryAddress("");
        toast("تم تسجيل طلب الشراء للمراجعة. السعر والفرع يحتاجان التأكيد قبل اعتماد المبلغ النهائي. المرجع: "+String(data).slice(0,8));
      }catch(error){
        toast(errorText(error));
      }finally{
        setBusy(false);
      }
      return;
    }
    if(cartTotal<69){toast("الحد الأدنى للطلب هو 69 درهماً قبل رسوم التوصيل.");return;}
    const branch=selectNearestOperationalBranch(branches);
    if(!branch){toast("لا يوجد حالياً فرع مفتوح ومؤهل بأسعار مؤكدة لهذا المتجر.");return;}
    if(!Number.isFinite(Number(customerLocation.latitude))||!Number.isFinite(Number(customerLocation.longitude))){
      toast("أعد تحديد دبوس موقع التوصيل قبل تأكيد الطلب.");
      return;
    }
    const latitude=Number(customerLocation.latitude);
    const longitude=Number(customerLocation.longitude);
    if(cart.some(item=>item.branch_id&&item.branch_id!==branch.id)){
      await repriceCartForBranch(branch.id,cart);
      toast("تغيّر فرع الشراء. راجع الأسعار الجديدة في السلة ثم أعد تأكيد الطلب.");
      return;
    }
    setBusy(true);
    try{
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

  async function loadManager(){
    const [s,p,b,c,settings,settlements,allOrders,drafts,stagingPage1,stagingPage2,pendingImages,priceTemplates,priceOverrides,optionTemplates,auditEvents,customers,importBranches]=await Promise.all([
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
      supabase.rpc("admin_list_pending_catalog_images",{p_limit:200}),
      supabase.rpc("admin_list_product_price_templates",{p_limit:1000}),
      supabase.from("branch_price_overrides").select("id,product_id,branch_id,reference_price_mad,jib_addon_mad,verification_status,source,source_url,verification_note").order("updated_at",{ascending:false}).limit(1000),
      supabase.rpc("admin_list_product_option_templates",{p_limit:200}),
      supabase.rpc("admin_list_audit_events",{p_limit:100}),
      supabase.rpc("admin_list_customers",{p_limit:500,p_offset:0,p_search:null}),
      supabase.from("catalog_import_branches").select("id,branch_name,branch_type,address,city,latitude,longitude,maps_url,maps_url_type,opening_hours,hours_text,hours_status,source_url,source_type,location_status,approval_status,consent_status,consent_contact_name,consent_contact_role,consent_method,consent_recorded_at,consent_evidence_storage_path,is_ready_for_order,notes,import_store:catalog_import_stores(store_name)").eq("batch_id","472c0420-8074-4a13-ab0f-b13d77962e53").order("branch_name").limit(500)
    ]);
    for(const e of [s.error,p.error,b.error,c.error,settings.error,settlements.error,allOrders.error,drafts.error,stagingPage1.error,stagingPage2.error,pendingImages.error,priceTemplates.error,priceOverrides.error,optionTemplates.error,auditEvents.error,customers.error,importBranches.error])if(e)toast(errorText(e));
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
    setManagerPriceTemplates(priceTemplates.data||[]);
    setManagerBranchPriceOverrides(priceOverrides.data||[]);
    setManagerOptionTemplates(optionTemplates.data||[]);
    setManagerAuditEvents(auditEvents.data||[]);
    setManagerCustomers(customers.data||[]);
    setManagerImportBranches(importBranches.data||[]);
    if(settings.data){
      setDeliveryFee(settings.data.delivery_fee_enabled?String(settings.data.customer_delivery_fee_mad??""):"");
      setDeliveryFeeEnabled(settings.data.delivery_fee_enabled);
      setCourierCompensationModel(settings.data.courier_compensation_model==="A"?"A":settings.data.courier_compensation_model==="B"?"B":"unconfigured");
      setCourierAcceptanceDeadline(String(settings.data.courier_acceptance_deadline_seconds??60));
    }
  }
  useEffect(()=>{
    if(role!=="manager"||!isAdmin||!adminMfaVerified)return;
    loadManager();
    const timer=setInterval(loadManager,15000);
    return ()=>clearInterval(timer);
  },[role,isAdmin,adminMfaVerified]);

  async function saveProductOptionTemplate(input){
    if(guardWrite())return;
    setBusy(true);
    try{
      const {error}=input.id
        ? await supabase.rpc("admin_update_product_option_template",{p_template_id:input.id,p_name:input.name,p_description:input.description||null,p_group_definition:input.group_definition})
        : await supabase.rpc("admin_create_product_option_template",{p_name:input.name,p_description:input.description||null,p_group_definition:input.group_definition});
      if(error)throw error;
      await loadManager();
      toast("تم حفظ قالب التخصيص.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

  async function applyProductOptionTemplate(templateId,productIds){
    if(guardWrite())return;
    if(!productIds.length){toast("حدد منتجاً واحداً على الأقل.");return;}
    setBusy(true);
    try{
      const {data,error}=await supabase.rpc("admin_apply_product_option_template",{p_template_id:templateId,p_product_ids:productIds});
      if(error)throw error;
      await loadManager();
      toast("تم تطبيق القالب على "+Number(data||0)+" منتج دون تكرار المجموعات.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

  async function saveProductPriceTemplate(input){
    if(guardWrite())return;
    setBusy(true);
    try{
      const {error}=await supabase.rpc("admin_upsert_product_price_template",{
        p_product_id:input.product_id,
        p_reference_price_mad:Number(input.reference_price_mad),
        p_jib_addon_mad:Number(input.jib_addon_mad),
        p_verification_status:input.verification_status,
        p_source:input.source,
        p_source_url:input.source_url||null,
        p_verification_note:input.verification_note||null
      });
      if(error)throw error;
      await loadManager();
      await loadStores(customerLocation);
      toast("تم حفظ سعر العلامة وتطبيقه على الفروع التي لا تملك استثناءً.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

  async function saveBranchPriceOverride(input){
    if(guardWrite())return;
    setBusy(true);
    try{
      const {error}=await supabase.rpc("admin_upsert_branch_price_override",{
        p_product_id:input.product_id,
        p_branch_id:input.branch_id,
        p_reference_price_mad:Number(input.reference_price_mad),
        p_jib_addon_mad:Number(input.jib_addon_mad),
        p_verification_status:input.verification_status,
        p_source:input.source,
        p_source_url:input.source_url||null,
        p_verification_note:input.verification_note||null
      });
      if(error)throw error;
      await loadManager();
      await loadStores(customerLocation);
      toast("تم حفظ استثناء السعر لهذا الفرع فقط.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

  async function clearBranchPriceOverride(productId,branchId){
    if(guardWrite())return;
    if(!window.confirm("سيُحذف استثناء هذا الفرع ويعود إلى سعر العلامة. هل تريد المتابعة؟"))return;
    setBusy(true);
    try{
      const {error}=await supabase.rpc("admin_clear_branch_price_override",{p_product_id:productId,p_branch_id:branchId});
      if(error)throw error;
      await loadManager();
      await loadStores(customerLocation);
      toast("عاد الفرع إلى سعر العلامة.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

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

  async function assignCourierToOrder(orderId,courierId,reason){
    if(guardWrite())return;
    if(!courierId){toast("اختر مندوباً متصلاً ومعتمداً أولاً.");return;}
    if(String(reason||"").trim().length<5){toast("اكتب سبب الإسناد أو إعادة الإسناد.");return;}
    setBusy(true);
    try{
      const {error}=await supabase.rpc("admin_reassign_order",{p_order_id:orderId,p_courier_id:courierId,p_reason:reason.trim()});
      if(error)throw error;
      await loadManager();
      toast("تم إسناد الطلب/إعادة إسناده، وأُرسل إشعار فوري للمندوب الجديد.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

  async function updateOrderStatus(orderId,status,reason){
    if(guardWrite())return;
    if(String(reason||"").trim().length<5){toast("اكتب سبب تغيير الحالة.");return;}
    if(status==="cancelled"&&!window.confirm("سيتم إلغاء الطلب مع حفظ حالته السابقة وسبب الإلغاء. هل تريد المتابعة؟"))return;
    setBusy(true);
    try{
      const {error}=await supabase.rpc("admin_update_order_status",{p_order_id:orderId,p_status:status,p_reason:reason.trim()});
      if(error)throw error;
      await loadManager();
      toast(status==="cancelled"?"تم إلغاء الطلب وحفظ السبب والحالة السابقة.":"تم تحديث حالة الطلب وتسجيل التعديل.");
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
    if(!(/^(https:\/\/|storage:\/\/jib-branch-consents\/)/i.test(String(evidenceUrl||"").trim()))||String(note||"").trim().length<8){
      toast("ارفع دليل الإذن الخاص أو أدخل رابط HTTPS، وأضف ملاحظة توثيقية.");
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

  async function saveImportBranch(branchId,patch){
    if(guardWrite())return false;
    setBusy(true);
    try{
      const {error}=await supabase.from("catalog_import_branches").update(patch).eq("id",branchId);
      if(error)throw error;
      toast("تم حفظ بيانات الفرع في قائمة المراجعة.");
      await loadManager();
      return true;
    }catch(error){toast(errorText(error));return false;}
    finally{setBusy(false);}
  }

  async function uploadBranchConsentEvidence(branchId,file){
    if(guardWrite())return null;
    if(!file){toast("اختر صورة أو PDF للموافقة.");return null;}
    const allowed=["image/jpeg","image/png","image/webp","application/pdf"];
    if(!allowed.includes(file.type)||file.size>5*1024*1024){toast("الملف يجب أن يكون صورة JPG/PNG/WebP أو PDF وألا يتجاوز 5MB.");return null;}
    setBusy(true);
    try{
      const ext=file.type==="application/pdf"?"pdf":file.type==="image/png"?"png":file.type==="image/webp"?"webp":"jpg";
      const objectPath=branchId+"/"+crypto.randomUUID()+"."+ext;
      const {error}=await supabase.storage.from("jib-branch-consents").upload(objectPath,file,{contentType:file.type,upsert:false});
      if(error)throw error;
      toast("رُفع دليل الموافقة إلى التخزين الخاص. احفظ بيانات الفرع لإرفاقه.");
      return "storage://jib-branch-consents/"+objectPath;
    }catch(error){toast(errorText(error));return null;}
    finally{setBusy(false);}
  }

  async function openBranchConsentEvidence(storageUri){
    if(!storageUri?.startsWith("storage://jib-branch-consents/"))return;
    const objectPath=storageUri.slice("storage://jib-branch-consents/".length);
    const {data,error}=await supabase.storage.from("jib-branch-consents").createSignedUrl(objectPath,300);
    if(error){toast(errorText(error));return;}
    window.open(data.signedUrl,"_blank","noopener,noreferrer");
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
      if(!Number.isInteger(deadline)||deadline<60||deadline>900){toast("مهلة تأكيد المندوب يجب أن تكون بين 60 و900 ثانية.");return;}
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
    let jobsQuery=await supabase.from("orders").select("id,status,total_mad,cashier_total_mad,courier_fee_mad,delivery_address,customer_phone,customer_latitude,customer_longitude,created_at,store_id,courier_accepted_at,courier_acceptance_deadline_at,fulfillment_mode_snapshot,store:stores(name,phone),branch:store_branches!orders_branch_store_match(name,address,city,latitude,longitude,maps_url),order_items(id,product_name_snapshot,quantity,line_total_mad,reference_unit_price_mad,customization_total_mad,cashier_unit_price_mad,customization_snapshot)").eq("courier_id",session.user.id).in("status",["assigned","arrived_at_store","picked_up","shopping","paid_at_cashier","en_route","awaiting_customer_decision"]).order("created_at");
    if(jobsQuery.error){
      jobsQuery=await supabase.from("orders").select("id,status,total_mad,cashier_total_mad,courier_fee_mad,delivery_address,customer_phone,customer_latitude,customer_longitude,created_at,store_id,courier_accepted_at,courier_acceptance_deadline_at,fulfillment_mode_snapshot,store:stores(name,phone),branch:store_branches!orders_branch_store_match(name,address,city,latitude,longitude,maps_url),order_items(id,product_name_snapshot,quantity,line_total_mad,reference_unit_price_mad,customization_total_mad,cashier_unit_price_mad,customization_snapshot)").eq("courier_id",session.user.id).in("status",["assigned","picked_up"]).order("created_at");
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
    const branches=(store.approvedOpenBranches||[]);
    const distanceSort=(a,b)=>(a.distanceKm??Number.POSITIVE_INFINITY)-(b.distanceKm??Number.POSITIVE_INFINITY);
    const openBranches=branches.filter(branch=>branch.is_open_now===true).sort(distanceSort);
    const allBranches=branches.slice().sort(distanceSort);
    const nearest=openBranches[0]||allBranches[0]||null;
    return {...store,approvedOpenBranches:branches,nearestBranch:nearest,hasOpenBranch:openBranches.length>0};
  }).filter(store=>store.nearestBranch?.distanceKm!=null)
    .filter(store=>(category==="all"||store.category===category)&&
      (String(store.name||"").toLocaleLowerCase("ar").includes(search.toLocaleLowerCase("ar"))||
       String(store.city||"").toLocaleLowerCase("ar").includes(search.toLocaleLowerCase("ar"))||
       String(store.nearestBranch?.name||"").toLocaleLowerCase("ar").includes(search.toLocaleLowerCase("ar"))||
       String(store.productPreviews?.map(product=>product.name).join(" ")||"").toLocaleLowerCase("ar").includes(search.toLocaleLowerCase("ar"))))
    .sort((a,b)=>{
      if(a.hasOpenBranch!==b.hasOpenBranch)return a.hasOpenBranch?-1:1;
      const da=a.nearestBranch?.distanceKm??Number.POSITIVE_INFINITY;
      const db=b.nearestBranch?.distanceKm??Number.POSITIVE_INFINITY;
      return da-db;
    });
  if(window.location.pathname.startsWith("/legal/")) return <Suspense fallback={<div className="page-loading" role="status">جارٍ تحميل صفحة المعلومات…</div>}><LegalPages/></Suspense>;

  return <div className={"app-shell app-role-"+role}>
    {PREVIEW_READ_ONLY&&role!=="customer"&&<div className="preview-readonly-banner" role="status">معاينة JIB للقراءة فقط — تسجيل الدخول مسموح، أما إنشاء الطلبات وتعديل البيانات فموقوف مؤقتاً.</div>}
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
      

      <section className="content">
        {!supabaseConfigured?<SetupState/>:loading?<EmptyState title="جارٍ الاتصال" body="نجهز حسابك ونحمّل المتاجر الحقيقية المعتمدة."/>:
          role==="manager"&&!isAdmin?<EmptyState title="مساحة JIB Manager خاصة" body={session?"هذا الحساب لا يملك صلاحية إدارة JIB.":"سجّل الدخول بحساب المدير المعتمد للوصول إلى لوحة الإدارة."} action={!session?<button className="primary" onClick={()=>setAuthOpen(true)}>تسجيل الدخول</button>:null}/>:
          role==="manager"&&isAdmin&&!adminMfaVerified?<AdminMfaGate key={session?.user?.id||"admin"} onVerified={()=>setAdminMfaVerified(true)}/>:
          role==="manager"&&isAdmin&&adminMfaVerified?<ManagerScreen stores={managerStores} products={managerProducts} branches={pendingBranches} couriers={managerCouriers} settlements={managerSettlements} orders={managerOrders} updateOrderStatus={updateOrderStatus} priceTemplates={managerPriceTemplates} branchPriceOverrides={managerBranchPriceOverrides} savePriceTemplate={saveProductPriceTemplate} auditEvents={managerAuditEvents} customers={managerCustomers} importBranches={managerImportBranches} optionTemplates={managerOptionTemplates} saveOptionTemplate={saveProductOptionTemplate} applyOptionTemplate={applyProductOptionTemplate} saveBranchPriceOverride={saveBranchPriceOverride} clearBranchPriceOverride={clearBranchPriceOverride} createSettlement={createCourierSettlement} markSettlementPaid={markCourierSettlementPaid} reconcileCOD={reconcileCOD} review={reviewEntity} assignCourier={assignCourierToOrder} optionDrafts={managerOptionDrafts} reviewOptionDrafts={reviewOptionDrafts} catalogStaging={managerCatalogStaging} reviewCatalogProducts={reviewCatalogProducts} pendingImages={managerPendingImages} uploadCatalogImage={uploadCatalogPendingImage} approveCatalogImage={approveCatalogPendingImage} saveBranchProfile={saveManagedBranchProfile} saveImportBranch={saveImportBranch} uploadBranchConsentEvidence={uploadBranchConsentEvidence} openBranchConsentEvidence={openBranchConsentEvidence} uploadCatalogEvidence={uploadBranchConsentEvidence} openCatalogEvidence={openBranchConsentEvidence} setBranchVisibility={setManagedBranchVisibility} busy={busy} deliveryFee={deliveryFee} setDeliveryFee={setDeliveryFee} saveDeliverySettings={saveDeliverySettings} deliveryFeeEnabled={deliveryFeeEnabled} courierCompensationModel={courierCompensationModel} setCourierCompensationModel={setCourierCompensationModel} courierAcceptanceDeadline={courierAcceptanceDeadline} setCourierAcceptanceDeadline={setCourierAcceptanceDeadline}/>:
          role==="merchant"&&!merchantStores.length?<MerchantEntry session={session} auth={()=>setAuthOpen(true)} storeForm={newStore} setStoreForm={setNewStore} submitStore={requestStore} busy={busy}/>:
          role==="merchant"&&merchantStores.length?<MerchantScreen stores={merchantStores} selectedStoreId={merchantStoreId} setSelectedStoreId={setMerchantStoreId} orders={merchantOrders} products={pendingProducts} branches={pendingBranches.filter((b)=>b.store_id===merchantStoreId)} setBranchOpen={setMerchantBranchOpen} setProductAvailable={setMerchantProductAvailable} addProduct={addProduct} addBranch={addBranch} product={newProduct} setProduct={setNewProduct} branch={newBranch} setBranch={setNewBranch} busy={busy}/>:
          role==="courier"&&courier&&!courier.is_approved&&courier.kyc_status==="rejected"?<CourierApply courier={courier} form={courierForm} setForm={setCourierForm} kycFile={kycFile} setKycFile={setKycFile} submit={applyCourier} busy={busy}/>:
          role==="courier"&&courier?<CourierScreen courier={courier} online={courierOnline} setOnline={setOnline} warning={locationWarning} jobs={courierJobs} availableOrders={availableCourierOrders} claim={claimCourierOrder} ledger={ledger} walletSummary={walletSummary} step={courierStep} recordCashierPrice={recordCashierPrice} uploadPurchaseReceipt={uploadPurchaseReceipt} busy={busy}/>:
          role==="courier"&&!session?<EmptyState title="بوابة المندوب" body="سجّل الدخول أو أنشئ حساباً قبل تقديم طلب الانضمام كمندوب." action={<button className="primary" onClick={()=>setAuthOpen(true)}>تسجيل الدخول أو إنشاء حساب</button>}/>:
          role==="courier"&&!courier?<CourierApply form={courierForm} setForm={setCourierForm} kycFile={kycFile} setKycFile={setKycFile} submit={applyCourier} busy={busy}/>:
          screen==="store"&&selectedStore?<StoreScreen store={selectedStore} preferredBranchId={selectedStore.autoOrderBranch?.id||""} branches={branches} products={products} cart={cart} add={addToCart} edit={editCartItem} remove={changeQuantity} clearCart={()=>setCart([])} address={deliveryAddress} setAddress={setDeliveryAddress} total={cartTotal} deliverySettings={customerDeliverySettings} submit={placeOrder} repriceCart={repriceCartForBranch} busy={busy} back={()=>setScreen("home")}/>:
          screen==="account"&&session?<AccountScreen profile={profile} phone={profilePhone} setPhone={setProfilePhone} savePhone={saveProfilePhone} signOut={signOut} busy={busy} back={()=>setScreen("home")}/>:
          screen==="orders"&&session?<OrdersScreen orders={orders} decide={decideOrderAdjustment} cancel={async(id)=>{if(guardWrite())return;const {error}=await supabase.rpc("customer_cancel_order",{p_order_id:id});if(error)toast(errorText(error));else toast("تم إلغاء الطلب.");}}/>:
          screen==="orders"&&!session?<EmptyState title="سجّل الدخول أولاً" body="تحتاج إلى حساب لمتابعة طلباتك." action={<button className="primary" onClick={()=>setAuthOpen(true)}>تسجيل الدخول</button>}/>:
          <CustomerHome stores={visibleStores} homeProducts={customerLocation?homeProducts:[]} category={category} setCategory={setCategory} search={search} setSearch={setSearch} openStore={openStore} session={session} accountReady={Boolean(session&&profile?.id===session.user.id&&phoneStepComplete&&isValidContactPhone(profile?.phone))} phone={profilePhone} setPhone={setProfilePhone} savePhone={saveProfilePhone} auth={()=>setAuthOpen(true)} requestLocation={requestCustomerLocation} locationReady={Boolean(customerLocation)} locationLabel={customerLocationLabel} requestStore={()=>window.location.assign("/merchant")} orders={()=>session?setScreen("orders"):setAuthOpen(true)} account={()=>session?setScreen("account"):setAuthOpen(true)} cartCount={cart.reduce((sum,item)=>sum+item.quantity,0)} cartOpen={()=>{if(selectedStore)setScreen("store");else toast("اختر متجراً أولاً لعرض السلة.");}} storeForm={newStore} setStoreForm={setNewStore} submitStore={requestStore} busy={busy}/>
        }
      </section>
    </main>
    <footer><span>JIB © {new Date().getFullYear()}</span><span>Jib وتكايس على jib</span>{role!=="customer"&&<span>نسخة تجريبية — لا تمثل بعد خدمة تجارية مكتملة</span>}<nav className="legal-footer-links"><a href="/legal/terms">شروط الاستخدام</a><a href="/legal/privacy">الخصوصية</a><a href="/legal/refund">الاسترجاع</a><a href="/legal/cookies">الكوكيز</a><a href="/legal/delete-data">حذف البيانات</a></nav></footer>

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
function SetupState(){return <EmptyState title="ربط قاعدة البيانات مطلوب" body="إعدادات قاعدة بيانات JIB غير مكتملة في بيئة النشر. لا يتم عرض بيانات تجريبية أو متاجر وهمية."/>;}
function EmptyState({title,body,action}){return <div className="empty-state"><span className="empty-icon">⌖</span><h3>{title}</h3><p>{body}</p>{action}</div>;}
createRoot(document.getElementById("root")).render(
  <Suspense fallback={<div className="page-loading" role="status">جارٍ تحميل JIB…</div>}>
    <App/>
  </Suspense>
);
