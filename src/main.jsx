import React, { useCallback, useEffect, useRef, useState } from "react";
import { createRoot } from "react-dom/client";
import { publicSupabase, supabase, supabaseConfigured, supabaseConfigurationStatus, isReadOnlyPreview } from "./lib/supabase.js";
import { canManageStoreCatalog, getWorkspaceRecoveryPath, isValidContactPhone, resolveWorkspace } from "./lib/workspaces.js";
import { branchIsOpenNow, getOpenStoreIds, WEEK_DAYS } from "./lib/branch-availability.js";
import { getOrderProgress, ORDER_PROGRESS_STEPS } from "./lib/order-tracking.js";
import { restoreCart, restoreCatalogCart, updateCatalogCartQuantity } from "./lib/cart-storage.js";
import { getManagerAttentionOrders, getManagerDashboardMetrics } from "./lib/manager-dashboard.js";
import { createSingleFlight } from "./lib/single-flight.js";
import { getCurrentPosition, hasLocationSupport, isNativePlatform, requestCourierLocationPermissions, startCourierLocationTracking, stopCourierLocationTracking, updateCourierLocationHeaders } from "./lib/location.js";
import { BackgroundGeolocation } from "@capgo/background-geolocation";
import { syncFailedLocationLog } from "./lib/location-log.js";
import { getOrCreateOrderRequestId, clearOrderRequestId } from "./lib/order-idempotency.js";
import { MINIMUM_ORDER_SUBTOTAL_MAD, getMinimumOrderShortfall, meetsMinimumOrder } from "./lib/minimum-order.js";
import { filterCatalogProducts, filterCustomerDirectory, getCatalogBrandKey, getCatalogBrandNameForBranch, getCatalogDirectoryPricePresentation, getCatalogPricePresentation, getCatalogStoreCoverageLabel } from "./lib/customer-catalog.js";
import { isCatalogOrderSchemaMismatch } from "./lib/catalog-order-errors.js";
import { filterPilotCatalogDirectoryProducts, filterPilotCatalogStores } from "./lib/pilot-catalog-gates.js";
import { canVerifyImageRights, isHttpsEvidenceUrl } from "./lib/image-rights.js";
import { getProductImageFallback, isApprovedProductImage, shouldLabelIllustrativeImage } from "./lib/product-image-policy.js";
import { describeAuditAction, describeAuditEntity, formatAuditState } from "./lib/admin-audit.js";
import { CUSTOMER_DELIVERY_FEE_BANDS, COURIER_COMPENSATION_BANDS } from "./lib/delivery-pricing.js";
import { shouldTrackCourierLocation } from "./lib/courier-tracking.js";
import { getImportedBranchEvidence } from "./lib/import-branch-readiness.js";
import "@fontsource/tajawal/arabic-400.css";
import "@fontsource/tajawal/arabic-700.css";
import "./styles.css";

const CATEGORIES = [
  ["all","الكل"],["restaurant","مطاعم"],["cafe","مقاهي"],["grocery","بقالة"],["bakery","مخبزة"],
  ["pharmacy","صيدلية"],["parapharmacy","بارافارماسي"],["beauty","تجميل"],["retail","متاجر"],["fashion","ملابس وأزياء"],["electronics","إلكترونيات"],["electronics_accessories","إكسسوارات إلكترونية"],["electronics_games","ألعاب إلكترونية"],["home","المنزل"],["home_improvement","تحسين المنزل"],["flowers","زهور"],["optics","بصريات"],["pet_supplies","مستلزمات الحيوانات"],["sports","رياضة"],["toys","ألعاب"],["other","أخرى"]
];
const CATEGORY_LABEL = Object.fromEntries(CATEGORIES);

// PR14's image-review DB schema is not applied to the live project yet.
const PILOT_IMAGE_REVIEW_SCHEMA_READY = false;

const DEFAULT_OPENING_HOURS = Object.fromEntries(WEEK_DAYS.map(([day])=>[day,{open:"08:00",close:"01:00",closed:false}]));

const STATUS_LABEL = {
  pending:"قيد المراجعة",approved:"معتمد",rejected:"مرفوض",suspended:"موقوف",
  placed:"طلب جديد",accepted:"قبله المتجر",assigned:"أُسند للمندوب",picked_up:"في الطريق",delivered:"تم التسليم",cancelled:"ملغى"
};
const money = (value) => new Intl.NumberFormat("ar-MA",{style:"currency",currency:"MAD",maximumFractionDigits:2}).format(Number(value || 0));
const errorText = (error) => {
  const message = String(error?.message || error || "وقع خطأ غير متوقع");
  const known = {
    PREVIEW_READ_ONLY:"هذه معاينة متصلة ببيانات JIB للقراءة فقط؛ إنشاء الطلبات والتعديلات متوقفان حتى تجهيز قاعدة اختبار مستقلة.",
    AUTH_REQUIRED:"سجّل الدخول أولاً.",
    ADMIN_REQUIRED:"هذا الإجراء متاح لمدير JIB المعتمد فقط.",
    HTTPS_IMAGE_RIGHTS_EVIDENCE_REQUIRED:"أدخل رابط HTTPS لإذن استخدام الصورة المكتوب.",
    ALL_PRODUCTS_MUST_HAVE_HTTPS_IMAGE_URLS:"لا يمكن توثيق حق صورة غير صالحة أو غير آمنة.",
    DUPLICATE_PRODUCT_IDS:"تم تكرار منتج في طلب توثيق الصورة.",
    IMAGE_RIGHTS_BATCH_LIMIT_EXCEEDED:"قسّم مراجعة الصور إلى دفعات أصغر.",
    IMAGE_RIGHTS_VERIFICATION_COUNT_MISMATCH:"لم يتم توثيق جميع الصور المطلوبة؛ حدّث القائمة وحاول مجدداً.",
    STORE_NAME_REQUIRED:"أدخل اسم المتجر.",
    INVALID_STORE_CATEGORY:"اختر تصنيفاً صحيحاً.",
    CATALOG_REGION_UNAVAILABLE:"توقفت هذه المنطقة عن استقبال الطلبات حالياً. اختر متجراً من منطقة متاحة.",
    CATALOG_STORE_NOT_AVAILABLE:"هذا المتجر لم يعد متاحاً في دليل JIB.",
    BRANCH_NOT_AVAILABLE:"هذا الفرع غير متاح للطلب حالياً.",
    PRODUCT_NOT_AVAILABLE:"أحد المنتجات لم يعد متاحاً أو تغيّر اعتماده. حدّث السلة.",
    PRICE_CHANGED:"تغير سعر أحد المنتجات منذ فتح السلة. حدّث الصفحة وراجع الإجمالي الجديد.",
    DELIVERY_FEE_CHANGED:"تغيرت رسوم التوصيل. حدّث الصفحة لمراجعة المبلغ الجديد.",
    DELIVERY_PRICING_NOT_CONFIGURED:"لم يحدد المدير رسوم التوصيل بعد؛ لا يمكن تأكيد الطلب قبل ضبطها.",
    VALID_DELIVERY_LOCATION_REQUIRED:"نحتاج إلى موقع توصيل صالح لإرسال الطلب.",
    CUSTOMER_LOCATION_REQUIRED:"يجب السماح لـ JIB بتحديد موقعك قبل إرسال الطلب.",
    CUSTOMER_PHONE_REQUIRED:"أدخل رقم هاتف صالحاً في حسابك قبل الطلب.",
    COD_NOT_READY_FOR_RECONCILIATION:"لا يمكن مطابقة COD قبل إتمام التسليم وتحصيل المبلغ من الزبون.",
    COURIER_NOT_APPROVED:"حساب المندوب ما زال ينتظر اعتماد الإدارة.",
    COURIER_HAS_ACTIVE_ORDERS:"لا يمكنك إيقاف الاتصال أو تسجيل الخروج قبل تسليم الطلب النشط المسند إليك.",
    COURIER_KYC_DOCUMENT_REQUIRED:"لا يمكن اعتماد المندوب قبل إرفاق وثيقة الهوية.",
    KYC_DOCUMENT_NOT_UPLOADED:"لم يتم رفع وثيقة الهوية الخاصة بك بشكل صحيح.",
    LEGAL_NAME_REQUIRED:"أدخل الاسم الكامل كما يظهر في الوثيقة.",
    OWN_KYC_DOCUMENT_PATH_REQUIRED:"مسار وثيقة الهوية غير صالح.",
    COURIER_NOT_ONLINE:"ابدأ ورديتك لاستقبال الطلبات وتفعيل تتبع الموقع أثناء العمل.",
    COURIER_NOT_ONLINE_OR_LOCATION_STALE:"المندوب غير متصل أو أن آخر تحديث لموقعه تجاوز 60 ثانية.",
    ORDER_NOT_WAITING_FOR_MANUAL_ASSIGNMENT:"لم يعد الطلب ينتظر الإسناد اليدوي؛ حدّث قائمة الطلبات.",
    LOCATION_PERMISSION_REQUIRED:"اسمح للتطبيق باستخدام موقعك لتفعيل التوصيل.",
    BACKGROUND_LOCATION_PERMISSION_REQUIRED:"فعّل إذن الموقع طوال الوقت من إعدادات Android.",
    LOCATION_NOTIFICATION_PERMISSION_REQUIRED:"اسمح بإشعارات JIB حتى يستمر تتبع الموقع أثناء الوردية النشطة.",
    LOCATION_AUTH_CONFIGURATION_MISSING:"إعدادات التتبع غير مكتملة؛ أعد المحاولة لاحقاً.",
    LOCATION_LOG_OWNER_MISMATCH:"يوجد سجل GPS غير مكتمل مرتبط بحساب مندوب آخر. سجّل الدخول بالحساب السابق واتصل بالإنترنت لمزامنته قبل تبديل الحساب.",
    LOCATION_LOG_OWNER_STORAGE_UNAVAILABLE:"تعذر تأمين ملكية سجل GPS على هذا الهاتف؛ لم يبدأ التتبع حفاظاً على خصوصية المندوب.",
    ORDER_NOT_AVAILABLE_TO_MERCHANT:"الطلب غير متاح أو سبق أن عالجه المتجر.",
    ORDER_NOT_ASSIGNED_TO_YOU:"هذا الطلب غير مسند إلى حسابك.",
    INVALID_ORDER_STATE_TRANSITION:"حالة الطلب لا تسمح بهذه الخطوة."
  };
  const key = Object.keys(known).find((candidate) => message.includes(candidate));
  return key ? known[key] : message.replace(/^.*?ERROR:\s*/,"");
};
const ROUTE_ROLE = resolveWorkspace(window.location.pathname, import.meta.env.VITE_JIB_WORKSPACE);
const AUTH_REDIRECT_ORIGIN = import.meta.env.VITE_JIB_AUTH_ORIGIN?.trim() || window.location.origin;

function App() {
  const [session,setSession] = useState(null);
  const accessTokenRef = useRef(null);
  accessTokenRef.current = session?.access_token ?? null;
  const [profile,setProfile] = useState(null);
  const [isAdmin,setIsAdmin] = useState(false);
  const [merchantStores,setMerchantStores] = useState([]);
  const [courier,setCourier] = useState(null);
  const [theme,setTheme] = useState(() => {
    try {
      const saved = window.localStorage.getItem("jib-theme");
      return saved === "dark" || saved === "light" ? saved : "system";
    } catch {
      return "system";
    }
  });
  const role = ROUTE_ROLE;
  const [loading,setLoading] = useState(true);
  const [busy,setBusy] = useState(false);
  const [notice,setNotice] = useState("");
  const [authOpen,setAuthOpen] = useState(false);
  const [authMode,setAuthMode] = useState("signin");
  const [email,setEmail] = useState("");
  const [password,setPassword] = useState("");
  const [showPassword,setShowPassword] = useState(false);
  const [fullName,setFullName] = useState("");
  const [phone,setPhone] = useState("");
  const [profilePhone,setProfilePhone] = useState("");
  const [screen,setScreen] = useState("home");
  const [workspaceMenuOpen,setWorkspaceMenuOpen] = useState(false);
  const [stores,setStores] = useState([]);
  const [customerBranches,setCustomerBranches] = useState([]);
  const [approvedStoreCount,setApprovedStoreCount] = useState(0);
  const [catalogStores,setCatalogStores] = useState([]);
  const [catalogProductIndex,setCatalogProductIndex] = useState([]);
  const [catalogIndexLoading,setCatalogIndexLoading] = useState(false);
  const [catalogIndexError,setCatalogIndexError] = useState("");
  const [selectedCatalogStore,setSelectedCatalogStore] = useState(null);
  const [catalogProducts,setCatalogProducts] = useState([]);
  const [catalogProductsLoading,setCatalogProductsLoading] = useState(false);
  const [catalogCart,setCatalogCart] = useState(() => {
    if (typeof window === "undefined") return [];
    try { return restoreCatalogCart(window.localStorage.getItem("jib-catalog-cart-v1")); }
    catch { return []; }
  });
  const [catalogOrders,setCatalogOrders] = useState([]);
  const [managerCatalogOrders,setManagerCatalogOrders] = useState([]);
  const [category,setCategory] = useState("all");
  const [search,setSearch] = useState("");
  const [selectedStore,setSelectedStore] = useState(null);
  const [branches,setBranches] = useState([]);
  const [products,setProducts] = useState([]);
  const [homeProducts,setHomeProducts] = useState([]);
  const [cart,setCart] = useState(() => {
    if (typeof window === "undefined") return [];
    try {
      return restoreCart(window.localStorage.getItem("jib-cart-v1"));
    } catch {
      return [];
    }
  });
  const [deliveryAddress,setDeliveryAddress] = useState("");
  const [customerDeliverySettings,setCustomerDeliverySettings] = useState(null);
  const [orders,setOrders] = useState([]);
  const [liveLocations,setLiveLocations] = useState([]);
  const [merchantOrders,setMerchantOrders] = useState([]);
  const [pendingProducts,setPendingProducts] = useState([]);
  const [pendingBranches,setPendingBranches] = useState([]);
  const [managerCouriers,setManagerCouriers] = useState([]);
  const [managerCourierRoutes,setManagerCourierRoutes] = useState({});
  const [managerStores,setManagerStores] = useState([]);
  const [managerProducts,setManagerProducts] = useState([]);
  const [catalogImportStores,setCatalogImportStores] = useState([]);
  const [catalogImportProducts,setCatalogImportProducts] = useState([]);
  const [managerCatalogRegions,setManagerCatalogRegions] = useState([]);
  const [managerSettlements,setManagerSettlements] = useState([]);
  const [managerOrders,setManagerOrders] = useState([]);
  const [managerAuditEvents,setManagerAuditEvents] = useState([]);
  const [deliveryFeeEnabled,setDeliveryFeeEnabled] = useState(false);
  const [courierOnline,setCourierOnline] = useState(false);
  const [courierJobs,setCourierJobs] = useState([]);
  const [ledger,setLedger] = useState([]);
  const [walletSummary,setWalletSummary] = useState({delivery_balance_mad:0,cod_held_mad:0});
  const [locationWarning,setLocationWarning] = useState("");
  const [customerLocation,setCustomerLocation] = useState(null);
  const [customerLocationStatus,setCustomerLocationStatus] = useState("idle");
  const [customerLocationError,setCustomerLocationError] = useState("");
  const [newStore,setNewStore] = useState({name:"",category:"restaurant",city:"Rabat",phone:"",description:""});
  const [newProduct,setNewProduct] = useState({name:"",price:"",category:"",description:"",image_url:""});
  const [newBranch,setNewBranch] = useState({name:"",address:"",city:"Rabat",latitude:"",longitude:""});
  const [courierForm,setCourierForm] = useState({legal_name:"",city:"Rabat",vehicle_type:"motorcycle"});
  const [courierInviteEmail,setCourierInviteEmail] = useState("");
  const [kycFile,setKycFile] = useState(null);
  const [merchantStoreId,setMerchantStoreId] = useState("");
  const lastSentAt = useRef(0);
  const lastLocationAtRef = useRef(null);
  const watchRef = useRef(null);
  const noticeTimer = useRef(null);
  const orderSubmissionRef = useRef(null);
  const catalogOrderSubmissionRef = useRef(null);
  const catalogLoadSequenceRef = useRef(0);
  if (orderSubmissionRef.current === null) orderSubmissionRef.current = createSingleFlight();
  if (catalogOrderSubmissionRef.current === null) catalogOrderSubmissionRef.current = createSingleFlight();

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    try {
      window.localStorage.setItem("jib-theme",theme);
    } catch {
      // Theme persistence is optional; the current session still uses the selected theme.
    }
  },[theme]);

  const cycleTheme = useCallback(() => {
    setTheme(current => current === "system" ? "dark" : current === "dark" ? "light" : "system");
  },[]);

  useEffect(() => {
    try {
      if (cart.length) window.localStorage.setItem("jib-cart-v1", JSON.stringify(cart));
      else window.localStorage.removeItem("jib-cart-v1");
    } catch {
      // Private browsing or storage quota errors must not block ordering.
    }
  }, [cart]);

  useEffect(() => {
    try {
      if (catalogCart.length) window.localStorage.setItem("jib-catalog-cart-v1", JSON.stringify(catalogCart));
      else window.localStorage.removeItem("jib-catalog-cart-v1");
    } catch {
      // Storage failures must not block catalog browsing or ordering.
    }
  }, [catalogCart]);

  const toast = useCallback((message) => {
    setNotice(message);
    if (noticeTimer.current) clearTimeout(noticeTimer.current);
    noticeTimer.current = setTimeout(()=>setNotice(""),5000);
  },[]);

  const captureCustomerLocation = useCallback(async () => {
    if (!hasLocationSupport()) {
      setCustomerLocation(null);
      setCustomerLocationStatus("unavailable");
      setCustomerLocationError("هذا الجهاز لا يدعم تحديد الموقع الجغرافي.");
      return null;
    }
    setCustomerLocationStatus("locating");
    setCustomerLocationError("");
    try {
      const position = await getCurrentPosition({
        enableHighAccuracy: true,
        maximumAge: 0,
        timeout: 20000
      });
      const latitude = Number(position?.coords?.latitude);
      const longitude = Number(position?.coords?.longitude);
      const accuracy = Number(position?.coords?.accuracy);
      if (!Number.isFinite(latitude) || latitude < -90 || latitude > 90 ||
          !Number.isFinite(longitude) || longitude < -180 || longitude > 180) {
        throw new Error("LOCATION_COORDINATES_INVALID");
      }
      const location = {
        latitude,
        longitude,
        accuracy: Number.isFinite(accuracy) ? accuracy : null,
        capturedAt: new Date().toISOString()
      };
      setCustomerLocation(location);
      setCustomerLocationStatus("ready");
      setCustomerLocationError("");
      return location;
    } catch (error) {
      setCustomerLocation(null);
      const denied = error?.code === 1 ||
        String(error?.message || "").toLowerCase().includes("denied") ||
        String(error?.message || "").includes("PERMISSION_DENIED");
      setCustomerLocationStatus(denied ? "denied" : "error");
      setCustomerLocationError(denied
        ? "رفضت إذن الموقع. فعّله من إعدادات الهاتف حتى تتمكن من إرسال طلبية."
        : "تعذر تحديد موقعك. فعّل GPS وتأكد من اتصالك ثم أعد المحاولة.");
      return null;
    }
  }, []);

  useEffect(() => {
    if (role !== "customer" || isReadOnlyPreview) return;
    void captureCustomerLocation();
  }, [role, captureCustomerLocation]);

  const loadCustomerDeliverySettings = useCallback(async () => {
    if (!supabaseConfigured) return;
    const {data,error}=await publicSupabase.from("delivery_settings")
      .select("delivery_fee_enabled").eq("singleton",true).maybeSingle();
    if(error){toast(errorText(error));setCustomerDeliverySettings(null);}
    else setCustomerDeliverySettings(data||null);
  },[toast]);

  const loadStores = useCallback(async () => {
    if (!supabaseConfigured) return;
    const [storesResult,branchesResult] = await Promise.all([
      supabase.from("stores")
        .select("id,name,category,description,city,logo_url,status")
        .eq("status","approved").order("name").limit(100),
      publicSupabase.from("customer_store_branches")
        .select("id,store_id,name,city,status,is_open,hours_mode,timezone,opening_hours,availability_override")
        .eq("status","approved").eq("is_open",true).limit(500)
    ]);
    if (storesResult.error || branchesResult.error) {
      toast(errorText(storesResult.error || branchesResult.error));
      setStores([]);
      setCustomerBranches([]);
      setApprovedStoreCount(0);
      return;
    }
    const approvedStores = storesResult.data || [];
    const openBranches = branchesResult.data || [];
    setCustomerBranches(openBranches);
    const openStoreIds = getOpenStoreIds(openBranches);
    setApprovedStoreCount(approvedStores.length);
    setStores(approvedStores.filter(store => openStoreIds.has(store.id)));
  },[toast]);

  const loadHomeProducts = useCallback(async () => {
    if (!supabaseConfigured) return;
    const { data, error } = await publicSupabase.from("customer_store_products")
      .select("id,store_id,name,description,category,price_mad,image_url,is_available,created_at")
      .eq("is_available", true)
      .in("name", ["Big Mac®", "Moyenne McShaker™ Fries – Assaisonnement BBQ", "Grand Jus d'orange"])
      .order("name", { ascending: true })
      .limit(20);
    if (error) {
      setHomeProducts([]);
      toast("تعذر تحميل المنتجات التشغيلية: " + errorText(error));
      return;
    }
    setHomeProducts(data || []);
  }, [toast]);

  const loadCustomerCatalog = useCallback(async () => {
    if (!supabaseConfigured) return;
    setCatalogIndexLoading(true);
    setCatalogIndexError("");
    try {
      const [storesResult,productsResult]=await Promise.all([
        publicSupabase.from("customer_catalog_stores")
          .select("*")
          .order("listing_type").order("store_name").limit(500),
        publicSupabase.from("customer_catalog_products")
          .select("*")
          .limit(2000)
      ]);
      if(storesResult.error) throw storesResult.error;
      // Source import approval is not an approved operational branch or a sellable price.
      setCatalogStores(filterPilotCatalogStores(storesResult.data||[]));
      if(productsResult.error) throw productsResult.error;
      setCatalogProductIndex(filterPilotCatalogDirectoryProducts(productsResult.data||[]));
    } catch(error) {
      const message=errorText(error);
      setCatalogIndexError(message);
      setCatalogStores([]);
      setCatalogProductIndex([]);
      toast("تعذر تحميل دليل JIB: "+message);
    } finally {
      setCatalogIndexLoading(false);
    }
  },[toast]);

  useEffect(() => {
    if (role !== "customer" || screen !== "home" || !supabaseConfigured) return;
    void loadStores();
    void loadCustomerCatalog();
    void loadHomeProducts();
    const timer = setInterval(() => {
      void loadStores();
      void loadCustomerCatalog();
      void loadHomeProducts();
    }, 60_000);
    return () => clearInterval(timer);
  }, [role, screen, loadStores, loadCustomerCatalog, loadHomeProducts]);

  const loadBootstrap = useCallback(async (user) => {
    if (!supabaseConfigured || !user) {
      setProfile(null); setProfilePhone(""); setIsAdmin(false); setMerchantStores([]); setCourier(null);
      setCourierOnline(false); await Promise.all([loadStores(),loadCustomerDeliverySettings(),loadCustomerCatalog()]); return;
    }
    const [p,a,m,c] = await Promise.all([
      supabase.from("profiles").select("id,full_name,phone,avatar_url").eq("id",user.id).maybeSingle(),
      supabase.from("admin_users").select("user_id").eq("user_id",user.id).maybeSingle(),
      supabase.from("store_members").select("store_id,member_role").eq("user_id",user.id),
      supabase.from("courier_profiles").select("user_id,legal_name,identity_document_path,kyc_status,kyc_review_note,city,vehicle_type,is_approved,is_online,last_seen_at").eq("user_id",user.id).maybeSingle()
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
    await Promise.all([loadStores(),loadCustomerDeliverySettings(),loadCustomerCatalog()]);
  },[loadStores,loadCustomerDeliverySettings,loadCustomerCatalog,toast]);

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

  useEffect(() => {
    // Remove the legacy app-shell worker/caches once. Never register the retirement
    // worker again: it unregisters itself and performs one navigation on activation.
    const cleanupKey = "jib-legacy-sw-cleanup-2026-12-14";
    try {
      if (window.localStorage.getItem(cleanupKey) === "done") return;
    } catch (_) {}
    const tasks = [];
    if ("serviceWorker" in navigator) {
      tasks.push(
        navigator.serviceWorker.getRegistrations()
          .then(registrations => Promise.all(registrations.map(registration => registration.unregister())))
          .catch(() => {})
      );
    }
    if ("caches" in window) {
      tasks.push(
        window.caches.keys()
          .then(names => Promise.all(names.map(name => window.caches.delete(name))))
          .catch(() => {})
      );
    }
    Promise.all(tasks).finally(() => {
      try { window.localStorage.setItem(cleanupKey, "done"); } catch (_) {}
    });
  },[]);

  useEffect(() => {
    if (!selectedStore || !supabaseConfigured) { setBranches([]); setProducts([]); return; }
    let active = true;
    Promise.all([
      publicSupabase.from("customer_store_branches").select("id,name,city,is_open,status,hours_mode,timezone,opening_hours,availability_override").eq("store_id",selectedStore.id).eq("status","approved").order("name"),
      publicSupabase.from("customer_store_products").select("*").eq("store_id",selectedStore.id).eq("is_available",true).order("name")
    ]).then(([b,p])=>{
      if (!active) return;
      if (b.error) toast(errorText(b.error)); else setBranches((b.data || []).map(branch=>({...branch,is_open:branchIsOpenNow(branch)})));
      if (p.error) toast(errorText(p.error)); else setProducts(p.data || []);
      setCart((current)=>current.filter((item)=>item.store_id===selectedStore.id));
    });
    const availabilityTimer=setInterval(async()=>{
      const {data,error}=await publicSupabase.from("customer_store_branches").select("id,name,city,is_open,status,hours_mode,timezone,opening_hours,availability_override").eq("store_id",selectedStore.id).eq("status","approved").order("name");
      if(active&&!error)setBranches((data||[]).map(branch=>({...branch,is_open:branchIsOpenNow(branch)})));
    },60000);
    return ()=>{active=false;clearInterval(availabilityTimer);};
  },[selectedStore,toast]);

  useEffect(() => {
    if (screen !== "orders" || !session || !supabaseConfigured) return;
    let active=true;
    const load=async()=>{
      const [ordersResult,locationsResult]=await Promise.all([
        supabase.from("orders").select("id,status,subtotal_mad,delivery_fee_mad,total_mad,created_at,delivery_address,store_id,branch_id,courier_fee_mad,payment_status,order_items(product_name_snapshot,quantity,line_total_mad,customization_snapshot,customization_total_mad)")
          .eq("customer_id",session.user.id).order("created_at",{ascending:false}).limit(50),
        supabase.rpc("get_customer_order_live_locations")
      ]);
      if (!active) return;
      if(ordersResult.error)toast(errorText(ordersResult.error));else setOrders(ordersResult.data||[]);
      if(!locationsResult.error)setLiveLocations(locationsResult.data||[]);
    };
    load();
    const channel=supabase.channel("customer-orders-"+session.user.id)
      .on("postgres_changes",{event:"*",schema:"public",table:"orders",filter:"customer_id=eq."+session.user.id},load)
      .subscribe();
    const timer=setInterval(load,15000);
    return ()=>{active=false;clearInterval(timer);supabase.removeChannel(channel);};
  },[screen,session,toast]);

  useEffect(() => {
    if (isReadOnlyPreview || !shouldTrackCourierLocation({role,userId:session?.user?.id,isApproved:courier?.is_approved,isOnline:courierOnline}) || !supabaseConfigured) return;
    if (!hasLocationSupport()) { setLocationWarning("هذا الجهاز لا يتيح تحديد الموقع."); return; }
    let active=true;
    const native=isNativePlatform();
    setLocationWarning("");

    const reportLocation = async (position) => {
      lastLocationAtRef.current=Date.now();
      if(native){if(active)setLocationWarning("");return;}
      const now=Date.now();
      if(now-lastSentAt.current<20000) return;
      lastSentAt.current=now;
      const {latitude,longitude,accuracy}=position.coords;
      const {error}=await supabase.rpc("courier_heartbeat",{p_latitude:latitude,p_longitude:longitude,p_accuracy_m:accuracy ?? null});
      if(!active)return;
      if(error) setLocationWarning(errorText(error));
      else setLocationWarning("");
    };
    const locationError = (error) => {
      if(!active)return;
      const code=String(error?.code||"");
      const denied=error?.code===1 || code.includes("0003") || code==="NOT_AUTHORIZED";
      setLocationWarning(denied?"اسمح بإذن الموقع طوال الوقت وإشعارات JIB ليظل موقعك محدثاً طوال جلسة الدخول.":"تعذر تحديث موقع المندوب.");
    };

    const startTracking=async()=>{
      const stop=await startCourierLocationTracking({
        accessToken:accessTokenRef.current,
        courierId:session.user.id,
        onPosition:reportLocation,
        onError:locationError
      });
      await updateCourierLocationHeaders(accessTokenRef.current);
      if(!active) await stop();
      else watchRef.current=stop;
    };
    void startTracking().catch(async(error)=>{
      if(!active)return;
      setLocationWarning(errorText(error));
      const {error:offlineError}=await supabase.rpc("courier_set_online",{p_online:false,p_latitude:null,p_longitude:null});
      if(offlineError)setLocationWarning(errorText(offlineError));
      else setCourierOnline(false);
    });

    const requestCurrentLocation=()=>{
      getCurrentPosition({enableHighAccuracy:true,maximumAge:0,timeout:15000})
        .then(reportLocation).catch(locationError);
    };
    if(!native)requestCurrentLocation();
    const heartbeatTimer=!native?setInterval(requestCurrentLocation,25000):null;
    const staleTimer=setInterval(()=>{
      if(lastLocationAtRef.current && Date.now()-lastLocationAtRef.current>60000) {
        setLocationWarning("لم يصل تحديث موقع منذ أكثر من 60 ثانية. تحقق من GPS والاتصال.");
      }
    },10000);
    return ()=>{
      active=false;
      if(watchRef.current!==null){
        const stop=watchRef.current;
        watchRef.current=null;
        void stop();
      }
      if(heartbeatTimer)clearInterval(heartbeatTimer);
      clearInterval(staleTimer);
    };
  },[role,courier?.is_approved,courierOnline,session?.user?.id]);

  useEffect(() => {
    if (screen !== "catalog-orders" || !session || !supabaseConfigured) return;
    let active=true;
    const load=async()=>{
      const {data,error}=await supabase.from("catalog_orders").select("id,status,customer_phone,delivery_address,delivery_city,customer_note,manager_note,subtotal_mad,created_at,updated_at,catalog_order_items(store_name_snapshot,product_name_snapshot,unit_price_mad,quantity,line_total_mad)").eq("customer_id",session.user.id).order("created_at",{ascending:false}).limit(50);
      if(!active)return;if(error)toast(errorText(error));else setCatalogOrders(data||[]);
    };
    load();
    const channel=supabase.channel("customer-catalog-orders-"+session.user.id).on("postgres_changes",{event:"*",schema:"public",table:"catalog_orders",filter:"customer_id=eq."+session.user.id},load).subscribe();
    const timer=setInterval(load,15000);
    return()=>{active=false;clearInterval(timer);supabase.removeChannel(channel);};
  },[screen,session,toast]);

  useEffect(()=>{
    if(!shouldTrackCourierLocation({role,userId:session?.user?.id,isApproved:courier?.is_approved,isOnline:courierOnline}) || !isNativePlatform() || !session?.access_token)return;
    updateCourierLocationHeaders(accessTokenRef.current).catch((error)=>setLocationWarning(errorText(error)));
  },[role,courier?.is_approved,courierOnline,session?.access_token]);


  useEffect(()=>{
    if(isReadOnlyPreview || role!=="courier" || !session?.user?.id || !courier?.is_approved || !courierOnline || !isNativePlatform())return;
    let active=true;
    let running=false;

    const syncLocationLog=async()=>{
      if(running || (typeof navigator!=="undefined" && navigator.onLine===false))return;
      running=true;
      try{
        const result=await syncFailedLocationLog({
          courierId:session.user.id,
          getLocationLog:(options)=>BackgroundGeolocation.getLocationLog(options),
          clearLocationLog:(options)=>BackgroundGeolocation.clearLocationLog(options),
          storage:window.localStorage,
          recordLocation:async(entry)=>{
            const {error}=await supabase.rpc("courier_ingest_location",{
              p_event_id:entry.eventId,
              p_latitude:entry.latitude,
              p_longitude:entry.longitude,
              p_accuracy_m:entry.accuracy,
              p_recorded_at:entry.recordedAt
            });
            if(error)throw error;
          }
        });
        if(active && result.blockedBy==="sync_error" && result.errorMessage){
          setLocationWarning("تعذرت مزامنة بعض نقاط GPS المحفوظة: "+result.errorMessage);
        }else if(active && result.replayed>0){
          setLocationWarning("");
        }
      }catch(error){
        if(active)setLocationWarning(errorText(error));
      }finally{
        running=false;
      }
    };

    const onVisibilityChange=()=>{if(document.visibilityState==="visible")void syncLocationLog();};
    void syncLocationLog();
    window.addEventListener("online",syncLocationLog);
    document.addEventListener("visibilitychange",onVisibilityChange);
    const timer=setInterval(syncLocationLog,60000);
    return ()=>{
      active=false;
      window.removeEventListener("online",syncLocationLog);
      document.removeEventListener("visibilitychange",onVisibilityChange);
      clearInterval(timer);
    };
  },[role,session?.user?.id,courier?.is_approved,courierOnline]);

  async function submitAuth(event) {
    event.preventDefault(); if(!supabaseConfigured)return;
    setBusy(true);
    try {
      if(authMode==="reset"){
        const recoveryPath=getWorkspaceRecoveryPath(role);
        const {error}=await supabase.auth.resetPasswordForEmail(email.trim(),{redirectTo:AUTH_REDIRECT_ORIGIN+recoveryPath});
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
    if(role==="courier"&&courier?.is_approved){
      const {error}=await supabase.rpc("courier_set_online",{p_online:false,p_latitude:null,p_longitude:null});
      if(error){toast(errorText(error));return;}
    }
    if(watchRef.current!==null){
      const stop=watchRef.current;
      watchRef.current=null;
      await stop();
    }
    await stopCourierLocationTracking();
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

  function addCatalogToCart(product){
    if(!session){setAuthOpen(true);toast("سجّل الدخول أولاً لإضافة المنتجات إلى السلة.");return;}
    if(selectedCatalogStore?.is_orderable!==true||product?.is_orderable!==true){
      toast("هذا الفرع لم يُفعّل بعد للطلبات المباشرة. يمكنك تصفح القائمة والأسعار المرجعية فقط.");
      return;
    }
    const price=getCatalogPricePresentation(product);
    if(price.amount===null||price.amount<=0){toast("هذا المنتج يحتاج إلى تحديد سعره من JIB Manager قبل شرائه.");return;}
    const listingId=selectedCatalogStore?.id;if(!listingId)return;
    if(catalogCart.length&&catalogCart[0].catalog_store_id!==listingId){toast("سلة الكتالوغ مخصصة لعلامة واحدة. أكمل الطلب الحالي أو أفرغ السلة أولاً.");return;}
    setCatalogCart(current=>{
      const existing=current.find(item=>item.id===product.id);
      return existing?current.map(item=>item.id===product.id?{...item,quantity:Math.min(50,item.quantity+1)}:item):[...current,{...product,catalog_store_id:listingId,store_label:selectedCatalogStore.store_name,price_mad:price.amount,quantity:1}];
    });
    toast("أُضيف المنتج إلى سلة JIB.");
  }
  function changeCatalogQuantity(productId,delta){setCatalogCart(current=>updateCatalogCartQuantity(current,productId,delta));}
  const catalogCartTotal=catalogCart.reduce((sum,item)=>sum+Number(item.price_mad)*item.quantity,0);
  async function loadCustomerCatalogOrders(){
    if(!session?.user?.id)return;
    const {data,error}=await supabase.from("catalog_orders").select("id,status,customer_phone,delivery_address,delivery_city,customer_note,manager_note,subtotal_mad,created_at,updated_at,catalog_order_items(store_name_snapshot,product_name_snapshot,unit_price_mad,quantity,line_total_mad)").eq("customer_id",session.user.id).order("created_at",{ascending:false}).limit(50);
    if(error){toast(errorText(error));return;}setCatalogOrders(data||[]);
  }
  async function submitCatalogOrder(event){
    event.preventDefault();
    toast("مسار طلب الكتالوج القديم متوقف مؤقتاً؛ لا تُقبل طلبات من أسعار مرجعية أو فروع غير مربوطة. استخدم المتاجر التشغيلية المعتمدة فقط.");
  }

  async function openCatalogStore(store){
    const requestId=++catalogLoadSequenceRef.current;
    const normalizedBrandName=getCatalogBrandKey(
      store.listing_type==="branch_listing"
        ?getCatalogBrandNameForBranch(store.store_name)
        :store.store_name
    );
    const sourceIds=new Set(store.source_store_ids||[]);
    let productStores=sourceIds.size
      ?catalogStores.filter(item=>item.listing_type==="brand_listing"&&sourceIds.has(item.id))
      :catalogStores.filter(item=>item.listing_type==="brand_listing"&&getCatalogBrandKey(item.store_name)===normalizedBrandName);

    setSelectedCatalogStore({...store,product_source_name:productStores.map(item=>item.store_name).filter(Boolean).join("، ")||null});
    setCatalogProducts([]);
    setCatalogProductsLoading(true);
    setScreen("catalog-store");

    try{
      // Products are stored against their source brand record, while branch
      // records are directory metadata only. Resolve all source rows for the
      // normalized brand so a branch card never opens an empty sibling row.
      if(requestId!==catalogLoadSequenceRef.current)return;
      const sourceStoreIds=productStores.length
        ?[...new Set(productStores.map(item=>item.id))]
        :[];
      const sourceNames=[...new Set(productStores.map(item=>item.store_name).filter(Boolean))];
      setSelectedCatalogStore({...store,product_source_name:sourceNames.join("، ")||null});
      if(!sourceStoreIds.length){
        setCatalogProducts([]);
        return;
      }
      const {data,error}=await publicSupabase.from("customer_catalog_products")
        .select("*")
        .in("import_store_id",sourceStoreIds).order("product_name").limit(1000);
      if(error)throw error;
      if(requestId!==catalogLoadSequenceRef.current)return;
      const uniqueProducts=new Map();
      for(const product of filterPilotCatalogDirectoryProducts(data||[])){
        const normalizeProductText=value=>String(value||"").normalize("NFD").replace(/\p{M}/gu,"").replace(/[’‘`]/g,"'").replace(/\s+/g," ").trim().toLocaleLowerCase("ar");
        const key=normalizeProductText(product.product_name)+"|"+normalizeProductText(product.category);
        const existing=uniqueProducts.get(key);
        const score=row=>row?.price_source_status==="merchant_confirmed"?3:row?.jib_price_mad!=null?2:row?.observed_price_mad!=null?1:0;
        if(!existing)uniqueProducts.set(key,product);
        else{
          const preferred=score(product)>score(existing)?product:existing;
          const imageUrl=preferred.image_url||existing.image_url||product.image_url||null;
          uniqueProducts.set(key,{...preferred,image_url:imageUrl});
        }
      }
      setCatalogProducts([...uniqueProducts.values()].sort((a,b)=>String(a.product_name||"").localeCompare(String(b.product_name||""),"ar")));
    }catch(error){
      if(requestId===catalogLoadSequenceRef.current){
        toast(errorText(error));
        setCatalogProducts([]);
      }
    }finally{
      if(requestId===catalogLoadSequenceRef.current)setCatalogProductsLoading(false);
    }
  }

  function addToCart(product,selectedOptions=[]){
    setCart((current)=>{
      const sameStore=current.length===0 || current[0].store_id===selectedStore?.id;
      if(!sameStore){toast("السلة مخصصة لمتجر واحد. أفرغ السلة قبل اختيار متجر آخر.");return current;}
      const optionIds=selectedOptions.map(option=>option.id).sort();
      const cartKey=product.id+":"+optionIds.join(",");
      const extra=selectedOptions.reduce((sum,option)=>sum+Number(option.price_delta_mad||0),0);
      const existing=current.find((item)=>item.cart_key===cartKey);
      return existing?current.map((item)=>item.cart_key===cartKey?{...item,quantity:Math.min(50,item.quantity+1)}:item):[
        ...current,{...product,store_id:selectedStore.id,cart_key:cartKey,option_ids:optionIds,
          selected_options:selectedOptions,customization_total_mad:extra,quantity:1}
      ];
    });
    toast("أُضيف المنتج واختياراته إلى السلة.");
  }
  function changeQuantity(cartKey,delta){
    setCart((current)=>current.map((item)=>item.cart_key===cartKey?{...item,quantity:item.quantity+delta}:item).filter((item)=>item.quantity>0));
  }
  const cartTotal=cart.reduce((sum,item)=>(sum+Number(item.price_mad)+Number(item.customization_total_mad||0))*item.quantity,0);

  async function placeOrder(branchId,customerPhone,address,deliveryNote,dropoff,deliveryQuote){
    return orderSubmissionRef.current(() =>
      placeOrderInternal(branchId,customerPhone,address,deliveryNote,dropoff,deliveryQuote)
    );
  }

  async function placeOrderInternal(branchId,customerPhone,address,deliveryNote,dropoff,deliveryQuote){
    if(!session){setAuthOpen(true);toast("سجّل الدخول أولاً لإتمام الطلب.");return;}
    if(!selectedStore || cart.length===0){toast("السلة فارغة.");return;}
    if(!meetsMinimumOrder(cartTotal)){toast("الحد الأدنى لقيمة المنتجات هو "+money(MINIMUM_ORDER_SUBTOTAL_MAD)+". أضف "+money(getMinimumOrderShortfall(cartTotal))+" على الأقل لإرسال الطلب؛ رسوم التوصيل لا تُحتسب ضمن الحد الأدنى.");return;}
    const addressValue=String(address??deliveryAddress).trim();
    const phoneValue=String(customerPhone||profile?.phone||"").trim();
    const noteValue=String(deliveryNote||"").trim().slice(0,500);
    if(addressValue.length<8){toast("أدخل عنوان التوصيل بالتفصيل.");return;}
    if(!isValidContactPhone(phoneValue)){toast("أدخل رقم هاتف صحيحاً للتواصل بشأن الطلب.");return;}
    if(!dropoff || !Number.isFinite(Number(dropoff.latitude)) || !Number.isFinite(Number(dropoff.longitude)) ||
       Number(dropoff.latitude)<-90 || Number(dropoff.latitude)>90 ||
       Number(dropoff.longitude)<-180 || Number(dropoff.longitude)>180){
      toast("حدد موقع التسليم من زر تحديد موقعي قبل تأكيد الطلب.");return;
    }
    if(!branches.some((item)=>item.is_open)){toast("لا يوجد فرع مفتوح ومعتمد لهذا المتجر.");return;}
    const branch=branches.find((item)=>item.id===branchId&&item.is_open);
    if(!branch){toast("اختر فرعاً مفتوحاً.");return;}
    if(!customerDeliverySettings?.delivery_fee_enabled){toast("رسوم التوصيل غير مفعّلة حالياً.");return;}
    if(!deliveryQuote || !Number.isFinite(Number(deliveryQuote.customer_delivery_fee_mad)) || Number(deliveryQuote.customer_delivery_fee_mad)<0 || !Number.isFinite(Number(deliveryQuote.estimated_distance_km)) || deliveryQuote.branch_id!==branch.id){toast("رسوم التوصيل غير متاحة حالياً؛ راجع إعدادات JIB Manager.");return;}
    setBusy(true);
    try{
      if(String(profile?.phone||"").trim()!==phoneValue){
        const {data:updatedProfile,error:profileError}=await supabase.from("profiles")
          .update({phone:phoneValue}).eq("id",session.user.id)
          .select("id,full_name,phone,avatar_url").single();
        if(profileError)throw profileError;
        setProfile(updatedProfile);
        setProfilePhone(updatedProfile.phone||"");
      }
      const addressWithNote=[addressValue,noteValue?("ملاحظة للمندوب: "+noteValue):""].filter(Boolean).join("\n");
      const orderItems=cart.map((item)=>({
        product_id:item.id,quantity:item.quantity,
        expected_price_mad:Number(item.price_mad),option_ids:item.option_ids||[]
      }));
      const orderRequest={
        user_id:session.user.id,
        branch_id:branch.id,
        delivery_address:addressWithNote,
        customer_phone:phoneValue,
        customer_latitude:Number(dropoff.latitude),
        customer_longitude:Number(dropoff.longitude),
        expected_delivery_fee:Number(deliveryQuote.customer_delivery_fee_mad),
        items:orderItems
      };
      let requestStorage=null;
      try{requestStorage=window.localStorage;}catch{/* Storage may be blocked by the browser. */}
      const requestId=getOrCreateOrderRequestId(requestStorage,orderRequest);
      const {data:createdOrderId,error}=await supabase.rpc("create_order_idempotent",{
        p_request_id:requestId,
        p_branch_id:branch.id,
        p_delivery_address:addressWithNote,
        p_customer_latitude:Number(dropoff.latitude),
        p_customer_longitude:Number(dropoff.longitude),
        p_expected_delivery_fee:Number(deliveryQuote.customer_delivery_fee_mad),
        p_items:orderItems
      });
      if(error) throw error;
      clearOrderRequestId(requestStorage,requestId);
      setCart([]);setDeliveryAddress("");setScreen("orders");
      toast(createdOrderId?"تم إرسال طلبك. ستظهر حالته في طلباتي.":"تمت معالجة طلبك. ستظهر حالته في طلباتي.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

  async function requestStore(event){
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
    const [ordersResult,productsResult,branchesResult,catalogResult]=await Promise.all([
      supabase.from("orders").select("id,status,subtotal_mad,delivery_fee_mad,total_mad,created_at,delivery_address,branch_id,payment_status,customer_phone,order_items(product_name_snapshot,quantity,line_total_mad,customization_snapshot,customization_total_mad)").eq("store_id",merchantStoreId).order("created_at",{ascending:false}).limit(50),
      supabase.from("products").select("id,name,price_mad,status,is_available").eq("store_id",merchantStoreId).order("created_at",{ascending:false}).limit(100),
      supabase.from("store_branches").select("id,name,status,is_open").eq("store_id",merchantStoreId).order("created_at",{ascending:false}).limit(50),
      isAdmin
        ? supabase.from("catalog_orders").select("id,status,customer_id,customer_phone,delivery_address,delivery_city,customer_latitude,customer_longitude,customer_note,manager_note,subtotal_mad,created_at,updated_at,catalog_order_items(id,store_name_snapshot,product_name_snapshot,unit_price_mad,quantity,line_total_mad)").order("created_at",{ascending:false}).limit(200)
        : Promise.resolve({data:[],error:null})
    ]);
    if(ordersResult.error)toast(errorText(ordersResult.error));else setMerchantOrders(ordersResult.data||[]);
    if(productsResult.error)toast(errorText(productsResult.error));else setPendingProducts(productsResult.data||[]);
    if(branchesResult.error)toast(errorText(branchesResult.error));else setPendingBranches(branchesResult.data||[]);
    if(catalogResult.error)toast(errorText(catalogResult.error));else setManagerCatalogOrders(catalogResult.data||[]);
  }
  useEffect(()=>{if(role==="merchant"&&merchantStores.length){if(!merchantStoreId||!merchantStores.some(s=>s.id===merchantStoreId))setMerchantStoreId(merchantStores[0].id);}},[role,merchantStores,merchantStoreId]);
  useEffect(()=>{
    if(role!=="merchant"||!merchantStoreId)return;
    loadMerchant();
    const channel=supabase.channel("merchant-orders-"+merchantStoreId)
      .on("postgres_changes",{event:"*",schema:"public",table:"orders",filter:"store_id=eq."+merchantStoreId},loadMerchant)
      .subscribe();
    const timer=setInterval(loadMerchant,15000);
    return ()=>{clearInterval(timer);supabase.removeChannel(channel);};
  },[role,merchantStoreId,isAdmin]);

  async function acceptMerchantOrder(orderId){
    setBusy(true);
    try{
      const {data,error}=await supabase.rpc("merchant_accept_order",{p_order_id:orderId});
      if(error)throw error;
      await loadMerchant();toast(data==="accepted"?"قُبل الطلب وسيدخله النظام في الإسناد الآلي للمندوبين المؤهلين.":"تم تحديث الطلب.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

  async function loadManager(){
    const [s,p,b,c,settings,settlements,allOrders,importStores,importProducts,auditEvents,catalogOrdersResult]=await Promise.all([
      supabase.from("stores").select("id,name,category,city,phone,description,status,created_at").order("created_at",{ascending:false}).limit(200),
      supabase.from("products").select("id,name,store_id,status,price_mad,description,category,image_url,image_rights_status,image_rights_evidence,image_rights_verified_at,image_rights_verified_by,store:stores(name)").order("created_at",{ascending:false}).limit(200),
      supabase.from("store_branches").select("id,name,store_id,status,is_open,address,city,hours_mode,timezone,opening_hours,availability_override,store:stores(name)").order("created_at",{ascending:false}).limit(200),
      supabase.from("courier_profiles").select("user_id,legal_name,identity_document_path,kyc_status,kyc_review_note,city,vehicle_type,is_approved,is_online,current_latitude,current_longitude,last_seen_at").order("created_at",{ascending:false}).limit(200),
      publicSupabase.from("delivery_settings").select("delivery_fee_enabled").eq("singleton",true).maybeSingle(),
      supabase.from("courier_settlements").select("id,courier_id,period_start,period_end,delivery_earnings_mad,status,created_at,paid_at").order("created_at",{ascending:false}).limit(100),
      supabase.from("orders").select("id,status,total_mad,created_at,merchant_accepted_at,courier_assigned_at,customer_phone,delivery_address,payment_status,courier_id,courier_route_sequence,store:stores(name),branch:store_branches!orders_branch_store_match(name,address),order_items(product_name_snapshot,quantity,line_total_mad,customization_snapshot,customization_total_mad)").order("created_at",{ascending:false}).limit(200),
      supabase.from("catalog_import_stores").select("id,store_name,category,city,area,external_key,coverage_status,partnership_status,approval_status,source_url,evidence").order("store_name").limit(500),
      supabase.from("catalog_import_products").select("id,import_store_id,product_name,category,observed_price_mad,jib_price_mad,price_source_status,image_url,image_rights_status,image_rights_evidence,image_rights_verified_at,approval_status,source_url").order("product_name").limit(1000),
      supabase.rpc("admin_list_audit_events",{p_limit:100}),
      supabase.from("catalog_orders").select("id,status,customer_id,customer_phone,delivery_address,delivery_city,customer_latitude,customer_longitude,customer_note,manager_note,subtotal_mad,created_at,updated_at,catalog_order_items(id,store_name_snapshot,product_name_snapshot,unit_price_mad,quantity,line_total_mad)").order("created_at",{ascending:false}).limit(200)
    ]);
    for(const e of [s.error,p.error,b.error,c.error,settings.error,settlements.error,allOrders.error,importStores.error,importProducts.error,auditEvents.error,catalogOrdersResult.error])if(e)toast(errorText(e));
    setManagerStores(s.data||[]);setManagerProducts(p.data||[]);
    setCatalogImportStores(importStores.data||[]);setCatalogImportProducts(importProducts.data||[]);setManagerCatalogOrders(catalogOrdersResult.data||[]);
    setManagerCatalogRegions([]); // catalog_regions/region_id have not been migrated to the live DB.
    const assignedCourierIds=[...new Set((allOrders.data||[])
      .filter(order=>["assigned","picked_up"].includes(order.status)&&order.courier_id)
      .map(order=>order.courier_id))];
    const knownCourierIds=new Set((c.data||[]).map(row=>row.user_id));
    const missingAssignedCourierIds=assignedCourierIds.filter(id=>!knownCourierIds.has(id));
    let courierProfiles=c.data||[];
    if(missingAssignedCourierIds.length){
      const {data:additionalCouriers,error:additionalCourierError}=await supabase.from("courier_profiles")
        .select("user_id,legal_name,identity_document_path,kyc_status,kyc_review_note,city,vehicle_type,is_approved,is_online,last_seen_at")
        .in("user_id",missingAssignedCourierIds);
      if(additionalCourierError)toast(errorText(additionalCourierError));
      else courierProfiles=[...courierProfiles,...(additionalCouriers||[])];
    }
    const courierRows=await Promise.all(courierProfiles.map(async row=>{
      if(!row.identity_document_path)return row;
      const {data,error}=await supabase.storage.from("jib-courier-kyc").createSignedUrl(row.identity_document_path,300);
      if(error)toast(errorText(error));
      return {...row,identity_document_url:data?.signedUrl||null};
    }));
    setManagerCouriers(courierRows);
    setPendingBranches(b.data||[]);setManagerSettlements(settlements.data||[]);setManagerOrders(allOrders.data||[]);setManagerAuditEvents(auditEvents.data||[]);
    if(settings.data)setDeliveryFeeEnabled(settings.data.delivery_fee_enabled);
  }
  async function updateCatalogOrderStatus(orderId,status,note){
    setBusy(true);try{const {error}=await supabase.rpc("admin_update_catalog_order_status",{p_order_id:orderId,p_status:status,p_note:String(note||"").trim()||null});if(error)throw error;await loadManager();toast("تم تحديث حالة طلب الكتالوغ.");}catch(error){toast(errorText(error));}finally{setBusy(false);}
  }
  async function updateCatalogOrderItemPrice(itemId,rawPrice){
    const price=Number(rawPrice);if(!Number.isFinite(price)||price<=0){toast("أدخل سعراً أكبر من صفر.");return;}
    setBusy(true);try{const {error}=await supabase.rpc("admin_update_catalog_order_item_price",{p_item_id:itemId,p_unit_price_mad:price});if(error)throw error;await loadManager();toast("تم تعديل سعر هذا الطلب وإعادة حساب مجموعه.");}catch(error){toast(errorText(error));}finally{setBusy(false);}
  }

  async function inviteCourier(event){
    event.preventDefault();
    const inviteEmail=courierInviteEmail.trim();
    if(!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inviteEmail)){toast("أدخل بريداً إلكترونياً صحيحاً للمندوب.");return;}
    setBusy(true);
    try{
      const {data,error}=await supabase.functions.invoke("admin-invite-courier",{body:{email:inviteEmail}});
      if(error)throw error;
      if(data?.error)throw new Error(data.error);
      setCourierInviteEmail("");
      toast("أُرسلت دعوة إنشاء الحساب إلى بريد المندوب. بعد تعيين كلمة المرور يرسل وثيقة الهوية للمراجعة.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

  async function reorderCourierOrder(orderId,newSequence){
    setBusy(true);
    try{
      const {error}=await supabase.rpc("admin_reorder_courier_order",{p_order_id:orderId,p_new_sequence:newSequence});
      if(error)throw error;
      await loadManager();
      toast("تم تحديث ترتيب الطلبات في مسار المندوب.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

  async function loadCourierRoute(courierId){
    const since=new Date(Date.now()-90*24*60*60*1000).toISOString();
    const {data,error}=await supabase.from("courier_location_events")
      .select("id,latitude,longitude,accuracy_m,recorded_at")
      .eq("courier_id",courierId).gte("recorded_at",since)
      .order("recorded_at",{ascending:false}).limit(500);
    if(error){toast(errorText(error));return;}
    setManagerCourierRoutes(current=>({...current,[courierId]:data||[]}));
  }

  async function saveCatalogPrice(productId,rawPrice){
    const price=Number(rawPrice);if(!Number.isFinite(price)||price<=0){toast("أدخل سعراً أكبر من صفر.");return;}
    setBusy(true);try{const {error}=await supabase.from("catalog_import_products").update({jib_price_mad:price,price_source_status:"not_public"}).eq("id",productId);if(error)throw error;await loadManager();toast("تم حفظ السعر المرجعي الذي حدده JIB؛ لا يُنسب إلى التاجر.");}catch(error){toast(errorText(error));}finally{setBusy(false);}
  }
  async function clearCatalogPrice(productId){
    setBusy(true);try{const {error}=await supabase.from("catalog_import_products").update({jib_price_mad:null,price_source_status:"not_public"}).eq("id",productId);if(error)throw error;await loadManager();toast("تم حذف سعر JIB؛ سيظهر المنتج للزبون بسعر قيد التحديد.");}catch(error){toast(errorText(error));}finally{setBusy(false);}
  }
  async function addCatalogProduct(form){
    const price=form.price===""?null:Number(form.price);
    if(!form.storeId||form.name.trim().length<2||(price!==null&&(!Number.isFinite(price)||price<=0))){toast("تحقق من العلامة واسم المنتج والسعر.");return false;}
    setBusy(true);
    try{
      const rawSourceUrl=String(form.sourceUrl||"").trim();
      const hasPublicPriceSource=/^https?:\/\/\S+$/i.test(rawSourceUrl);
      const sourceUrl=rawSourceUrl||"manual://jib-manager";
      const imageUrl=String(form.imageUrl||"").trim()||null;
      const priceSourceStatus=price===null||!hasPublicPriceSource?"not_public":"public_listing";
      const {error}=await supabase.from("catalog_import_products").insert({import_store_id:form.storeId,external_key:"manual:"+crypto.randomUUID(),product_name:form.name.trim(),category:form.category.trim()||null,observed_price_mad:price,jib_price_mad:null,price_source_status:priceSourceStatus,source_url:sourceUrl,image_url:imageUrl,image_rights_status:"original_required",approval_status:"pending"});
      if(error)throw error;
      await loadManager();toast("أُضيف المنتج إلى قائمة المراجعة؛ لن يظهر قبل اعتماده.");return true;
    }catch(error){toast(errorText(error));return false;}
    finally{setBusy(false);}
  }
  async function addCatalogStore(form){
    const brandName=String(form.brandName||"").trim();
    const branchName=String(form.branchName||"").trim();
    const city=String(form.city||"Rabat").trim();
    const area=String(form.area||"").trim();
    const sourceUrl=String(form.sourceUrl||"").trim();
    if(brandName.length<2||(form.type==="branch"&&branchName.length<2)||area.length<2||!sourceUrl){toast("أدخل اسم العلامة والمنطقة ورابط مصدر عام صالح.");return false;}
    const normalizeSlug=value=>value.normalize("NFD").replace(/[\u0300-\u036f]/g,"").toLowerCase().replace(/[^a-z0-9]+/g,"-").replace(/^-|-$/g,"");
    const slug=normalizeSlug(form.type==="branch"?brandName+"-"+branchName:brandName)||crypto.randomUUID();
    const externalKey=form.type==="branch"?"branch:manual-"+slug:"manual-brand:"+slug;
    const storeName=form.type==="branch"?brandName+" - "+branchName:brandName;
    setBusy(true);
    try{
      const {data:existing,error:lookupError}=await supabase.from("catalog_import_stores").select("id").eq("external_key",externalKey).limit(1);
      if(lookupError)throw lookupError;
      if(existing?.length){toast("هذا المتجر أو الفرع موجود بالفعل في سجل الدليل.");return false;}
      const {data:batch,error:batchError}=await supabase.from("catalog_import_batches").upsert({
        source_app:"jib_manager",city_scope:city+" - "+area,source_url:sourceUrl,completeness:"store_list",
        notes:"Manual directory entry created by JIB Manager; public listing remains pending manual approval."
      },{onConflict:"source_app,city_scope,source_url"}).select("id").single();
      if(batchError)throw batchError;
      const {error}=await supabase.from("catalog_import_stores").insert({
        batch_id:batch.id,external_key:externalKey,store_name:storeName,category:form.category||"other",
        city,area,region_id:form.regionId||null,source_url:sourceUrl,
        evidence:"Added through JIB Manager. Public directory approval is separate from partnership authorization and operational branch verification.",
        coverage_status:form.type==="branch"?"unverified":"brand_list_only",
        partnership_status:"unverified",approval_status:"pending"
      });
      if(error)throw error;
      await loadManager();toast("أُضيف المتجر إلى قائمة المراجعة؛ لن يظهر للزبائن قبل اعتماد الإدراج.");return true;
    }catch(error){toast(errorText(error));return false;}
    finally{setBusy(false);}
  }
  async function createCatalogRegion(form){
    const city=String(form.city||"").trim(),name=String(form.name||"").trim();
    if(city.length<2||name.length<2){toast("أدخل اسم المدينة والمنطقة بشكل صحيح.");return false;}
    setBusy(true);
    try{const {error}=await supabase.from("catalog_regions").insert({city,name,is_active:true,service_enabled:true,notes:String(form.notes||"").trim()||null});if(error)throw error;await loadManager();toast("تم إنشاء المنطقة المستقلة بنجاح.");return true;}
    catch(error){toast(errorText(error));return false;}
    finally{setBusy(false);}
  }
  async function updateCatalogRegion(regionId,changes){
    const allowed={};
    if(typeof changes.city==="string")allowed.city=changes.city.trim();
    if(typeof changes.name==="string")allowed.name=changes.name.trim();
    if(typeof changes.is_active==="boolean")allowed.is_active=changes.is_active;
    if(typeof changes.service_enabled==="boolean")allowed.service_enabled=changes.service_enabled;
    if(typeof changes.notes==="string")allowed.notes=changes.notes.trim()||null;
    if(("city" in allowed&&allowed.city.length<2)||("name" in allowed&&allowed.name.length<2)){toast("اسم المدينة والمنطقة يجب ألا يقل عن حرفين.");return false;}
    if(!Object.keys(allowed).length)return false;
    allowed.updated_at=new Date().toISOString();setBusy(true);
    try{const {error}=await supabase.from("catalog_regions").update(allowed).eq("id",regionId);if(error)throw error;await loadManager();toast("تم حفظ إعدادات المنطقة.");return true;}
    catch(error){toast(errorText(error));return false;}
    finally{setBusy(false);}
  }
  async function deleteCatalogRegion(regionId){
    const assigned=catalogImportStores.filter(store=>store.region_id===regionId).length;
    if(assigned){toast("لا يمكن حذف المنطقة قبل نقل جميع متاجرها إلى مناطق أخرى.");return;}
    if(!window.confirm("هل تريد حذف هذه المنطقة الفارغة؟"))return;
    setBusy(true);
    try{const {error}=await supabase.from("catalog_regions").delete().eq("id",regionId);if(error)throw error;await loadManager();toast("تم حذف المنطقة الفارغة.");}
    catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }
  async function updateCatalogStore(storeId,changes){
    const storeName=String(changes.store_name||"").trim(),category=String(changes.category||"other").trim();
    if(storeName.length<2||storeName.length>160){toast("اسم المتجر يجب أن يتراوح بين حرفين و160 حرفاً.");return false;}
    setBusy(true);
    try{const {error}=await supabase.from("catalog_import_stores").update({store_name:storeName,category}).eq("id",storeId);if(error)throw error;await loadManager();toast("تم حفظ بيانات المتجر.");return true;}
    catch(error){toast(errorText(error));return false;}
    finally{setBusy(false);}
  }
  async function moveCatalogStore(storeId,regionId){
    const region=managerCatalogRegions.find(item=>item.id===regionId);
    if(!region){toast("اختر منطقة صالحة.");return;}
    setBusy(true);
    try{const {error}=await supabase.from("catalog_import_stores").update({region_id:region.id,city:region.city,area:region.name}).eq("id",storeId);if(error)throw error;await loadManager();toast("تم نقل المتجر إلى المنطقة المحددة.");}
    catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

  async function reviewCatalogStore(storeId,approved){
    setBusy(true);
    try{
      const row=catalogImportStores.find(item=>item.id===storeId);
      const changes={approval_status:approved?"approved_for_import":"pending"};
      if(approved&&row){
        changes.evidence=[row.evidence,"JIB Manager approved public directory inclusion. This does not confirm a commercial partnership or make the branch operational; partnership_status remains unchanged."].filter(Boolean).join("\n");
      }
      const {error}=await supabase.from("catalog_import_stores").update(changes).eq("id",storeId);
      if(error)throw error;
      await loadManager();
      toast(approved?"تم اعتماد الإدراج في الدليل العام؛ حالة الشراكة تبقى منفصلة.":"أُعيد المتجر إلى قائمة المراجعة.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

  async function reviewCatalogProduct(productId,approved){
    setBusy(true);
    try{
      const {error}=await supabase.from("catalog_import_products")
        .update({approval_status:approved?"approved_for_import":"pending"}).eq("id",productId);
      if(error)throw error;
      await loadManager();
      toast(approved?"تم اعتماد المنتج للظهور في دليل JIB؛ لا يصبح قابلاً للطلب من هذا الدليل.":"أُعيد المنتج إلى قائمة المراجعة.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

  async function saveCatalogImage(productId, rawImageUrl){
    const product=catalogImportProducts.find(item=>item.id===productId);
    const imageUrl=String(rawImageUrl||"").trim();
    if(!session||!isAdmin){toast("هذا الإجراء متاح لمدير JIB المعتمد فقط.");return;}
    if(imageUrl&&!isHttpsEvidenceUrl(imageUrl)){toast("يجب أن يكون رابط الصورة HTTPS صالحاً.");return;}
    if(!product){toast("لم يتم العثور على المنتج في سجل الدليل.");return;}
    if(imageUrl===(product.image_url||"")){toast("رابط الصورة لم يتغير.");return;}
    setBusy(true);
    try{
      const {error}=await supabase.from("catalog_import_products").update({
        image_url:imageUrl||null,
        image_rights_status:"original_required",
        image_rights_evidence:null,
        image_rights_verified_at:null,
        image_rights_verified_by:null
      }).eq("id",productId);
      if(error)throw error;
      await loadManager();
      toast(imageUrl?"تم حفظ رابط الصورة. بقيت مخفية عن الزبائن حتى توثيق الإذن واعتماد المنتج.":"تم حذف رابط الصورة وإلغاء إثباتها السابق.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

  async function approveOperationalImageVisualMatch(productId, sourceType, rawNotes, rawCharacteristics){
    const product=managerProducts.find(item=>item.id===productId);
    const notes=String(rawNotes||"").trim();
    const characteristics=String(rawCharacteristics||"").split(/[\n,،]/).map(value=>value.trim()).filter(Boolean);
    if(!session||!isAdmin){toast("هذا الإجراء متاح لمدير JIB المعتمد فقط.");return false;}
    if(!product||!["licensed","merchant_supplied"].includes(product.image_rights_status)||!product.image_rights_evidence){
      toast("يجب توثيق حقوق الصورة أولاً قبل مراجعة المطابقة.");return false;
    }
    if(!["merchant_supplied","ai_generated","stock","original_photography"].includes(sourceType)||notes.length<20||characteristics.length<1){
      toast("حدد مصدر الصورة واكتب ملاحظات المطابقة والخصائص التي تحققت منها.");return false;
    }
    setBusy(true);
    try{
      const {error}=await supabase.rpc("admin_approve_operational_product_image",{
        p_product_id:productId,
        p_source_type:sourceType,
        p_visual_match_notes:notes,
        p_visual_characteristics:characteristics
      });
      if(error)throw error;
      await loadManager();
      toast("تم اعتماد المطابقة البصرية للمنتج التشغيلي.");
      return true;
    }catch(error){toast(errorText(error));return false;}
    finally{setBusy(false);}
  }

  async function approveCatalogImageVisualMatch(productId, sourceType, rawNotes, rawCharacteristics){
    const product=catalogImportProducts.find(item=>item.id===productId);
    const notes=String(rawNotes||"").trim();
    const characteristics=String(rawCharacteristics||"").split(/[\n,،]/).map(value=>value.trim()).filter(Boolean);
    if(!session||!isAdmin){toast("هذا الإجراء متاح لمدير JIB المعتمد فقط.");return false;}
    if(!product||!["licensed","merchant_supplied"].includes(product.image_rights_status)||!product.image_rights_evidence){
      toast("يجب توثيق حقوق الصورة أولاً قبل مراجعة المطابقة.");return false;
    }
    if(!["merchant_supplied","ai_generated","stock","original_photography"].includes(sourceType)||notes.length<20||characteristics.length<1){
      toast("حدد مصدر الصورة واكتب ملاحظات المطابقة والخصائص التي تحققت منها.");return false;
    }
    setBusy(true);
    try{
      const {error}=await supabase.rpc("admin_approve_catalog_import_product_image",{
        p_product_id:productId,
        p_source_type:sourceType,
        p_visual_match_notes:notes,
        p_visual_characteristics:characteristics
      });
      if(error)throw error;
      await loadManager();
      toast("تم اعتماد المطابقة البصرية. ستظهر الصورة بعد اعتماد المنتج والمتجر أيضاً.");
      return true;
    }catch(error){toast(errorText(error));return false;}
    finally{setBusy(false);}
  }

  async function verifyCatalogImageRights(productId, rawEvidenceUrl){
    const product=catalogImportProducts.find(item=>item.id===productId);
    const evidenceUrl=String(rawEvidenceUrl||"").trim();
    if(!session||!isAdmin){toast("هذا الإجراء متاح لمدير JIB المعتمد فقط.");return;}
    if(!product||!canVerifyImageRights({imageUrl:product.image_url,evidenceUrl})){
      toast("أدخل رابط HTTPS لصورة المنتج ورابط HTTPS لإثبات إذن الاستخدام المكتوب.");return;
    }
    setBusy(true);
    try{
      const {data,error}=await supabase.rpc("admin_verify_catalog_import_image_rights",{
        p_product_ids:[productId],p_evidence_url:evidenceUrl
      });
      if(error)throw error;
      if(Number(data)!==1)throw new Error("IMAGE_RIGHTS_VERIFICATION_COUNT_MISMATCH");
      await loadManager();
      toast("تم حفظ إثبات حق استخدام الصورة. ظهورها للزبون يظل مشروطاً باعتماد المنتج والمتجر.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

  useEffect(()=>{
    if(role!=="manager"||!isAdmin)return;
    loadManager();
    const timer=setInterval(loadManager,15000);
    return ()=>clearInterval(timer);
  },[role,isAdmin]);

  async function saveBranchHours(branchId,settings){
    setBusy(true);
    try{
      const {error}=await supabase.rpc("admin_update_branch_hours",{
        p_branch_id:branchId,
        p_is_open:settings.is_open,
        p_hours_mode:settings.hours_mode,
        p_opening_hours:settings.opening_hours,
        p_availability_override:settings.availability_override
      });
      if(error)throw error;
      await loadManager();
      await loadStores();
      toast("تم حفظ ساعات عمل الفرع وإعدادات إتاحته.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

  async function reviewEntity(rpc,id,status){
    setBusy(true);
    try{const {error}=await supabase.rpc(rpc,{[rpc==="admin_review_store"?"p_store_id":rpc==="admin_review_branch"?"p_branch_id":rpc==="admin_review_product"?"p_product_id":"p_courier_id"]:id,...(rpc==="admin_review_courier"?{p_approved:status==="approved",p_review_note:status==="rejected"?"لم تستوفِ وثائق الهوية شروط المراجعة.":null}:{p_status:status})});if(error)throw error;
      await loadManager();await loadStores();toast("تم تحديث القرار الإداري.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }
  function dateOnly(date){
    return [date.getFullYear(),String(date.getMonth()+1).padStart(2,"0"),String(date.getDate()).padStart(2,"0")].join("-");
  }
  async function createCourierSettlement(courierId){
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
    setBusy(true);
    try{
      const {error}=await supabase.rpc("admin_mark_courier_settlement_paid",{p_settlement_id:settlementId,p_note:"تم تأكيد الدفع اليدوي من الإدارة"});
      if(error)throw error;
      await loadManager();toast("تم تسجيل التسوية كمدفوعة وإضافة قيد منفصل لسجل المندوب.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

  async function reconcileCOD(orderId){
    setBusy(true);
    try{
      const {error}=await supabase.rpc("admin_reconcile_cod",{p_order_id:orderId,p_note:"أكد JIB Manager استلام مبلغ COD نقداً من المندوب"});
      if(error)throw error;
      await loadManager();toast("تم تسجيل استلام COD في دفتر مستقل؛ لم تتغير أجرة المندوب.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

  async function saveDeliverySettings(event){
    event.preventDefault();
    if(!session||!isAdmin){toast("هذا الإجراء متاح لمدير JIB المعتمد فقط.");return;}
    setBusy(true);
    try{
      const {data,error}=await supabase.from("delivery_settings")
        .update({delivery_fee_enabled:Boolean(deliveryFeeEnabled)})
        .eq("singleton",true).select("singleton").maybeSingle();
      if(error)throw error;
      if(!data)throw new Error("ADMIN_REQUIRED");
      setDeliveryFeeEnabled(Boolean(deliveryFeeEnabled));
      await loadCustomerDeliverySettings();
      toast(deliveryFeeEnabled?"تم تفعيل تعريفة التوصيل المعتمدة حسب المسافة.":"تم إيقاف استقبال الطلبات.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

  async function applyCourier(event){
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
    if(!courier?.is_approved){toast("حساب المندوب غير معتمد بعد.");return;}
    setBusy(true);
    try{
      let latitude=null,longitude=null;
      if(next){
        if(!hasLocationSupport())throw new Error("جهازك لا يدعم تحديد الموقع.");
        await requestCourierLocationPermissions();
        const position=await getCurrentPosition({enableHighAccuracy:true,timeout:20000,maximumAge:0});
        latitude=position.coords.latitude;longitude=position.coords.longitude;
      }
      const {error}=await supabase.rpc("courier_set_online",{p_online:next,p_latitude:latitude,p_longitude:longitude});
      if(error)throw error;
      if(!next){
        if(watchRef.current!==null){
          const stop=watchRef.current;
          watchRef.current=null;
          await stop();
        }
        await stopCourierLocationTracking();
      }
      setCourierOnline(next);lastLocationAtRef.current=next?Date.now():null;lastSentAt.current=0;setLocationWarning("");
      if(!next)toast("انتهت ورديتك؛ تم إيقاف تتبع الموقع ولن تُسند إليك طلبات حتى تبدأ العمل مجدداً.");
      else toast("أنت متصل ومستعد لاستقبال الطلبات. يستمر تتبع موقعك طوال جلسة الدخول.");
      await loadBootstrap(session.user);
    }catch(error){
      const code=String(error?.code||"");
      toast(error.code===1||code.includes("0003")||code==="NOT_AUTHORIZED"?"اسمح بإذن الموقع طوال الوقت لتتبع موقعك خلال جلسة الدخول.":errorText(error));
    }finally{setBusy(false);}
  }
  async function loadCourierWork(){
    if(!session)return;
    const [jobs,wallet,summary]=await Promise.all([
      supabase.from("orders").select("id,status,total_mad,courier_fee_mad,delivery_address,customer_phone,created_at,store_id,courier_route_sequence,store:stores(name,phone),branch:store_branches!orders_branch_store_match(name,address,city),order_items(product_name_snapshot,quantity,line_total_mad,customization_snapshot,customization_total_mad)").eq("courier_id",session.user.id).in("status",["assigned","picked_up"]).order("courier_route_sequence").order("created_at"),
      supabase.from("courier_wallet_ledger").select("id,order_id,entry_type,amount_mad,note,created_at").eq("courier_id",session.user.id).order("created_at",{ascending:false}).limit(100),
      supabase.rpc("courier_wallet_summary")
    ]);
    if(jobs.error)toast(errorText(jobs.error));else setCourierJobs(jobs.data||[]);
    if(wallet.error)toast(errorText(wallet.error));else setLedger(wallet.data||[]);
    if(summary.error)toast(errorText(summary.error));else setWalletSummary(summary.data?.[0]||{delivery_balance_mad:0,cod_held_mad:0});
  }
  useEffect(()=>{
    if(role!=="courier"||!session)return;
    loadCourierWork();
    const channel=supabase.channel("courier-orders-"+session.user.id)
      .on("postgres_changes",{event:"*",schema:"public",table:"orders",filter:"courier_id=eq."+session.user.id},loadCourierWork)
      .subscribe();
    const timer=setInterval(loadCourierWork,15000);
    return()=>{clearInterval(timer);supabase.removeChannel(channel);};
  },[role,session]);

  async function courierStep(orderId,nextStatus){
    setBusy(true);
    try{const {error}=await supabase.rpc("courier_update_order_status",{p_order_id:orderId,p_next_status:nextStatus});if(error)throw error;
      await loadCourierWork();toast(nextStatus==="picked_up"?"تم تسجيل استلام الطلب.":"تم تسجيل التسليم وإضافة مستحق المندوب وسجل COD بشكل منفصل.");
    }catch(error){toast(errorText(error));}
    finally{setBusy(false);}
  }

  const directoryFilters = { category, search };
  const visibleStores = filterCustomerDirectory(stores, directoryFilters);
  // Keep every manager-approved import row visible as its own brand or physical-branch record.
  const visibleCatalogStores = filterCustomerDirectory(catalogStores, directoryFilters);
  const cartCount = cart.reduce((sum,item)=>sum+Number(item.quantity||0),0);
  const catalogCartCount = catalogCart.reduce((sum,item)=>sum+Number(item.quantity||0),0);
  const headerNoticeCount = role==="manager"
    ? managerOrders.filter(order=>["placed","accepted","assigned","picked_up"].includes(order.status)).length
    : role==="merchant" ? merchantOrders.filter(order=>order.status==="placed").length
    : role==="courier" ? courierJobs.length
    : orders.length + catalogOrders.length;
  const workspaceLabel = role==="manager"?"JIB Manager":role==="merchant"?"JIB Merchant":"JIB Livreur";
  return <div className="app-shell">
    <header className={"topbar topbar-"+role}>
      <button type="button" className="menu-button" aria-label="فتح قائمة مساحات JIB" aria-expanded={workspaceMenuOpen} onClick={()=>setWorkspaceMenuOpen(open=>!open)}>{role==="manager"?"🏬":"☰"}</button>
      <div className="brand" aria-label="JIB">
        <img className="brand-icon" src={role==="manager"?"/jib-manager-store.svg":"/jib-main-mark.svg"} alt=""/>
        <span className="brand-name"><b>JIB</b><small>{role==="manager"?"Manager":"كل شيأ تحبه في مكان واحد"}</small></span>
        {role==="merchant"&&<strong className="workspace-title">{workspaceLabel}</strong>}
      </div>
      <div className="top-actions">
        {role==="customer"&&<span className="top-city">📍 الرباط⌄</span>}
        <button type="button" className="notification-bell" aria-label={"الإشعارات: "+headerNoticeCount} onClick={()=>{if(role==="manager")document.getElementById("manager-orders")?.scrollIntoView({behavior:"smooth"});else if(role==="merchant")document.getElementById("merchant-orders")?.scrollIntoView({behavior:"smooth"});else if(role==="courier")document.getElementById("courier-jobs")?.scrollIntoView({behavior:"smooth"});else setScreen("orders");}}>
          ♧{headerNoticeCount>0&&<i>{headerNoticeCount>99?"99+":headerNoticeCount}</i>}
        </button>
        {role!=="customer"&&(session?<button className="avatar" onClick={signOut} title="تسجيل الخروج">خروج</button>:<button className="avatar" onClick={()=>setAuthOpen(true)}>دخول</button>)}
      </div>
      {workspaceMenuOpen&&role!=="courier"&&<nav className="workspace-menu" aria-label="مساحات العمل">
        <a href="/">تطبيق الزبون</a><a href="/merchant">مساحة التاجر</a><a href="/courier">تطبيق المندوب</a><a href="/manager">JIB Manager</a><button type="button" onClick={cycleTheme}>تغيير المظهر · {theme==="system"?"تلقائي":theme==="dark"?"داكن":"فاتح"}</button>
      </nav>}
    </header>
    {isReadOnlyPreview&&<div className="preview-readonly-banner"><b>معاينة متصلة ببيانات JIB</b><span>القراءة فقط — لا يتم إنشاء طلبات أو تعديل بيانات الإنتاج من هذه النسخة.</span></div>}
    <main>
      <section className="content">
        {!supabaseConfigured?<SetupState status={supabaseConfigurationStatus}/>:loading?<LoadingState label="جارٍ الاتصال وتحميل المتاجر والبيانات المعتمدة…"/>:
          role==="manager"&&!isAdmin?<EmptyState title="مساحة JIB Manager خاصة" body={session?"هذا الحساب لا يملك صلاحية إدارة JIB.":"سجّل الدخول بحساب المدير المعتمد للوصول إلى لوحة الإدارة."} action={!session?<button className="primary" onClick={()=>setAuthOpen(true)}>تسجيل الدخول</button>:null}/>:
          role==="manager"&&isAdmin?<ManagerScreen stores={managerStores} products={managerProducts} branches={pendingBranches} couriers={managerCouriers} courierRoutes={managerCourierRoutes} loadCourierRoute={loadCourierRoute} reorderOrder={reorderCourierOrder} inviteCourier={inviteCourier} courierInviteEmail={courierInviteEmail} setCourierInviteEmail={setCourierInviteEmail} settlements={managerSettlements} orders={managerOrders} auditEvents={managerAuditEvents} catalogStores={catalogImportStores} catalogProducts={catalogImportProducts} catalogOrders={managerCatalogOrders} catalogOrderStatus={updateCatalogOrderStatus} catalogOrderPrice={updateCatalogOrderItemPrice} reviewCatalogStore={reviewCatalogStore} reviewCatalogProduct={reviewCatalogProduct} saveCatalogPrice={saveCatalogPrice} clearCatalogPrice={clearCatalogPrice} verifyCatalogImageRights={verifyCatalogImageRights} addCatalogProduct={addCatalogProduct} addCatalogStore={addCatalogStore} createSettlement={createCourierSettlement} markSettlementPaid={markCourierSettlementPaid} reconcileCOD={reconcileCOD} review={reviewEntity} busy={busy} saveDeliverySettings={saveDeliverySettings} deliveryFeeEnabled={deliveryFeeEnabled} saveBranchHours={saveBranchHours}/>:
          role==="merchant"&&!merchantStores.length?<MerchantEntry session={session} auth={()=>setAuthOpen(true)} storeForm={newStore} setStoreForm={setNewStore} submitStore={requestStore} busy={busy}/>:
          role==="merchant"&&merchantStores.length?<MerchantScreen stores={merchantStores} selectedStoreId={merchantStoreId} setSelectedStoreId={setMerchantStoreId} orders={merchantOrders} products={pendingProducts} branches={pendingBranches.filter((b)=>b.store_id===merchantStoreId)} setBranchOpen={setMerchantBranchOpen} setProductAvailable={setMerchantProductAvailable} addProduct={addProduct} addBranch={addBranch} product={newProduct} setProduct={setNewProduct} branch={newBranch} setBranch={setNewBranch} accept={acceptMerchantOrder} centralOrders={isAdmin?managerCatalogOrders:[]} updateCentralOrderStatus={updateCatalogOrderStatus} updateCentralOrderPrice={updateCatalogOrderItemPrice} isCentralOperator={isAdmin} busy={busy}/>:
          role==="courier"&&courier&&!courier.is_approved&&courier.kyc_status==="rejected"?<CourierApply courier={courier} form={courierForm} setForm={setCourierForm} kycFile={kycFile} setKycFile={setKycFile} submit={applyCourier} busy={busy}/>:
          role==="courier"&&courier?<CourierScreen courier={courier} online={courierOnline} setOnline={setOnline} warning={locationWarning} jobs={courierJobs} ledger={ledger} walletSummary={walletSummary} step={courierStep} busy={busy} readOnlyPreview={isReadOnlyPreview} workspaceMenuOpen={workspaceMenuOpen} setWorkspaceMenuOpen={setWorkspaceMenuOpen}/>:
          role==="courier"&&!session?<EmptyState title="بوابة المندوب" body="سجّل الدخول أو أنشئ حساباً قبل تقديم طلب الانضمام كمندوب." action={<button className="primary" onClick={()=>setAuthOpen(true)}>تسجيل الدخول أو إنشاء حساب</button>}/>:
          role==="courier"&&!courier?<CourierApply form={courierForm} setForm={setCourierForm} kycFile={kycFile} setKycFile={setKycFile} submit={applyCourier} busy={busy}/>:
          screen==="catalog-store"&&selectedCatalogStore?<ImportedCatalogStoreScreen store={selectedCatalogStore} products={catalogProducts} loading={catalogProductsLoading} back={()=>setScreen("home")} cartCount={catalogCart.filter(item=>item.catalog_store_id===selectedCatalogStore.id).reduce((sum,item)=>sum+item.quantity,0)} addToCart={addCatalogToCart} openCart={()=>setScreen("catalog-checkout")} session={session}/>:
          screen==="catalog-checkout"&&session?<CatalogCheckoutScreen cart={catalogCart} total={catalogCartTotal} phone={profile?.phone||profilePhone} busy={busy} back={()=>setScreen(selectedCatalogStore?"catalog-store":"home")} submit={submitCatalogOrder} remove={changeCatalogQuantity} clearCart={()=>setCatalogCart([])} storeName={selectedCatalogStore?.store_name||catalogCart[0]?.store_label} location={customerLocation} locationStatus={customerLocationStatus} locationError={customerLocationError} captureLocation={captureCustomerLocation}/>:
          screen==="catalog-orders"&&session?<CatalogOrdersScreen orders={catalogOrders} back={()=>setScreen("home")}/>:
          (screen==="catalog-checkout"||screen==="catalog-orders")&&!session?<EmptyState title="سجّل الدخول أولاً" body="تحتاج إلى حساب لإرسال الطلب ومتابعة حالته." action={<button className="primary" onClick={()=>setAuthOpen(true)}>تسجيل الدخول</button>}/>:
          screen==="store"&&selectedStore?<StoreScreen store={selectedStore} branches={branches} products={products} cart={cart} add={addToCart} remove={changeQuantity} clearCart={()=>setCart([])} address={deliveryAddress} setAddress={setDeliveryAddress} phone={profile?.phone||profilePhone} total={cartTotal} deliverySettings={customerDeliverySettings} submit={placeOrder} busy={busy} back={()=>setScreen("home")} customerLocation={customerLocation}/>:
          screen==="orders"&&session?<OrdersScreen orders={orders} liveLocations={liveLocations} cancel={async(id)=>{const {error}=await supabase.rpc("customer_cancel_order",{p_order_id:id});if(error)toast(errorText(error));else toast("تم إلغاء الطلب.");}}/>:
          screen==="orders"&&!session?<EmptyState title="سجّل الدخول أولاً" body="تحتاج إلى حساب لمتابعة طلباتك." action={<button className="primary" onClick={()=>setAuthOpen(true)}>تسجيل الدخول</button>}/>:
          <>{session&&!isValidContactPhone(profile?.phone)&&<ProfilePhoneCard value={profilePhone} setValue={setProfilePhone} save={saveProfilePhone} busy={busy}/>}<CustomerHome stores={visibleStores} openStoreCount={stores.length} approvedStoreCount={approvedStoreCount} customerBranches={customerBranches} customerLocation={customerLocation} customerLocationStatus={customerLocationStatus} customerLocationError={customerLocationError} captureCustomerLocation={captureCustomerLocation} catalogStores={visibleCatalogStores} homeProducts={homeProducts} readOnlyPreview={isReadOnlyPreview} catalogProducts={catalogProductIndex} catalogProductsLoading={catalogIndexLoading} catalogProductsError={catalogIndexError} retryCatalogProducts={loadCustomerCatalog} openCatalogStore={openCatalogStore} category={category} setCategory={setCategory} search={search} setSearch={setSearch} openStore={openStore} session={session} auth={()=>{setAuthMode("signup");setAuthOpen(true);}} requestStore={()=>window.location.assign("/merchant")} orders={()=>session?setScreen("orders"):setAuthOpen(true)} catalogOrdersAction={()=>session?setScreen("catalog-orders"):setAuthOpen(true)} catalogCartCount={catalogCart.reduce((sum,item)=>sum+item.quantity,0)} catalogCartTotal={catalogCartTotal} openCatalogCart={()=>setScreen("catalog-checkout")} cartCount={cart.reduce((sum,item)=>sum+item.quantity,0)} cartTotal={cartTotal} savedCartStore={stores.find(store=>store.id===cart[0]?.store_id)||null} resumeCart={()=>{const store=stores.find(item=>item.id===cart[0]?.store_id);if(store)openStore(store);}} clearSavedCart={()=>setCart([])} cartOpen={()=>{if(selectedStore)setScreen("store");else toast("اختر المتجر الذي حفظت منه السلة أولاً.");}} storeForm={newStore} setStoreForm={setNewStore} submitStore={requestStore} busy={busy}/></>
        }
      </section>
    </main>

    {role==="customer"&&<nav className="app-bottom-nav customer-bottom-nav" aria-label="التنقل الرئيسي">
      <button type="button" className={screen==="home"?"active":""} onClick={()=>{setScreen("home");window.scrollTo({top:0,behavior:"smooth"});}}><span>⌂</span><small>الرئيسية</small></button>
      <button type="button" onClick={()=>{setScreen("home");document.getElementById("customer-offers")?.scrollIntoView({behavior:"smooth"});}}><span>％</span><small>العروض</small></button>
      <button type="button" onClick={()=>{setScreen("home");document.getElementById("customer-category-grid")?.scrollIntoView({behavior:"smooth"});}}><span>▦</span><small>الفئات</small></button>
      <button type="button" onClick={()=>{if(session&&catalogCartCount>0)setScreen("catalog-checkout");else if(session&&cartCount>0&&selectedStore)setScreen("store");else setAuthOpen(true);}}><span>🛒</span><small>السلة</small>{(cartCount+catalogCartCount)>0&&<i>{cartCount+catalogCartCount}</i>}</button>
      <button type="button" onClick={()=>session?setScreen("orders"):setAuthOpen(true)}><span>♙</span><small>حسابي</small></button>
    </nav>}
    {role==="merchant"&&<nav className="app-bottom-nav" aria-label="تنقل التاجر">
      <button type="button" onClick={()=>window.scrollTo({top:0,behavior:"smooth"})}><span>⌂</span><small>الرئيسية</small></button>
      <button type="button" onClick={()=>document.getElementById("merchant-orders")?.scrollIntoView({behavior:"smooth"})}><span>▤</span><small>الطلبات</small></button>
      <button type="button" onClick={()=>document.getElementById("merchant-products")?.scrollIntoView({behavior:"smooth"})}><span>▣</span><small>المنتجات</small></button>
      <button type="button" onClick={()=>session?signOut():setAuthOpen(true)}><span>♙</span><small>حسابي</small></button>
    </nav>}
    {role==="courier"&&<nav className="app-bottom-nav" aria-label="تنقل المندوب">
      <button type="button" onClick={()=>window.scrollTo({top:0,behavior:"smooth"})}><span>⌂</span><small>الرئيسية</small></button>
      <button type="button" onClick={()=>document.getElementById("courier-jobs")?.scrollIntoView({behavior:"smooth"})}><span>▤</span><small>سجل الطلبات</small></button>
      <button type="button" onClick={()=>document.getElementById("courier-help")?.scrollIntoView({behavior:"smooth"})}><span>☏</span><small>الدعم</small></button>
      <button type="button" onClick={()=>session?signOut():setAuthOpen(true)}><span>♙</span><small>حسابي</small></button>
    </nav>}
    {role==="manager"&&<nav className="app-bottom-nav" aria-label="تنقل المدير">
      <button type="button" onClick={()=>document.getElementById("manager-home")?.scrollIntoView({behavior:"smooth"})}><span>⌂</span><small>الرئيسية</small></button>
      <button type="button" onClick={()=>document.getElementById("manager-orders")?.scrollIntoView({behavior:"smooth"})}><span>▤</span><small>الطلبات</small></button>
      <button type="button" onClick={()=>document.getElementById("manager-settings")?.scrollIntoView({behavior:"smooth"})}><span>⚙</span><small>الإعدادات</small></button>
      <button type="button" onClick={()=>session?signOut():setAuthOpen(true)}><span>♙</span><small>حسابي</small></button>
    </nav>}
    <footer><span>JIB © {new Date().getFullYear()}</span><span>Jib وتكايس على jib · منصة مغربية</span><span>نسخة تجريبية — لا تمثل بعد خدمة تجارية مكتملة</span></footer>

    {authOpen&&<div className="modal-backdrop" onMouseDown={(event)=>{if(event.target===event.currentTarget)setAuthOpen(false);}}>
      <form className="modal" onSubmit={submitAuth}>
        <button type="button" className="modal-close" onClick={()=>setAuthOpen(false)} aria-label="إغلاق">×</button>
        <span className="eyebrow">حساب JIB</span><h2>{authMode==="signup"?"إنشاء حساب جديد":authMode==="reset"?"استعادة كلمة المرور":authMode==="newpassword"?"تعيين كلمة مرور جديدة":"تسجيل الدخول"}</h2>
        {authMode==="signup"&&<><label>الاسم الكامل</label><input autoComplete="name" required value={fullName} onChange={e=>setFullName(e.target.value)} placeholder="اسمك الكامل"/><label>رقم الهاتف</label><input type="tel" inputMode="tel" autoComplete="tel" required minLength="8" value={phone} onChange={e=>setPhone(e.target.value)} placeholder="+212 6…"/></>}
        <label>البريد الإلكتروني</label><input type="email" autoComplete="email" required value={email} onChange={e=>setEmail(e.target.value)} placeholder="name@example.com"/>
        {authMode!=="reset"&&<><label>{authMode==="newpassword"?"كلمة المرور الجديدة":"كلمة المرور"}</label><div className="password-control"><input id="jib-auth-password" type={showPassword?"text":"password"} autoComplete={authMode==="signup"||authMode==="newpassword"?"new-password":"current-password"} minLength="8" required value={password} onChange={e=>setPassword(e.target.value)} placeholder="8 أحرف على الأقل"/><button type="button" className="password-visibility" onClick={()=>setShowPassword(value=>!value)} aria-label={showPassword?"إخفاء كلمة المرور":"إظهار كلمة المرور"} aria-pressed={showPassword}>{showPassword?"إخفاء":"إظهار"}</button></div></>}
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
function SetupState({status}) {
  const body = status === "invalid-publishable-key"
    ? "مفتاح Supabase الممرّر إلى الواجهة ليس مفتاح Publishable صالحاً للمتصفح. استخدم sb_publishable_ من إعدادات Supabase، ولا تستخدم Secret أو service_role. لم نرسل أي طلب بهذا المفتاح."
    : "لم يتمكن هذا الإصدار من تهيئة اتصال JIB. راجع إعدادات بيئة النشر واتصال Supabase. لا نعرض بيانات تجريبية أو متاجر وهمية.";
  return <EmptyState title="تعذر الاتصال بقاعدة البيانات" body={body}/>;
}
function EmptyState({title,body,action}){return <div className="empty-state"><span className="empty-icon">⌖</span><h3>{title}</h3><p>{body}</p>{action}</div>;}
function LoadingState({label="جارٍ تحميل البيانات"}){
  return <section className="loading-state" role="status" aria-live="polite">
    <div className="skeleton loading-title" aria-hidden="true"/>
    <p>{label}</p>
    <div className="loading-skeleton-grid" aria-hidden="true">
      {Array.from({length:4},(_,index)=><article className="loading-skeleton-card" key={index}>
        <div className="skeleton skeleton-image"/>
        <div className="skeleton skeleton-line"/>
        <div className="skeleton skeleton-line short"/>
      </article>)}
    </div>
  </section>;
}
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

function distanceBetweenKm(aLat,aLon,bLat,bLon){
  const rad=value=>value*Math.PI/180,earth=6371;
  const dLat=rad(bLat-aLat),dLon=rad(bLon-aLon);
  const h=Math.sin(dLat/2)**2+Math.cos(rad(aLat))*Math.cos(rad(bLat))*Math.sin(dLon/2)**2;
  return 2*earth*Math.asin(Math.sqrt(h));
}
function CustomerHomeMap({location,locationStatus,locationError,onLocate}){
  const center=location?[Number(location.latitude),Number(location.longitude)]:[33.9716,-6.8498];
  const mapData=JSON.stringify({center,location:location?{lat:Number(location.latitude),lon:Number(location.longitude)}:null}).replace(/</g,"\\u003c").replace(/>/g,"\\u003e").replace(/&/g,"\\u0026");
  const srcDoc=`<!doctype html><html lang="ar"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"><style>html,body,#map{height:100%;width:100%;margin:0;background:#18231e}.leaflet-container{font-family:Arial,sans-serif}.pin{width:19px;height:19px;background:#168b57;border:3px solid white;border-radius:50% 50% 50% 0;transform:rotate(-45deg);box-shadow:0 2px 9px #0009}.leaflet-control-attribution{font-size:9px}</style></head><body><div id="map"></div><script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"><\\/script><script>const data=${mapData};const map=L.map('map',{zoomControl:true}).setView(data.center,data.location?16:12);L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,attribution:'Tiles &copy; Esri — Sources: Esri, Maxar, Earthstar Geographics'}).addTo(map);L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,attribution:'Labels &copy; Esri'}).addTo(map);if(data.location){L.marker([data.location.lat,data.location.lon],{icon:L.divIcon({className:'',html:'<div class="pin"></div>',iconSize:[25,28],iconAnchor:[12,25]})}).addTo(map).bindPopup('موقعك الحالي').openPopup();}</script></body></html>`;
  return <section className="customer-home-map" aria-label="خريطة القمر الصناعي لموقعك">
    <div className="customer-home-map-heading"><div><span className="eyebrow">JIB LOCATION</span><h2>موقعك على الخريطة</h2><p>{location?"تم تحديد موقعك الحالي على الخريطة.":"اسمح بالوصول إلى الموقع لعرض مكانك بدقة."}</p></div><button type="button" className="secondary" onClick={onLocate} disabled={locationStatus==="locating"}>{locationStatus==="locating"?"جارٍ تحديد موقعك…":location?"تحديث موقعي":"تحديد موقعي"}</button></div>
    {locationStatus==="denied"||locationStatus==="error"||locationStatus==="unavailable"?<p className="customer-map-error" role="status">{locationError||"تعذر تحديد الموقع. يمكنك إعادة المحاولة من إعدادات الهاتف."}</p>:null}
    <div className="customer-home-map-frame"><iframe title="خريطة القمر الصناعي لموقع الزبون" srcDoc={srcDoc} loading="eager" referrerPolicy="strict-origin-when-cross-origin"/></div>
    <small className="customer-map-attribution">صور الأقمار الصناعية والطبقات الجغرافية © Esri ومصادرها.</small>
  </section>;
}

function CustomerHome({
  stores,openStore,openStoreCount,approvedStoreCount,customerBranches,customerLocation,customerLocationStatus,customerLocationError,captureCustomerLocation,
  catalogStores,catalogProducts=[],catalogProductsLoading=false,catalogProductsError="",retryCatalogProducts,openCatalogStore,
  homeProducts=[],readOnlyPreview=false,category,setCategory,search,setSearch,session,auth,orders,catalogOrdersAction,
  catalogCartCount,catalogCartTotal,openCatalogCart,cartCount,cartTotal,savedCartStore,resumeCart,clearSavedCart,
  requestStore
}){
  const [allCategoriesVisible,setAllCategoriesVisible]=useState(false);
  const quickCategories=[
    ["restaurant","مطاعم","🍕"],
    ["cafe","مشروبات","🥤"],
    ["bakery","حلويات","🍰"],
    ["grocery","بقالة","🛒"],
    ["more","المزيد","▦"]
  ];
  const extraCategories=CATEGORIES.filter(([id])=>!["all","restaurant","cafe","bakery","grocery"].includes(id));
  const displayProductName=(name)=>({
    "Jus d'orange":"عصير برتقال طبيعي",
    "Grand Jus d'orange":"عصير برتقال كبير",
    "Petit Jus d'orange":"عصير برتقال صغير",
    "Lait chaud":"حليب ساخن",
    "Big Mac®":"بيغ ماك",
    "Big Mac":"بيغ ماك",
    "Hamburger":"هامبرغر",
    "Cheeseburger":"تشيز برغر",
    "Moyenne Crinkle Frites":"بطاطس مقرمشة متوسطة",
    "Moyenne McShaker™ Fries – Assaisonnement BBQ":"بطاطس ماكدونالدز بنكهة الباربكيو",
    "Petite Frite":"بطاطس صغيرة",
    "Donut Chocolat":"دونات بالشوكولاتة",
    "Expresso Classique":"إسبريسو كلاسيكي",
    "Expresso Noisette":"إسبريسو بالبندق",
    "Expresso Ristretto":"إسبريسو ريستريتو",
    "Double Expresso":"إسبريسو مزدوج",
    "Cappuccino":"كابتشينو",
    "Café allongé":"قهوة طويلة",
    "Café au lait":"قهوة بالحليب",
    "Mocha Classique":"موكا كلاسيكية"
  })[name]||name;
  const available=(homeProducts||[]).filter(product=>product.is_available!==false&&stores.some(store=>store.id===product.store_id));
  const priority=(product)=>{
    const name=String(product.name||"").normalize("NFD").replace(/[\\u0300-\\u036f]/g,"").toLocaleLowerCase();
    const cat=String(product.category||"").normalize("NFD").replace(/[\\u0300-\\u036f]/g,"").toLocaleLowerCase();
    if(/big mac|burger|hamburger|cheeseburger|sandwich/.test(name))return 0;
    if(/frites|frite|fries/.test(name)||/frites/.test(cat))return 1;
    if(/jus d'orange|orange|juice/.test(name))return 2;
    if(/pizza|pizz/.test(name)||/pizza/.test(cat))return 3;
    return 10;
  };
  const visibleProducts=[];
  const seenProductNames=new Set();
  for(const product of [...available].sort((a,b)=>priority(a)-priority(b)||String(a.name).localeCompare(String(b.name)))){
    const key=String(product.name||"").trim().toLocaleLowerCase();
    if(!key||seenProductNames.has(key))continue;
    seenProductNames.add(key);
    visibleProducts.push(product);
    if(visibleProducts.length===3)break;
  }
  return <>
    <section className="customer-hero-carousel" aria-label="عرض JIB الرئيسي">
      <img src="/jib-customer-reference-banner.webp" alt="JIB: كل شيء تحبه في مكان واحد" fetchPriority="high"/>
    </section>
    <div className="customer-carousel-dots" aria-hidden="true"><i className="active"/><i/><i/><i/><i/></div>

    {session&&<section className="customer-account-entry customer-account-compact" aria-label="حساب الزبون">
      <div><span className="eyebrow">JIB ACCOUNT</span><h2>مرحباً بك في JIB</h2><p>تابع طلباتك وبيانات التوصيل من حسابك.</p></div>
      <span className="customer-account-ready">✓ حسابك متصل</span>
    </section>}

    <div className="customer-tools customer-search-bar">
      <label className="searchbar"><span aria-hidden="true">⌕</span><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="ابحث عن وجبتك المفضلة..." aria-label="البحث عن متجر أو منتج"/>{search.trim()&&<button type="button" className="search-clear" onClick={()=>setSearch("")} aria-label="مسح البحث">×</button>}</label>
      <button className="customer-filter-button" type="button" onClick={()=>setAllCategoriesVisible(v=>!v)} aria-label="عرض جميع الفئات">☷</button>
    </div>

    <section className="customer-category-section" aria-label="تصنيفات المتاجر">
      <div className="customer-category-grid" id="customer-category-grid">
        {quickCategories.map(([id,label,icon])=><button type="button" key={id} className={id!=="more"&&category===id?"customer-category-card selected":"customer-category-card"} onClick={()=>id==="more"?setAllCategoriesVisible(v=>!v):setCategory(category===id?"all":id)}>
          <span>{icon}</span><b>{label}</b><small>{id==="more"?"قريباً":"متاح تدريجياً"}</small>
        </button>)}
      </div>
      {allCategoriesVisible&&<div className="customer-extra-categories">
        {extraCategories.map(([id,label])=><button type="button" key={id} className={category===id?"chip selected":"chip"} onClick={()=>setCategory(category===id?"all":id)}>{label}</button>)}
      </div>}
    </section>

    <section className="customer-featured-section" id="customer-offers">
      <div className="customer-featured-heading"><h2><span aria-hidden="true">♨</span> أفضل عروض JIB</h2><button type="button" onClick={()=>document.getElementById("jib-customer-directory")?.scrollIntoView({behavior:"smooth",block:"start"})}>عرض الكل ‹</button></div>
      {visibleProducts.length>0?<div className="customer-featured-grid">
        {visibleProducts.map(product=>{
          const parentStore=stores.find(store=>store.id===product.store_id);
          return <article className="customer-featured-card" key={product.id}>
            <div className="customer-featured-ribbon">متاح الآن</div>
            <button type="button" className="customer-featured-image" onClick={()=>parentStore&&openStore(parentStore)} aria-label={"عرض "+displayProductName(product.name)}>
              <ImageWithFallback product={{...product,product_name:displayProductName(product.name),image_visual_match_status:product.image_visual_match_status||"pending"}}/>
            </button>
            <div className="customer-featured-copy">
              <b>{displayProductName(product.name)}</b>
              <small>{parentStore?.name||"متجر معتمد"}</small>
              <strong>{money(product.price_mad)}</strong>
              <button type="button" className="customer-featured-add" disabled={!parentStore} onClick={()=>parentStore&&openStore(parentStore)} aria-label={"افتح "+displayProductName(product.name)+" في المتجر لإضافته إلى السلة"}>🛒</button>
            </div>
          </article>;
        })}
      </div>:<div className="customer-featured-empty"><b>ستظهر المنتجات المتاحة هنا</b><span>{catalogProductsLoading?"جارٍ تحميل المنتجات المعتمدة…":catalogProductsError||"لا توجد حالياً منتجات تشغيلية مرتبطة بفرع مفتوح ومعتمد."}</span></div>}
    </section>

    <div className="customer-payment-strip">
      <div><span className="payment-icon">💵</span><div><b>الدفع عند الاستلام</b><small>متاح ✓</small></div></div>
      <div><span className="payment-icon">💳</span><div><b>الدفع بالبطاقة</b><small>يفتح قريباً</small></div></div>
    </div>

    {catalogStores.length>0&&<section className="catalog-directory-section" id="jib-customer-directory">
      <div className="directory-heading">
        <div><span className="eyebrow">دليل JIB · 01</span><h2>اكتشف المتاجر والفروع</h2><p>كل سجل معتمد يظهر منفصلاً؛ حالة الطلب والتوصيل موضحة لكل فرع على حدة.</p></div>
        <div className="directory-total"><strong>{catalogStores.length}</strong><span>سجل متجر أو فرع</span></div>
      </div>
      <div className="catalog-brand-grid">{catalogStores.map(store=><button type="button" className="catalog-brand-card" key={store.id} onClick={()=>openCatalogStore(store)}>
        <div className="catalog-brand-card-head"><BrandLogo name={store.store_name} category={store.category}/><span className="catalog-count-pill">دليل المتجر</span></div>
        <div className="catalog-brand-card-body">
          <strong>{store.store_name}</strong>
          <small>{CATEGORY_LABEL[store.category]||store.category||"متجر"} · {store.city||"المغرب"}</small>
          {store.listing_type==="branch_listing"&&store.area&&<small className="catalog-store-areas">{store.area}</small>}
          <div className="catalog-brand-details"><span>{store.listing_type==="branch_listing"?"فرع مدرج بشكل مستقل":"علامة تجارية مدرجة"}</span><span>{store.coverage_status==="verified_listing"?"مصدر الفرع/القائمة موثق":"البيانات قيد التحقق"}</span><span>{store.partnership_status==="authorized"?"اعتماد إدراج مسجل":"لا يوجد اعتماد إدراج"}</span><span>{store.is_orderable===true?"جاهز للطلب":"قيد ربط الفرع والمنتجات والتوصيل"}</span></div>
          <span className="catalog-brand-action">عرض التفاصيل <b aria-hidden="true">←</b></span>
        </div>
      </button>)}</div>
    </section>}

    {cartCount>0&&<div className="merchant-cta">
      <div><b>لديك سلة محفوظة · {cartCount} عنصر</b><p>{savedCartStore?("متجر "+savedCartStore.name+" · المجموع "+money(cartTotal)):"السلة محفوظة، لكن المتجر غير متاح حالياً للطلب."}</p></div>
      <div className="row-actions">{savedCartStore&&<button className="primary" onClick={resumeCart}>متابعة الطلب</button>}<button className="danger" onClick={clearSavedCart}>إفراغ السلة</button></div>
    </div>}

    <section className="live-store-section">
      <div className="section-title"><div><h2>متاجر تستقبل الطلبات مباشرة</h2><p>{search.trim()||category!=="all"?stores.length+" نتيجة مطابقة":openStoreCount+" متاح الآن · "+approvedStoreCount+" متجر تشغيلي معتمد"}</p></div><span className="directory-section-mark">JIB LIVE</span></div>
      {stores.length===0?<div className="live-store-empty"><span>◷</span><div><b>{search.trim()||category!=="all"?"لا توجد متاجر مطابقة":"لا توجد متاجر تستقبل الطلبات الآن"}</b><small>{search.trim()||category!=="all"?"غيّر البحث أو اختر تصنيفاً آخر.":"ستظهر هنا المتاجر التي لديها فرع تشغيلي معتمد ومفعّل وساعات عمل مناسبة."}</small></div></div>:
      <div className="store-grid live-store-grid">{stores.map(store=><button type="button" className="store-card live-store-card" key={store.id} onClick={()=>openStore(store)}>
        <div className="live-store-art"><BrandLogo name={store.name} category={store.category}/><span className="live-status-dot"/></div>
        <div className="store-meta"><strong>{store.name}</strong><small>{CATEGORY_LABEL[store.category]||store.category||"متجر"} · {store.city||"الرباط"}</small><span>متاح للطلب المباشر ←</span></div>
      </button>)}</div>}
    </section>

    <CustomerHomeMap location={customerLocation} locationStatus={customerLocationStatus} locationError={customerLocationError} onLocate={captureCustomerLocation}/>
    {!session&&<button className="secondary centered" onClick={requestStore}>هل تدير متجراً؟ انضم إلى JIB</button>}
    {readOnlyPreview&&<p className="preview-readonly-note">المعاينة متصلة ببيانات JIB للقراءة فقط. عمليات الشراء والتعديل معطلة في هذه النسخة.</p>}
  </>;
}
function getCatalogCategoryGlyph(category){
  const glyphs={
    restaurant:"🍽️",cafe:"☕",grocery:"🛒",bakery:"🥐",pharmacy:"✚",
    parapharmacy:"🧴",beauty:"✨",retail:"🛍️",fashion:"👕",electronics:"📱",
    electronics_accessories:"🔌",electronics_games:"🎮",home:"🏠",home_improvement:"🛠️",
    flowers:"🌷",optics:"👓",pet_supplies:"🐾",sports:"⚽",toys:"🧸"
  };
  return glyphs[category]||"✦";
}
function getBrandMonogram(name){
  const words=String(name||"JIB").trim().split(/\s+/).filter(Boolean);
  if(words.length>1)return (words[0][0]+words[1][0]).toUpperCase();
  return String(words[0]||"J").slice(0,2).toUpperCase();
}
function BrandLogo({name,category}){
  const monogram=getBrandMonogram(name);
  return <span className={"catalog-brand-logo catalog-brand-logo-local category-"+(category||"other")} aria-label={name} title={name}>
    <span className="catalog-brand-monogram">{monogram||getCatalogCategoryGlyph(category)}</span>
  </span>;
}
function ImageWithFallback({product}){
  const [failed,setFailed]=useState(false);
  useEffect(()=>setFailed(false),[product.image_url,product.image_visual_match_status,product.image_source_type]);
  const approvedImage=isApprovedProductImage(product);
  const safeImageUrl=approvedImage?product.image_url.trim():null;
  return <div className="glovo-product-photo catalog-product-photo">
    {safeImageUrl&&!failed
      ?<img src={safeImageUrl} alt={product.product_name} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={()=>setFailed(true)}/>
      :<div className="product-image-fallback">
        <span>{getCatalogCategoryGlyph(product.category)}</span>
        <b className="product-image-fallback-name">{product.product_name}</b>
        <small>{safeImageUrl&&failed?"تعذر تحميل الصورة":getProductImageFallback(product)}</small>
        <img className="product-image-fallback-brand" src="/jib-mark.svg" alt="JIB" loading="lazy" decoding="async"/>
      </div>}
    {safeImageUrl&&!failed&&<img className="jib-product-watermark" src="/jib-mark.svg" alt="" aria-hidden="true" loading="lazy" decoding="async"/>}
    {safeImageUrl&&!failed&&shouldLabelIllustrativeImage(product)&&<small className="jib-image-illustrative-label">صورة توضيحية</small>}
  </div>;
}

function ImportedCatalogStoreScreen({store,products,loading,back,cartCount,addToCart,openCart,session}){
  const orderable=store?.is_orderable!==false;
  const [productSearch,setProductSearch]=useState("");
  const [activeCategory,setActiveCategory]=useState("all");
  const [pricedOnly,setPricedOnly]=useState(false);
  const productCategories=[...new Set(products.map(product=>product.category).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"ar"));
  const visibleProducts=filterCatalogProducts(products,{search:productSearch,category:activeCategory,pricedOnly});
  return <>
    <button className="back-button" onClick={back}>→ العودة إلى الدليل</button>
    <div className="glovo-store-hero catalog-store-hero">
      <BrandLogo name={store.store_name} category={store.category}/>
      <div className="glovo-store-title"><h2>{store.store_name}</h2><p>{CATEGORY_LABEL[store.category]||store.category||"متجر"} · {store.city||"المغرب"}</p>
        <div className="catalog-store-tags"><span className="catalog-directory-tag">علامة مدرجة في دليل JIB</span><span>{store.product_count||products.length||0} منتج في الدليل</span></div>
        {store.branch_areas?.length>0&&<small className="catalog-store-areas">الفروع/المناطق المدرجة: {store.branch_areas.join(" · ")}</small>}
      </div>
    </div>
    <div className={orderable?"catalog-import-warning":"catalog-import-warning catalog-region-closed"}><b>{orderable?"الفرع مؤهل لاستقبال الطلبات":"الفرع مدرج في الدليل — لم يُفعّل للطلبات بعد"}</b><p>{orderable?"يرتبط هذا الفرع ببيانات تشغيلية معتمدة، وتظهر المنتجات التي اجتازت ربط الفرع والسعر والتوفر.":"يمكنك تصفح قائمة الفرع وأسعاره المرجعية. لا يتم إرسال طلب أو حجز مندوب قبل إتمام ربط الفرع ببياناته التشغيلية والمنتجات والأسعار المعتمدة وتوفر خدمة التوصيل."}</p></div>
    {cartCount>0&&<div className="merchant-cta"><div><b>سلة الكتالوغ · {cartCount} منتج</b><p>يمكنك مراجعة السلة وإرسال طلبك إلى JIB.</p></div><button className="primary" onClick={openCart}>مراجعة السلة</button></div>}
    <div className="section-title"><div><h3>المنتجات المدرجة</h3><p>{loading?"جارٍ تحميل المنتجات…":visibleProducts.length+" من "+products.length+" منتجاً"}</p></div></div>
    {!loading&&products.length>0&&<div className="catalog-product-tools">
      <label className="searchbar"><span>⌕</span><input value={productSearch} onChange={event=>setProductSearch(event.target.value)} placeholder="ابحث داخل منتجات المتجر…" aria-label="البحث داخل منتجات المتجر"/></label>
      {productCategories.length>1&&<div className="category-row" aria-label="تصنيفات المنتجات">
        <button type="button" className={activeCategory==="all"?"chip selected":"chip"} onClick={()=>setActiveCategory("all")}>الكل</button>
        {productCategories.map(category=><button type="button" key={category} className={activeCategory===category?"chip selected":"chip"} onClick={()=>setActiveCategory(category)}>{category}</button>)}
      </div>}
      <label className="catalog-priced-filter"><input type="checkbox" checked={pricedOnly} onChange={event=>setPricedOnly(event.target.checked)}/> عرض المنتجات ذات السعر المعتمد للبيع فقط</label>
    </div>}
    {loading?<LoadingState label="جارٍ تحميل منتجات العلامة…"/>:products.length===0?<EmptyState title="صفحة المتجر جاهزة" body="لم تُدرج منتجات لهذه العلامة بعد. ستظهر المنتجات هنا عند استكمال بياناتها."/>:visibleProducts.length===0?<EmptyState title="لا توجد منتجات مطابقة" body="جرّب تغيير عبارة البحث أو التصنيف أو إلغاء فلتر المنتجات ذات السعر." action={<button className="secondary" onClick={()=>{setProductSearch("");setActiveCategory("all");setPricedOnly(false);}}>مسح الفلاتر</button>}/>: 
      <div className="glovo-product-grid catalog-product-grid">{visibleProducts.map(product=>{
        const price=getCatalogDirectoryPricePresentation(product);
        return <article className="glovo-product-card catalog-product-card" key={product.id}>
          <ImageWithFallback product={product}/>
          <div className="glovo-product-copy"><b>{product.product_name}</b><small>{product.category||"بدون تصنيف"}</small>
            <div className="catalog-product-price"><strong>{price.amount===null?"السعر قيد التحديد":money(price.amount)}</strong><span className={price.merchantConfirmed?"catalog-price-confirmed":"catalog-price-reference"}>{price.label}</span></div>
            {price.amount!==null&&price.amount>0&&<button type="button" className="primary small-button" disabled={!orderable} onClick={()=>addToCart(product)}>{orderable?"أضف إلى السلة":"الطلب متوقف مؤقتاً"}</button>}
            {price.amount===0&&<small className="muted-note">السعر يحتاج إلى مراجعة قبل البيع.</small>}
            {price.amount===null&&<small className="muted-note">سيحدد JIB السعر قبل إتاحة الشراء.</small>}
          </div>
        </article>;
      })}</div>}
    <p className="muted-note">الأسعار المصنفة «منشورة في مصدر عام» مرجعية وليست تأكيداً لمخزون الفرع أو سعراً تجارياً نهائياً. لا يُفعّل زر الشراء إلا بعد اعتماد ربط المنتج والسعر والتوفر للفرع.</p>
    {cartCount>0&&<div className="catalog-cart-dock" role="region" aria-label="ملخص سلة التسوق"><div><b>سلتك جاهزة للمراجعة</b><span>{cartCount} منتج في السلة · الأسعار النهائية يؤكدها فريق JIB</span></div><button type="button" className="primary" onClick={openCart}>مراجعة السلة <span aria-hidden="true">←</span></button></div>}
  </>;
}
function CustomerLocationMap({location}){
  if(!location||!Number.isFinite(Number(location.latitude))||!Number.isFinite(Number(location.longitude)))return <div className="location-map-empty">سيظهر دبوس موقع التسليم هنا بعد تحديد GPS.</div>;
  const lat=Number(location.latitude),lon=Number(location.longitude);
  const mapData=JSON.stringify({lat,lon}).replace(/</g,"\\u003c").replace(/>/g,"\\u003e").replace(/&/g,"\\u0026");
  const srcDoc=`<!doctype html><html lang="ar"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css"><style>html,body,#map{height:100%;width:100%;margin:0;background:#18231e}.leaflet-container{font-family:Arial,sans-serif}.pin{width:19px;height:19px;background:#168b57;border:3px solid white;border-radius:50% 50% 50% 0;transform:rotate(-45deg);box-shadow:0 2px 9px #0009}.leaflet-control-attribution{font-size:9px}</style></head><body><div id="map"></div><script src="https://unpkg.com/leaflet@1.9.4/dist/leaflet.js"><\\/script><script>const point=${mapData};const map=L.map('map',{zoomControl:true}).setView([point.lat,point.lon],17);L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,attribution:'Tiles &copy; Esri — Sources: Esri, Maxar, Earthstar Geographics'}).addTo(map);L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/Reference/World_Boundaries_and_Places/MapServer/tile/{z}/{y}/{x}',{maxZoom:19,attribution:'Labels &copy; Esri'}).addTo(map);L.marker([point.lat,point.lon],{icon:L.divIcon({className:'',html:'<div class="pin"></div>',iconSize:[25,28],iconAnchor:[12,25]})}).addTo(map).bindPopup('موقع التسليم').openPopup();</script></body></html>`;
  return <div className="customer-location-map"><iframe title="خريطة القمر الصناعي لموقع التسليم" srcDoc={srcDoc} loading="lazy" referrerPolicy="strict-origin-when-cross-origin"/><small>دبوس واحد يحدد موقع GPS الذي التقطه هاتفك. راجع العنوان قبل التأكيد. صور الأقمار الصناعية © Esri.</small></div>;
}
function CatalogCheckoutScreen({cart,total,phone,busy,back,submit,remove,clearCart,storeName,location,locationStatus,locationError,captureLocation}){
  const [form,setForm]=useState({phone:phone||"",address:"",city:"Rabat",note:""});
  const set=(key,value)=>setForm(current=>({...current,[key]:value}));
  const minimumOrderMet=meetsMinimumOrder(total);
  const minimumOrderShortfall=getMinimumOrderShortfall(total);
  return <section className="catalog-checkout"><button className="back-button" type="button" onClick={back}>→ العودة إلى المنتجات</button>
    <div className="section-title"><div><h2>مراجعة وإرسال الطلب</h2><p>{storeName?storeName+" · ":""}راجع الكميات وعنوانك قبل إرسال الطلب إلى فريق JIB</p></div>{cart.length>0&&<button type="button" className="secondary small-button" onClick={clearCart} disabled={busy}>إفراغ السلة</button>}</div>
    {!cart.length?<EmptyState title="سلتك فارغة" body="أضف المنتجات التي تريدها من صفحة المتجر، وستظهر هنا لمراجعتها." action={<button type="button" className="primary" onClick={back}>العودة إلى المنتجات</button>}/>:<form className="catalog-checkout-form" onSubmit={event=>submit(event,form)}>
      <div className={location ? "customer-location-panel is-ready" : "customer-location-panel is-required"} role="status" aria-live="polite">
        <div><b>{location ? "تم تحديد موقعك" : "تحديد الموقع مطلوب لإتمام الطلب"}</b>
          <p>{location ? "تم التقاط إحداثيات موقعك بنجاح. لن يتم إرسال الطلب إذا لم يكن الموقع متاحاً." : (locationError || (locationStatus==="locating" ? "جارٍ تحديد موقعك…" : "اسمح لـ JIB بالوصول إلى موقعك الجغرافي."))}</p>
          {location?.accuracy!=null&&<small>دقة GPS التقريبية: {Math.round(location.accuracy)} متر</small>}
        </div>
        <button type="button" className="secondary" onClick={captureLocation} disabled={locationStatus==="locating"||busy}>
          {locationStatus==="locating" ? "جارٍ التحديد…" : location ? "تحديث الموقع" : "تفعيل / إعادة المحاولة"}
        </button>
      </div>
      <CustomerLocationMap location={location}/>
      <label>رقم الهاتف<input type="tel" inputMode="tel" autoComplete="tel" required maxLength={24} value={form.phone} onChange={e=>set("phone",e.target.value)} placeholder="+212 6…"/></label>
      <label>المدينة<select value={form.city} onChange={e=>set("city",e.target.value)}><option value="Rabat">الرباط</option><option value="Salé">سلا</option><option value="Témara">تمارة</option></select></label>
      <label>عنوان التوصيل بالتفصيل<textarea required minLength={8} maxLength={500} autoComplete="street-address" value={form.address} onChange={e=>set("address",e.target.value)} placeholder="الحي، الشارع، رقم المنزل، علامة مميزة…"/></label>
      <label>ملاحظة إضافية<textarea maxLength={500} value={form.note} onChange={e=>set("note",e.target.value)} placeholder="تفاصيل إضافية (اختياري)"/></label>
      <div className="section-title"><div><h3>محتويات السلة</h3><p>{cart.length} منتج مختلف · يمكنك تعديل الكميات قبل الإرسال</p></div></div>
      <div className="simple-list">{cart.map(item=>{
        const price=getCatalogPricePresentation(item);
        return <div className="list-row" key={item.id}><div><b>{item.product_name}</b><small>{item.store_label} · {money(item.price_mad)} للوحدة</small><small className={price.merchantConfirmed?"catalog-price-confirmed":"catalog-price-reference"}>{price.label}</small></div><div className="row-actions"><button type="button" aria-label={"تقليل "+item.product_name} className="secondary small-button" disabled={busy} onClick={()=>remove(item.id,-1)}>−</button><b>{item.quantity}</b><button type="button" aria-label={"زيادة "+item.product_name} className="secondary small-button" disabled={busy||item.quantity>=50} onClick={()=>remove(item.id,1)}>+</button></div><strong>{money(item.price_mad*item.quantity)}</strong></div>;
      })}</div>
      <div className="checkout-total"><span>المجموع المرجعي للمنتجات</span><strong>{money(total)}</strong></div>
      <div className={minimumOrderMet?"minimum-order-notice is-met":"minimum-order-notice"} role="status" aria-live="polite"><b>الحد الأدنى للشراء: {money(MINIMUM_ORDER_SUBTOTAL_MAD)}</b><span>{minimumOrderMet?"وصلت إلى الحد الأدنى ويمكن متابعة الطلب بعد استكمال بياناته.":"أضف "+money(minimumOrderShortfall)+" على الأقل من المنتجات. رسوم التوصيل لا تدخل في الحساب."}</span></div>
      <div className="checkout-total"><span>رسوم التوصيل</span><strong>تُحدد بعد مطابقة فرع التجهيز</strong></div>
      <div className="checkout-total total-due"><span>المبلغ الحالي غير شامل التوصيل</span><strong>{money(total)}</strong></div>
      <p className="muted-note">طلبات العلامات المدرجة تُرسل إلى JIB Manager لمراجعة الفرع الفعلي والتوفر والسعر ورسوم التوصيل. لا نعرض رسماً تقديرياً قبل تحديد نقطة التجهيز الحقيقية، ولن يُطلب منك تأكيد مبلغ غير معروف.</p>
      <button className="primary full" disabled={busy||!cart.length||!location||!minimumOrderMet}>{busy?"جارٍ إرسال الطلب…":"إرسال الطلب إلى JIB"}</button>
    </form>}</section>;
}
const CATALOG_ORDER_STEPS=[
  ["placed","استلام الطلب"],
  ["confirmed","تأكيد الطلب"],
  ["preparing","تجهيز الطلب"],
  ["ready_for_pickup","تم تجهيز الطلب"],
  ["out_for_delivery","قيد التوصيل"],
  ["delivered","تم التسليم"]
];
const CATALOG_ORDER_STATUS={placed:"طلب جديد",confirmed:"تم تأكيد الطلب",preparing:"قيد التجهيز",ready_for_pickup:"جاهز للتوصيل",out_for_delivery:"في الطريق إليك",delivered:"تم التسليم",cancelled:"ملغى"};
function CatalogOrdersScreen({orders,back}){
  return <section><button className="back-button" onClick={back}>→ العودة</button><div className="section-title"><div><h2>طلباتي من دليل JIB</h2><p>تابع حالة الطلب والتحديثات التي يضيفها فريق JIB</p></div></div>\n    <p className="muted-note">طلبات الدليل تمر بمراجعة يدوية للتوفر والسعر وفرع التنفيذ. لا يتوفر لها حالياً تتبع GPS مباشر للمندوب مثل الطلبات التشغيلية المعتمدة.</p>
    {!orders.length?<EmptyState title="لا توجد طلبات بعد" body="ستظهر هنا الطلبات التي أرسلتها عبر دليل المتاجر."/>:<div className="order-list">{orders.map(order=>{
      const currentStep=CATALOG_ORDER_STEPS.findIndex(([status])=>status===order.status);
      const cancelled=order.status==="cancelled";
      const createdAt=order.created_at?new Date(order.created_at):null;
      const updatedAt=order.updated_at?new Date(order.updated_at):null;
      return <article className="order-card catalog-order-card" key={order.id}>
        <div className="row-between"><b>طلب #{order.id.slice(0,8).toUpperCase()}</b><span className={"status status-"+order.status}>{CATALOG_ORDER_STATUS[order.status]||"حالة الطلب: "+order.status}</span></div>
        <p>{order.delivery_city} · {order.delivery_address}</p>
        {cancelled?<p className="catalog-order-cancelled">تم إلغاء هذا الطلب.</p>:currentStep>=0?<ol className="catalog-order-progress" aria-label="مراحل الطلب">{CATALOG_ORDER_STEPS.map(([status,label],index)=><li key={status} className={index<currentStep?"is-complete":index===currentStep?"is-current":"is-pending"}><span className="catalog-progress-dot">{index<currentStep?"✓":index+1}</span><span>{label}</span></li>)}</ol>:null}
        {order.manager_note&&<div className="catalog-manager-update"><b>تحديث من JIB</b><p>{order.manager_note}</p></div>}
        <div className="item-snapshot">{(order.catalog_order_items||[]).map((item,index)=><span key={item.product_name_snapshot+"-"+index}>{item.store_name_snapshot} — {item.product_name_snapshot} × {item.quantity} · {money(item.line_total_mad)}</span>)}</div>
        <div className="row-between"><small>أُرسل: {createdAt&&!Number.isNaN(createdAt.getTime())?createdAt.toLocaleString("ar-MA"):"—"}</small><strong>{money(order.subtotal_mad)}</strong></div>
        {updatedAt&&!Number.isNaN(updatedAt.getTime())&&<small className="catalog-order-updated">آخر تحديث مسجل: {updatedAt.toLocaleString("ar-MA")}</small>}
      </article>;
    })}</div>}</section>;
}

function StoreScreen({store,branches,products,cart,add,remove,clearCart,address,setAddress,phone,total,deliverySettings,submit,busy,back,customerLocation}){
  const [branchId,setBranchId]=useState("");
  const [activeCategory,setActiveCategory]=useState("الكل");
  const [productSearch,setProductSearch]=useState("");
  const [checkoutOpen,setCheckoutOpen]=useState(false);
  const [customerPhone,setCustomerPhone]=useState(phone||"");
  const [deliveryNote,setDeliveryNote]=useState("");
  const [dropoff,setDropoff]=useState(customerLocation ? {latitude:customerLocation.latitude,longitude:customerLocation.longitude,accuracy:customerLocation.accuracy} : null);
  const [locating,setLocating]=useState(false);
  const [locationError,setLocationError]=useState("");
  const [deliveryQuote,setDeliveryQuote]=useState(null);
  const [deliveryQuoteLoading,setDeliveryQuoteLoading]=useState(false);
  const [deliveryQuoteError,setDeliveryQuoteError]=useState("");
  const [productOptionGroups,setProductOptionGroups]=useState([]);
  const [configuringProduct,setConfiguringProduct]=useState(null);
  const [optionSelections,setOptionSelections]=useState({});
  const [optionLoading,setOptionLoading]=useState(false);
  useEffect(()=>{
    let active=true;
    const loadOptions=async()=>{
      const ids=products.map(product=>product.id);
      if(!ids.length){setProductOptionGroups([]);return;}
      setOptionLoading(true);
      const {data:groups,error}=await supabase.from("product_option_groups")
        .select("id,product_id,title,selection_type,is_required,min_select,max_select,display_order")
        .in("product_id",ids).eq("is_active",true).order("display_order");
      if(error){if(active)toast(errorText(error));setOptionLoading(false);return;}
      const groupRows=groups||[];
      const groupIds=groupRows.map(group=>group.id);
      let options=[];
      if(groupIds.length){
        const result=await supabase.from("product_options")
          .select("id,group_id,name,price_delta_mad,display_order")
          .in("group_id",groupIds).eq("is_active",true).order("display_order");
        if(result.error){if(active)toast(errorText(result.error));}
        else options=result.data||[];
      }
      if(active)setProductOptionGroups(groupRows.map(group=>({...group,options:options.filter(option=>option.group_id===group.id)})));
      if(active)setOptionLoading(false);
    };
    loadOptions();
    return ()=>{active=false;};
  },[products]);
  useEffect(()=>{
    if(customerLocation?.latitude!=null&&customerLocation?.longitude!=null){
      setDropoff({latitude:customerLocation.latitude,longitude:customerLocation.longitude,accuracy:customerLocation.accuracy});
      setLocationError("");
    }
  },[customerLocation?.latitude,customerLocation?.longitude]);
  const openBranches=branches.filter(b=>b.is_open);
  const activeBranch=openBranches.find(b=>b.id===branchId)||openBranches[0];
  useEffect(()=>{
    let active=true;
    setDeliveryQuote(null);
    setDeliveryQuoteError("");
    if(!deliverySettings?.delivery_fee_enabled||!activeBranch||!dropoff||!supabaseConfigured){
      setDeliveryQuoteLoading(false);
      return ()=>{active=false;};
    }
    setDeliveryQuoteLoading(true);
    const loadQuote=async()=>{
      const {data,error}=await supabase.rpc("get_delivery_quote",{
        p_branch_id:activeBranch.id,
        p_customer_latitude:Number(dropoff.latitude),
        p_customer_longitude:Number(dropoff.longitude)
      });
      if(!active)return;
      const quote=Array.isArray(data)?data[0]:data;
      if(error||!quote){
        setDeliveryQuote(null);
        setDeliveryQuoteError(error?errorText(error):"تعذر حساب رسوم التوصيل لهذا الموقع.");
      }else{
        setDeliveryQuote(quote);
      }
      setDeliveryQuoteLoading(false);
    };
    loadQuote();
    return ()=>{active=false;};
  },[deliverySettings?.delivery_fee_enabled,activeBranch?.id,dropoff?.latitude,dropoff?.longitude]);
  const captureDropoff=async()=>{
    if(!hasLocationSupport()){setLocationError("هذا الجهاز لا يدعم تحديد الموقع.");return;}
    setLocating(true);setLocationError("");
    try{
      const position=await getCurrentPosition({enableHighAccuracy:true,timeout:20000,maximumAge:0});
      const latitude=Number(position?.coords?.latitude),longitude=Number(position?.coords?.longitude);
      if(!Number.isFinite(latitude)||latitude < -90||latitude > 90||!Number.isFinite(longitude)||longitude < -180||longitude > 180)throw new Error("LOCATION_COORDINATES_INVALID");
      setDropoff({latitude,longitude,accuracy:position.coords.accuracy});
    }catch(error){
      const denied=error?.code===1||String(error?.message||"").toLowerCase().includes("denied")||String(error?.message||"").includes("PERMISSION_DENIED");
      setLocationError(denied?"اسمح بالوصول إلى الموقع من إعدادات الهاتف.":"تعذر تحديد موقعك؛ تحقق من GPS والاتصال.");
    }finally{setLocating(false);}
  };
  const availableCategories=[...new Set(products.map(product=>String(product.category||"").trim()).filter(Boolean))].sort((a,b)=>a.localeCompare(b,"ar"));
  const visibleProducts=products.filter(product=>{
    const matchesCategory=activeCategory==="الكل" || product.category===activeCategory;
    const term=productSearch.trim().toLocaleLowerCase();
    const matchesSearch=!term || product.name.toLocaleLowerCase().includes(term) || String(product.description||"").toLocaleLowerCase().includes(term);
    return matchesCategory&&matchesSearch;
  });
  const quantityFor=(id)=>cart.filter(item=>item.id===id).reduce((sum,item)=>sum+item.quantity,0);
  const minimumOrderMet=meetsMinimumOrder(total);
  const minimumOrderShortfall=getMinimumOrderShortfall(total);
  const groupsFor=(productId)=>productOptionGroups.filter(group=>group.product_id===productId&&group.options.length);
  const beginAdd=(product)=>{
    const groups=groupsFor(product.id);
    if(groups.length){setConfiguringProduct(product);setOptionSelections({});return;}
    add(product,[]);
  };
  const toggleOption=(group,option)=>{
    setOptionSelections(current=>{
      const selected=current[group.id]||[];
      if(group.selection_type==="single")return {...current,[group.id]:selected[0]===option.id?[]:[option.id]};
      return {...current,[group.id]:selected.includes(option.id)?selected.filter(id=>id!==option.id):selected.length>=group.max_select?selected:[...selected,option.id]};
    });
  };
  const confirmConfiguration=()=>{
    const groups=groupsFor(configuringProduct.id);
    for(const group of groups){
      const count=(optionSelections[group.id]||[]).length;
      if(count<Math.max(group.min_select,group.is_required?1:0)||count>group.max_select){
        toast("أكمل الاختيارات المطلوبة: "+group.title);return;
      }
    }
    const ids=groups.flatMap(group=>optionSelections[group.id]||[]);
    const selected=groups.flatMap(group=>group.options.filter(option=>ids.includes(option.id)));
    add(configuringProduct,selected);
    setConfiguringProduct(null);setOptionSelections({});
  };
  return <>
    <button className="back-button" onClick={back}>→ العودة للمتاجر</button>
    <div className="glovo-store-hero">
      <div className="glovo-store-logo" aria-hidden="true">{String(store.name||"J").trim().slice(0,1)}</div>
      <div className="glovo-store-title"><h2>{store.name}</h2><p>{store.city} · المنتجات المعتمدة والمتاحة من المتجر</p><span className="approved-tag">متجر معتمد</span></div>
    </div>
    <div className="store-purchase-tools">
      <label className="searchbar"><span>⌕</span><input value={productSearch} onChange={e=>setProductSearch(e.target.value)} placeholder={"ابحث عن منتج داخل "+store.name+"…"} aria-label="البحث عن منتج"/></label>
      <span className="store-product-count">{products.length} منتج</span>
    </div>
    <nav className="glovo-category-nav" aria-label="تصنيفات المنتجات">
      {["الكل",...availableCategories].map(name=><button key={name} className={activeCategory===name?"glovo-category active":"glovo-category"} onClick={()=>setActiveCategory(name)}>{name}</button>)}
    </nav>
    {activeCategory==="الكل"&&products.length>0&&<div className="section-title"><div><h3>قائمة المنتجات</h3><p>اختر ما تريد من {store.name}</p></div></div>}
    {visibleProducts.length===0?<EmptyState title="لا توجد منتجات في هذا القسم" body="جرّب تصنيفاً آخر أو غيّر كلمات البحث."/>:
      <div className="glovo-product-grid">{visibleProducts.map(product=>{
        const quantity=quantityFor(product.id);
        return <article className="glovo-product-card" key={product.id}>
          <div className="glovo-product-photo">{isApprovedProductImage(product)&&<img src={product.image_url} alt={product.name} loading="lazy" decoding="async" onError={event=>{event.currentTarget.hidden=true;const box=event.currentTarget.parentElement;const fallback=box?.querySelector(".jib-product-fallback");if(fallback)fallback.hidden=false;const mark=box?.querySelector(".jib-product-watermark");if(mark)mark.hidden=true;}}/>}{isApprovedProductImage(product)&&<img className="jib-product-watermark" src="/jib-mark.svg" alt="" aria-hidden="true" loading="lazy" decoding="async"/>}<span className="jib-product-fallback" hidden={isApprovedProductImage(product)}>{product.name.slice(0,1)}</span></div>
          <div className="glovo-product-copy"><b>{product.name}</b>{product.description&&<small>{product.description}</small>}
            <div className="glovo-product-buy"><strong>{money(product.price_mad)}</strong>
              {quantity===0?<button className="glovo-add glovo-add-label" onClick={()=>beginAdd(product)} aria-label={"أضف "+product.name+" إلى السلة"}><span>{groupsFor(product.id).length?"خصّص الوجبة":"أضف للسلة"}</span><b>+</b></button>:
                <div className="glovo-quantity"><button onClick={()=>{const line=cart.find(item=>item.id===product.id);if(line)remove(line.cart_key||line.id,-1);}} aria-label="نقص الكمية">−</button><b>{quantity}</b><button onClick={()=>beginAdd(product)} aria-label="إضافة نسخة أخرى من المنتج">+</button></div>}
            </div>
          </div>
        </article>;
      })}</div>}
    {cart.length>0&&<button type="button" className="glovo-sticky-basket" onClick={()=>document.getElementById("jib-cart-panel")?.scrollIntoView({behavior:"smooth",block:"start"})}>
      <span className="glovo-sticky-count">{cart.reduce((sum,item)=>sum+item.quantity,0)}</span>
      <span className="glovo-sticky-label">عرض السلة وإتمام الطلب</span>
      <strong>{money(total)}</strong>
      <span aria-hidden="true">←</span>
    </button>}
    {configuringProduct&&<div className="modal-backdrop" role="presentation" onMouseDown={event=>{if(event.target===event.currentTarget)setConfiguringProduct(null);}}>
      <section className="modal product-config-modal" role="dialog" aria-modal="true" aria-labelledby="product-config-title">
        <button type="button" className="modal-close" aria-label="إغلاق" onClick={()=>setConfiguringProduct(null)}>×</button>
        <h2 id="product-config-title">خصّص طلبك</h2>
        <div className="config-product-heading"><b>{configuringProduct.name}</b><span>{money(configuringProduct.price_mad)}</span></div>
        {optionLoading?<p>جارٍ تحميل الاختيارات…</p>:groupsFor(configuringProduct.id).map(group=><fieldset className="config-group" key={group.id}>
          <legend>{group.title} {group.is_required&&<small>مطلوب</small>}</legend>
          <p>{group.selection_type==="single"?"اختر اختياراً واحداً":"يمكنك اختيار حتى "+group.max_select+" اختيارات"}</p>
          {group.options.map(option=><label className="config-option" key={option.id}>
            <input type={group.selection_type==="single"?"radio":"checkbox"} name={group.id}
              checked={(optionSelections[group.id]||[]).includes(option.id)} onChange={()=>toggleOption(group,option)}/>
            <span>{option.name}</span><b>{Number(option.price_delta_mad)>0?"+"+money(option.price_delta_mad):"بدون زيادة"}</b>
          </label>)}
        </fieldset>)}
        <div className="config-total"><span>السعر بعد الاختيارات</span><b>{money(Number(configuringProduct.price_mad)+groupsFor(configuringProduct.id).flatMap(group=>group.options.filter(option=>(optionSelections[group.id]||[]).includes(option.id))).reduce((sum,option)=>sum+Number(option.price_delta_mad||0),0))}</b></div>
        <button type="button" className="primary full" onClick={confirmConfiguration}>إضافة إلى السلة</button>
      </section>
    </div>}
    <section className="glovo-cart-panel" id="jib-cart-panel">
      <div className="glovo-cart-heading"><div><h3>سلة الطلب</h3><p>{cart.reduce((sum,item)=>sum+item.quantity,0)} عنصر · {store.name}</p></div><span className="cart-bag-icon">▣</span></div>
      {cart.length===0?<p className="muted-note">أضف المنتجات التي تريدها، وستظهر هنا مع إمكانية تعديل الكمية.</p>:<>
        <div className="cart-actions"><button className="danger" onClick={clearCart}>إفراغ السلة</button></div>
        {cart.map(item=><div className="glovo-cart-line" key={item.cart_key||item.id}>
          <div className="glovo-cart-item"><b>{item.name}</b><small>{money(Number(item.price_mad)+Number(item.customization_total_mad||0))} للوحدة</small>
            {(item.selected_options||[]).length>0&&<small>{item.selected_options.map(option=>option.name).join(" · ")}</small>}</div>
          <div className="glovo-quantity"><button onClick={()=>remove(item.cart_key||item.id,-1)} aria-label="نقص الكمية">−</button><b>{item.quantity}</b><button onClick={()=>remove(item.cart_key||item.id,1)} aria-label="زيادة الكمية">+</button></div>
          <strong>{money((Number(item.price_mad)+Number(item.customization_total_mad||0))*item.quantity)}</strong>
        </div>)}
      </>}
      <div className="cart-total"><span>مجموع المنتجات</span><b>{money(total)}</b></div>
      <div className={minimumOrderMet?"minimum-order-notice is-met":"minimum-order-notice"} role="status" aria-live="polite"><b>الحد الأدنى للشراء: {money(MINIMUM_ORDER_SUBTOTAL_MAD)}</b><span>{minimumOrderMet?"تم بلوغ الحد الأدنى.":"أضف "+money(minimumOrderShortfall)+" من المنتجات لإتمام الطلب. لا تُحتسب رسوم التوصيل ضمن الحد."}</span></div>
      <div className="cart-total"><span>المسافة المستقيمة التقديرية</span><b>{deliveryQuote?Number(deliveryQuote.estimated_distance_km).toFixed(2)+" كم":deliveryQuoteLoading?"جارٍ الحساب…":"حدد موقع التسليم"}</b></div>
      <div className="cart-total"><span>رسوم التوصيل</span><b>{!deliverySettings?.delivery_fee_enabled?"غير مفعّلة":deliveryQuote?money(deliveryQuote.customer_delivery_fee_mad):deliveryQuoteLoading?"جارٍ حساب الرسوم…":"بانتظار تحديد الموقع"}</b></div>
      <div className="cart-total total-due"><span>الإجمالي التقديري</span><b>{deliveryQuote?money(total+Number(deliveryQuote.customer_delivery_fee_mad)):"غير متاح قبل حساب الرسوم"}</b></div>
      <p className="muted-note">تُحسب رسوم الزبون وأجرة المندوب على الخادم من المسافة المستقيمة؛ وتُعاد مراجعة الرسوم قبل إنشاء الطلب.</p>
      <div className="checkout-branch">
        <b>منطقة التوصيل: {activeBranch?.city||store.city}</b>
        {openBranches.length===0?<p>الطلب غير متاح حالياً لعدم وجود فرع مفتوح ومعتمد.</p>:<p>سيختار النظام نقطة التشغيل المتاحة لهذا المتجر.</p>}
      </div>
      {checkoutOpen?<div className="glovo-checkout">
        <div className="glovo-checkout-heading"><div><span>الخطوة الأخيرة</span><h3>تأكيد بيانات التوصيل</h3></div><button type="button" className="secondary" onClick={()=>setCheckoutOpen(false)}>العودة للسلة</button></div>
        <div className="checkout-steps"><span className="done">1. السلة</span><span className="active">2. العنوان والدفع</span><span>3. التأكيد</span></div>
        <label className="checkout-field">رقم الهاتف للتواصل<input type="tel" inputMode="tel" autoComplete="tel" value={customerPhone} onChange={event=>setCustomerPhone(event.target.value)} placeholder="+212 6…"/></label>
        <label className="checkout-field">عنوان التوصيل بالتفصيل<textarea value={address} onChange={event=>setAddress(event.target.value)} autoComplete="street-address" placeholder="الحي، الشارع، رقم المنزل، الطابق، الشقة…" rows="3"/></label>
        <label className="checkout-field">ملاحظة للمندوب (اختياري)<textarea value={deliveryNote} onChange={event=>setDeliveryNote(event.target.value)} placeholder="مثلاً: اتصل بي عند الوصول، أو اترك الطلب عند البوابة…" rows="2"/></label>
        <div className="checkout-location"><div><b>موقع التسليم</b><small>{dropoff?("تم تحديد الموقع · دقة تقريبية "+Math.round(dropoff.accuracy||0)+" متر"):"حدد موقعك لتوجيه المندوب إلى نقطة التسليم."}</small></div><button type="button" className={dropoff?"secondary":"primary"} disabled={locating} onClick={captureDropoff}>{locating?"جارٍ تحديد الموقع…":dropoff?"تحديث موقعي":"تحديد موقعي"}</button></div>
        {locationError&&<p className="checkout-error" role="alert">{locationError}</p>}{deliveryQuoteError&&<p className="checkout-error" role="alert">{deliveryQuoteError}</p>}
        <CustomerLocationMap location={dropoff}/>
        <div className="checkout-payment"><b>طريقة الدفع</b><div><span className="cash-icon">د.م</span><span><strong>نقداً عند الاستلام</strong><small>تدفع للمندوب عند استلام الطلب.</small></span><span className="payment-selected">✓</span></div></div>
        <div className="checkout-final-total"><span>المجموع النهائي عند الاستلام</span><strong>{deliveryQuote?money(total+Number(deliveryQuote.customer_delivery_fee_mad)):"حدد موقعك لحساب الإجمالي"}</strong></div>
        <button className="primary full checkout-submit" disabled={busy||!deliveryQuote||!cart.length||!minimumOrderMet||!activeBranch||!deliverySettings?.delivery_fee_enabled||address.trim().length<8||!isValidContactPhone(customerPhone)||!dropoff} onClick={()=>submit(activeBranch?.id,customerPhone,address,deliveryNote,dropoff,deliveryQuote)}>{busy?"جارٍ إرسال الطلب…":"تأكيد الطلب وإرساله إلى المتجر"}</button>
        <small className="checkout-terms">بالتأكيد، ترسل طلبك إلى المتجر وتوافق على استخدام موقعك لتوصيله.</small>
      </div>:<button className="primary full checkout-start" disabled={!cart.length||!activeBranch||!deliverySettings?.delivery_fee_enabled} onClick={()=>setCheckoutOpen(true)}>متابعة إلى بيانات التوصيل <span>←</span></button>}
    </section>
  </>;
}
function OrderProgress({status}){
  const progress=getOrderProgress(status);
  if(progress.cancelled)return <div className="order-cancelled-banner" role="status">أُلغي هذا الطلب. إذا تم تحصيل أي مبلغ، تواصل مع دعم JIB.</div>;
  if(progress.currentIndex<0)return <p className="muted-note">حالة الطلب الحالية: {STATUS_LABEL[status]||status}</p>;
  return <div className="order-progress-wrap">
    <ol className="order-progress" aria-label="مراحل تجهيز وتوصيل الطلب">
      {ORDER_PROGRESS_STEPS.map((step,index)=><li key={step.status} className={"order-progress-step"+(index<=progress.currentIndex?" is-complete":"")+(index===progress.currentIndex?" is-current":"")} aria-current={index===progress.currentIndex?"step":undefined}>
        <span className="order-progress-dot">{index<progress.currentIndex?"✓":index+1}</span><span className="order-progress-label">{step.label}</span>
      </li>)}
    </ol>
    <p className="order-progress-message">{progress.currentStep.message}</p>
  </div>;
}
function OrdersScreen({orders,cancel,liveLocations=[]}){
  if(!orders.length)return <EmptyState title="لا توجد طلبات بعد" body="ستظهر هنا الطلبات التي أرسلتها من حسابك."/>
  return <><div className="section-title"><div><h2>طلباتي</h2><p>تُحدّث الحالة تلقائياً كل 15 ثانية · تابع كل مرحلة حتى الاستلام</p></div></div><div className="order-list">{orders.map(order=><article className="order-card" key={order.id}>
    <div className="row-between"><b>طلب #{order.id.slice(0,8).toUpperCase()}</b><span className={"status status-"+order.status}>{STATUS_LABEL[order.status]||order.status}</span></div>
    <OrderProgress status={order.status}/>
    {liveLocations.find(location=>location.order_id===order.id)&&<div className="live-courier-location">
      <span><b>موقع المندوب مباشر</b><small>آخر تحديث: {new Date(liveLocations.find(location=>location.order_id===order.id).updated_at).toLocaleTimeString("ar-MA")}</small></span>
      <a href={"https://www.google.com/maps?q="+liveLocations.find(location=>location.order_id===order.id).latitude+","+liveLocations.find(location=>location.order_id===order.id).longitude} target="_blank" rel="noopener noreferrer">عرض على الخريطة ↗</a>
    </div>}
    <div className="order-details"><span>{new Date(order.created_at).toLocaleString("ar-MA")} · المنتجات {money(order.subtotal_mad)} · التوصيل {money(order.delivery_fee_mad)}</span><strong>المجموع {money(order.total_mad)}</strong></div>
    <p>{order.delivery_address}</p><div className="item-snapshot">{(order.order_items||[]).map((item,i)=><span key={i}>{item.product_name_snapshot} × {item.quantity} — {money(item.line_total_mad)}{(item.customization_snapshot||[]).length>0?" · "+item.customization_snapshot.map(choice=>choice.option_name).join("، "):""}</span>)}</div><small>الدفع نقداً عند الاستلام · {order.payment_status==="reconciled"?"تم تسليم COD إلى إدارة JIB":order.payment_status==="collected"?"تم التحصيل من الزبون":"لم يتم التحصيل بعد"}</small>
    {order.status==="placed"&&<button className="danger small-button" onClick={()=>cancel(order.id)}>إلغاء الطلب</button>}
  </article>)}</div></>;
}
function MerchantScreen({stores,selectedStoreId,setSelectedStoreId,orders,products,branches,setBranchOpen,setProductAvailable,addProduct,addBranch,product,setProduct,branch,setBranch,accept,centralOrders=[],updateCentralOrderStatus,updateCentralOrderPrice,isCentralOperator=false,busy}){
  const activeStore=stores.find(s=>s.id===selectedStoreId);
  const scrollTo=(id)=>document.getElementById(id)?.scrollIntoView({behavior:"smooth",block:"start"});
  return <>
    <div className="merchant-workspace-hero" id="merchant-store"><div><span className="eyebrow">JIB MERCHANT</span><h2>مساحة التاجر الموحدة</h2><p>صندوق واحد لاستقبال طلبات زبائن JIB، مع الاحتفاظ باسم كل متجر ومنتجاته داخل الطلب.</p></div><span className="merchant-workspace-mark">JIB</span></div>
    <div className="merchant-shortcut-grid">
      <button type="button" onClick={()=>scrollTo("merchant-store")}><span>▥</span><b>إدارة المتجر</b></button>
      <button type="button" onClick={()=>scrollTo("merchant-orders")}><span>▤</span><b>الطلبات الجديدة</b></button>
      <button type="button" onClick={()=>scrollTo("merchant-products")}><span>▣</span><b>المنتجات والمخزون</b></button>
      <button type="button" onClick={()=>scrollTo("merchant-branches")}><span>⌖</span><b>الفروع</b></button>
    </div>
    {stores.length>1&&<select className="branch-select" value={selectedStoreId} onChange={e=>setSelectedStoreId(e.target.value)}>{stores.map(s=><option value={s.id} key={s.id}>{s.name} — {STATUS_LABEL[s.status]}</option>)}</select>}
    {activeStore&&<div className="status-banner"><b>{activeStore.name}</b><span className={"status status-"+activeStore.status}>{STATUS_LABEL[activeStore.status]}</span><p>{activeStore.status==="approved"?"المتجر معتمد. يمكنك إضافة الفروع والمنتجات لإرسالها للمراجعة.":"لن يظهر المتجر للزبائن قبل موافقة JIB Manager."}</p></div>}
    {isCentralOperator&&<section className="merchant-central-orders"><div className="section-title"><div><h3>صندوق طلبات جميع متاجر JIB</h3><p>تصل هنا طلبات الكتالوغ من جميع العلامات؛ يظهر اسم المتجر والمنتج في كل سطر. راجع التوفر والسعر قبل اعتماد التوصيل.</p></div><span className="central-order-count">{centralOrders.length} طلب</span></div><CatalogOrdersAdmin orders={centralOrders} updateStatus={updateCentralOrderStatus} updatePrice={updateCentralOrderPrice} busy={busy}/></section>}{canManageStoreCatalog(activeStore?.status)?<div className="merchant-columns bento-grid">
      <form className="form-card" onSubmit={addProduct}><h3>إضافة منتج</h3>
        <label>اسم المنتج<input required value={product.name} onChange={e=>setProduct({...product,name:e.target.value})}/></label>
        <label>السعر بالدرهم<input required type="number" min="0.01" step="0.01" value={product.price} onChange={e=>setProduct({...product,price:e.target.value})}/></label>
        <label>التصنيف<input value={product.category} onChange={e=>setProduct({...product,category:e.target.value})}/></label>
        <label>الوصف<textarea value={product.description} onChange={e=>setProduct({...product,description:e.target.value})}/></label>
        <label>رابط صورة حقيقية (اختياري)<input type="url" value={product.image_url} onChange={e=>setProduct({...product,image_url:e.target.value})}/></label>
        <button className="primary" disabled={busy}>إرسال المنتج للمراجعة</button>
        <small className="muted-note">تُحفظ الأسعار في قاعدة البيانات، ويحسب الخادم إجمالي الطلب من السعر المسجل وليس من الهاتف.</small>
      </form>
      <form className="form-card" onSubmit={addBranch}><h3>إضافة فرع</h3>
        <label>اسم الفرع<input required value={branch.name} onChange={e=>setBranch({...branch,name:e.target.value})}/></label>
        <label>العنوان<input required value={branch.address} onChange={e=>setBranch({...branch,address:e.target.value})}/></label>
        <label>المدينة<input required value={branch.city} onChange={e=>setBranch({...branch,city:e.target.value})}/></label>
        <div className="split-fields"><label>خط العرض<input required type="number" step="any" value={branch.latitude} onChange={e=>setBranch({...branch,latitude:e.target.value})}/></label><label>خط الطول<input required type="number" step="any" value={branch.longitude} onChange={e=>setBranch({...branch,longitude:e.target.value})}/></label></div>
        <button className="primary" disabled={busy}>إرسال الفرع للمراجعة</button>
      </form>
    </div>:<div className="notice-box"><b>اعتماد المتجر مطلوب</b><p>بعد اعتماد المتجر من JIB Manager، ستتمكن من إضافة الفروع والمنتجات وإرسالها للمراجعة.</p></div>}
    <div className="section-title" id="merchant-products"><div><h3>المنتجات</h3><p>حالة المراجعة لكل منتج</p></div></div>
    <div className="simple-list">{products.map(item=><div className="list-row" key={item.id}><span>{item.name}</span><span>{money(item.price_mad)}</span><span className={"status status-"+item.status}>{STATUS_LABEL[item.status]}</span>{canManageStoreCatalog(activeStore?.status)&&item.status==="approved"&&<button className={item.is_available?"danger":"secondary"} disabled={busy} onClick={()=>setProductAvailable(item.id,!item.is_available)}>{item.is_available?"إيقاف البيع":"تفعيل البيع"}</button>}</div>)}</div>
    <div className="section-title" id="merchant-branches"><div><h3>الفروع</h3><p>الفروع المعتمدة والمقدمة</p></div></div>
    <div className="simple-list">{branches.map(item=><div className="list-row" key={item.id}><span>{item.name}</span><span className={"status status-"+item.status}>{STATUS_LABEL[item.status]}</span>{canManageStoreCatalog(activeStore?.status)&&item.status==="approved"?<button className={item.is_open?"danger":"secondary"} disabled={busy} onClick={()=>setBranchOpen(item.id,!item.is_open)}>{item.is_open?"إغلاق الفرع":"فتح الفرع"}</button>:<span>مغلق حتى الاعتماد</span>}</div>)}</div>
    <div className="section-title" id="merchant-orders"><div><h3>الطلبات</h3><p>بعد قبول المتجر، يحاول النظام إسناده تلقائياً إلى مندوب مؤهل ومتصل.</p></div></div>
    {!orders.length?<EmptyState title="لا توجد طلبات" body="ستظهر الطلبات الجديدة الخاصة بمتجرك هنا."/>:
      <div className="order-list">{orders.map(order=><article className="order-card" key={order.id}>
        <div className="row-between"><b>طلب #{order.id.slice(0,8).toUpperCase()}</b><span className={"status status-"+order.status}>{STATUS_LABEL[order.status]}</span></div>
        <div className="order-details"><span>{new Date(order.created_at).toLocaleString("ar-MA")} · قيمة المنتجات {money(order.subtotal_mad)} · التوصيل {money(order.delivery_fee_mad)}</span><strong>إجمالي الزبون {money(order.total_mad)}</strong></div>
        <p>{order.delivery_address} · هاتف الزبون: {order.customer_phone||"—"}</p>
        <div className="item-snapshot">{(order.order_items||[]).map((item,i)=><span key={i}>{item.product_name_snapshot} × {item.quantity} — {money(item.line_total_mad)}{(item.customization_snapshot||[]).length>0?" · "+item.customization_snapshot.map(choice=>choice.option_name).join("، "):""}</span>)}</div>
        {order.status==="placed"&&<button className="primary small-button" disabled={busy} onClick={()=>accept(order.id)}>قبول الطلب والإدراج في الإسناد الآلي</button>}
      </article>)}</div>}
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
function CourierScreen({courier,online,setOnline,warning,jobs,ledger,walletSummary,step,busy,readOnlyPreview=false,workspaceMenuOpen=false,setWorkspaceMenuOpen=()=>{}}){
  const earned=Number(walletSummary?.delivery_balance_mad||0);
  const cod=Number(walletSummary?.cod_held_mad||0);
  const mapAddress=jobs[0]?.branch?.address||jobs[0]?.delivery_address||"";
  const scrollTo=(id)=>document.getElementById(id)?.scrollIntoView({behavior:"smooth",block:"start"});
  const openCurrentMap=()=>{if(mapAddress)window.open("https://www.google.com/maps/search/?api=1&query="+encodeURIComponent(mapAddress),"_blank","noopener,noreferrer");};
  if(!courier.is_approved)return <EmptyState title="طلبك قيد المراجعة" body="لم تعتمد الإدارة حساب المندوب بعد. لن يمكنك الاتصال أو استقبال الطلبات قبل الموافقة."/>;
  const shortcuts=[
    ["wallet","محفظتي وأرباحي","▣"],
    ["jobs","الطلبات المقبولة","▤"],
    ["nearby","الطلبات القريبة","⌖"],
    ["help","الدعم والمساعدة","☏"],
    ["stats","إحصائياتي","▥"],
    ["map","خريطة الطلبات","⌖"]
  ];
  return <>
    <div className="courier-hero-banner" id="courier-home">
      <img src="/jib-courier-reference-banner.webp" alt="مندوب JIB على دراجته في الرباط" fetchPriority="high"/>
      <button type="button" className="courier-workspace-menu-button" aria-label="فتح مساحات JIB" aria-expanded={workspaceMenuOpen} onClick={()=>setWorkspaceMenuOpen(open=>!open)}>☰</button>
      {workspaceMenuOpen&&<nav className="courier-workspace-menu" aria-label="مساحات العمل">
        <a href="/">تطبيق الزبون</a><a href="/merchant">مساحة التاجر</a><a href="/courier">تطبيق المندوب</a><a href="/manager">JIB Manager</a>
      </nav>}
    </div>
    <div className="courier-profile-card">
      <img className="courier-profile-avatar" src="/jib-courier-avatar-reference.webp" alt="صورة المندوب المرجعية"/>
      <div><b>{courier.legal_name||"ملف المندوب"}</b><small>مندوب معتمد ✓</small></div>
      <span className="courier-profile-arrow">›</span>
    </div>
    <div className="courier-shortcut-grid" aria-label="اختصارات المندوب">
      {shortcuts.map(([id,label,icon])=><button type="button" key={id} onClick={()=>{
        if(id==="wallet")scrollTo("courier-wallet");
        else if(id==="jobs"||id==="nearby")scrollTo("courier-jobs");
        else if(id==="stats")scrollTo("courier-stats");
        else if(id==="help")scrollTo("courier-help");
        else if(id==="map")openCurrentMap();
      }} disabled={id==="map"&&!mapAddress}>
        <span>{icon}</span><b>{label}</b>
      </button>)}
    </div>
    <div className="courier-status" id="courier-shift">
      <span className="courier-status-dot"/>
      <div><b>{readOnlyPreview?"معاينة آمنة — القراءة فقط":online?"حالتك الآن: متاح لاستلام الطلبات":"حالتك الآن: خارج الوردية"}</b><small>{readOnlyPreview?"تغيير حالة الاتصال وتتبع GPS متوقفان في هذه المعاينة.":online?"الموقع يُحدّث أثناء الوردية النشطة فقط.":"ابدأ العمل لتصبح مؤهلاً للإسناد الآلي."}</small></div>
      <button className={online?"danger":"primary"} disabled={busy||readOnlyPreview} onClick={()=>setOnline(!online)} aria-label={online?"إيقاف استقبال الطلبات":"بدء استقبال الطلبات"}><span>{online?"●":"○"}</span></button>
    </div>
    {warning&&<div className="warning-box">{warning}</div>}
    <div className="stats-grid bento-grid courier-stats-grid" id="courier-stats">
      <div className="stat-card"><span>مستحقات التوصيل المتبقية</span><strong>{money(earned)}</strong></div>
      <div className="stat-card"><span>COD المتبقي لتسليمه إلى JIB</span><strong>{money(cod)}</strong></div>
      <div className="stat-card"><span>الطلبات النشطة</span><strong>{jobs.length}</strong></div>
    </div>
    <div className="section-title" id="courier-jobs"><div><h3>الطلبات المسندة إليك</h3><p>تظهر المهام التي أسندها النظام إليك تلقائياً، ولا تحتاج إلى قبولها يدوياً.</p></div></div>
    {!jobs.length?<EmptyState title="لا توجد طلبات مسندة" body="عند قبول متجر لطلب، سيوزع النظام الطلب آلياً على مندوب مؤهل ومتصل."/>:
      <div className="order-list">{jobs.map(job=><article className="order-card" key={job.id}>
        <div className="row-between"><b>المحطة {job.courier_route_sequence||"—"} · طلب #{job.id.slice(0,8).toUpperCase()}</b><span className={"status status-"+job.status}>{STATUS_LABEL[job.status]}</span></div>
        <div className="pickup-details"><b>الاستلام من: {job.store?.name||"المتجر"}</b><span>{job.branch?.name||""} · {job.branch?.address||"عنوان الفرع غير متوفر"}</span></div>
        <div className="order-details"><span>التوصيل إلى: {job.delivery_address}</span><strong>مستحقك: {money(job.courier_fee_mad)}</strong></div>
        <p>هاتف الزبون: <a href={job.customer_phone?"tel:"+job.customer_phone:undefined}>{job.customer_phone||"غير متوفر"}</a></p>
        <div className="item-snapshot">{(job.order_items||[]).map((item,i)=><span key={i}>{item.product_name_snapshot} × {item.quantity}{(item.customization_snapshot||[]).length>0?" · "+item.customization_snapshot.map(choice=>choice.option_name).join("، "):""}</span>)}</div>
        {job.status==="assigned"&&<button className="primary small-button" disabled={busy} onClick={()=>step(job.id,"picked_up")}>تأكيد استلام الطلب</button>}
        {job.status==="picked_up"&&<button className="primary small-button" disabled={busy} onClick={()=>step(job.id,"delivered")}>تأكيد التسليم والتحصيل النقدي</button>}
      </article>)}</div>}
    <div className="courier-quality-banner"><span>★</span><div><b>خدمة توصيل موثوقة</b><small>التزم بالمسار وتعامل مع الطلبات بعناية واحترام.</small></div></div>
    <div className="section-title" id="courier-wallet"><div><h3>محفظتي وأرباحي</h3><p>الأجرة والتحصيل النقدي في بندين منفصلين</p></div></div>
    <div className="simple-list">{ledger.map(row=><div className="list-row" key={row.id}><span>{row.entry_type==="delivery_fee_earned"?"أجرة توصيل مستحقة":row.entry_type==="cod_collected"?"COD محصل من الزبون":row.entry_type==="cod_remitted"?"COD مسلّم إلى JIB":row.entry_type==="settlement"?"تسوية مدفوعة":row.entry_type}</span><b>{money(row.amount_mad)}</b><small>{new Date(row.created_at).toLocaleDateString("ar-MA")}</small></div>)}</div>
    <div className="notice-box courier-help-box" id="courier-help"><b>الدعم والمساعدة</b><p>تأكد من تفعيل GPS والإنترنت أثناء الوردية. إذا لم تظهر مهمة مسندة، حدّث القائمة وتحقق من حالة الاتصال واعتماد الحساب. لا تقبل مهمة يدوياً؛ الإسناد يتم آلياً من النظام.</p></div>
  </>;
}
function BranchHoursPanel({branches,save,busy}){
  const [drafts,setDrafts]=useState({});
  const getDraft=(branch)=>drafts[branch.id]||{
    is_open:branch.is_open,
    hours_mode:branch.hours_mode||"automatic",
    availability_override:branch.availability_override||"schedule",
    opening_hours:branch.opening_hours||DEFAULT_OPENING_HOURS
  };
  const patch=(branch,changes)=>setDrafts(current=>({...current,[branch.id]:{...getDraft(branch),...changes}}));
  return <section className="branch-hours-panel">
    <div className="section-title"><div><h3>ساعات عمل الفروع</h3><p>كل فرع مستقل. الإغلاق التلقائي يطبق الجدول بتوقيت المغرب، ويمكن اختيار 24/24 أو فرض الفتح/الإغلاق يدوياً.</p></div></div>
    {!branches.length?<p className="muted-note">لا توجد فروع معتمدة لإعداد ساعات عملها.</p>:branches.map(branch=>{
      const draft=getDraft(branch),hours=draft.opening_hours||DEFAULT_OPENING_HOURS;
      return <form className="branch-hours-card" key={branch.id} onSubmit={event=>{event.preventDefault();save(branch.id,draft);}}>
        <div className="row-between"><b>{branch.store?.name||"متجر"} — {branch.name}</b><span className={"status "+(branch.is_open?"status-approved":"status-rejected")}>{branch.is_open?"مفعّل إدارياً":"معطّل إدارياً"}</span></div>
        <label className="branch-enable"><input type="checkbox" checked={draft.is_open} onChange={event=>patch(branch,{is_open:event.target.checked})}/> السماح لهذا الفرع باستقبال الطلبات</label>
        <div className="branch-hours-controls">
          <label>نظام العمل<select value={draft.hours_mode} onChange={event=>patch(branch,{hours_mode:event.target.value})}><option value="automatic">إغلاق تلقائي حسب الجدول</option><option value="always_open">مفتوح 24 ساعة / 7 أيام</option></select></label>
          <label>استثناء يدوي<select value={draft.availability_override} onChange={event=>patch(branch,{availability_override:event.target.value})}><option value="schedule">اتباع الجدول</option><option value="open">فتح استثنائي الآن</option><option value="closed">إغلاق استثنائي الآن</option></select></label>
        </div>
        {draft.hours_mode==="automatic"&&<div className="branch-week-grid">{WEEK_DAYS.map(([day,label])=>{
          const slot=hours[day]||{open:"08:00",close:"01:00",closed:false};
          return <div className="branch-day-row" key={day}><b>{label}</b><label><input type="checkbox" checked={!slot.closed} onChange={event=>patch(branch,{opening_hours:{...hours,[day]:{...slot,closed:!event.target.checked}}})}/> مفتوح</label><label>من <input type="time" value={slot.open||"08:00"} disabled={slot.closed} onChange={event=>patch(branch,{opening_hours:{...hours,[day]:{...slot,open:event.target.value}}})}/></label><label>إلى <input type="time" value={slot.close||"01:00"} disabled={slot.closed} onChange={event=>patch(branch,{opening_hours:{...hours,[day]:{...slot,close:event.target.value}}})}/></label></div>;
        })}</div>}
        <div className="row-between"><small>المنطقة الزمنية: Africa/Casablanca</small><button className="primary" disabled={busy}>حفظ إعدادات هذا الفرع</button></div>
      </form>;
    })}
  </section>;
}

function ManagerScreen({stores,products,branches,couriers,courierRoutes,loadCourierRoute,reorderOrder,inviteCourier,courierInviteEmail,setCourierInviteEmail,settlements,orders,catalogOrders,catalogOrderStatus,catalogOrderPrice,auditEvents,catalogStores,catalogProducts,reviewCatalogStore,reviewCatalogProduct,saveCatalogPrice,clearCatalogPrice,verifyCatalogImageRights,addCatalogProduct,addCatalogStore,createSettlement,markSettlementPaid,reconcileCOD,review,busy,saveDeliverySettings,deliveryFeeEnabled,saveBranchHours}){
  const metrics=getManagerDashboardMetrics({stores,products,branches,couriers,orders});
  const attentionOrders=getManagerAttentionOrders(orders,{couriers});
  const attentionAge=(milliseconds)=>{
    const minutes=Math.max(1,Math.floor(milliseconds/60000));
    return minutes>=60?Math.floor(minutes/60)+" س "+(minutes%60)+" د":minutes+" د";
  };
  const scrollTo=(id)=>document.getElementById(id)?.scrollIntoView({behavior:"smooth",block:"start"});
  const shortcuts=[
    ["manager-stats","إحصائيات المتجر","▥"],
    ["manager-orders","الطلبات الجديدة","▤"],
    ["manager-stores","إدارة المتجر","🏬"],
    ["manager-catalog","العروض والكتالوج","％"],
    ["manager-catalog","المنتجات والمخزون","▣"],
    ["manager-wallet","المحفظة والأرباح","▰"]
  ];
  return <>
    <div className="section-title manager-page-title" id="manager-home"><div><span className="eyebrow">لوحة المالك</span><h2>JIB Manager</h2><p>مركز قيادة JIB — الطلبات والفروع والمندوبون والمالية.</p></div></div>
    <div className="manager-store-card">
      <div className="manager-store-logo"><img src="/jib-manager-store-reference.webp" alt="صورة المتجر المرجعية"/></div>
      <div><b>{stores[0]?.name||"متاجر JIB المعتمدة"}</b><small>{stores.length} متجر معتمد · {branches.length} فرع في قائمة المراجعة</small></div>
      <span className="manager-store-status">{stores.length>0?"معتمد ✓":"بانتظار متجر تشغيلي"}</span>
    </div>
    <div className="manager-shortcut-grid">
      {shortcuts.map(([id,label,icon])=><button type="button" key={id} onClick={()=>scrollTo(id)}><span>{icon}</span><b>{label}</b></button>)}
    </div>
    <div className="manager-latest-orders">
      <div className="manager-latest-heading"><b>آخر الطلبات</b><button type="button" onClick={()=>scrollTo("manager-orders")}>عرض الكل ‹</button></div>
      {!orders.length?<p>لا توجد طلبات مسجلة حالياً.</p>:orders.slice(0,3).map(order=><div className="manager-latest-row" key={order.id}><span className={"status status-"+order.status}>{STATUS_LABEL[order.status]||order.status}</span><b>{money(order.total_mad)}</b><small>{order.store?.name||"متجر"} · {new Date(order.created_at).toLocaleTimeString("ar-MA",{hour:"2-digit",minute:"2-digit"})}</small></div>)}
    </div>
    <div className="stats-grid bento-grid" id="manager-stats">
      <div className="stat-card"><span>الطلبات النشطة</span><strong>{metrics.activeOrders}</strong><small>جديدة أو قيد التنفيذ</small></div>
      <div className="stat-card"><span>تنتظر قبول المتجر</span><strong>{metrics.waitingMerchant}</strong><small>طلبات وصلت للمتجر</small></div>
      <div className="stat-card"><span>تنتظر مندوباً</span><strong>{metrics.waitingCourier}</strong><small>تم قبولها ولم تُسند</small></div>
      <div className="stat-card"><span>في طريقها للعميل</span><strong>{metrics.inDelivery}</strong><small>مُسندة أو تم استلامها</small></div>
      <div className="stat-card"><span>المندوبون المتصلون</span><strong>{metrics.onlineCouriers}</strong><small>نبض موقع خلال 60 ثانية</small></div>
      <div className="stat-card"><span>الفروع المفعلة إدارياً</span><strong>{metrics.enabledApprovedBranches}</strong><small>من أصل الفروع المحمّلة</small></div>
      <div className="stat-card"><span>منتجات متاحة ومعتمدة</span><strong>{metrics.availableApprovedProducts}</strong><small>من أصل المنتجات المحمّلة</small></div>
      <div className="stat-card"><span>مراجعات معلقة</span><strong>{metrics.pendingReviews}</strong><small>متاجر وفروع ومنتجات ومندوبون</small></div>
      <div className="stat-card"><span>COD ينتظر التسليم إلى JIB</span><strong>{money(metrics.codAwaitingRemittance)}</strong><small>مبالغ محصلة ولم تتم مطابقتها</small></div>
    </div>
    <p className="muted-note">هذه المؤشرات محسوبة من أحدث السجلات التي حمّلتها اللوحة (حتى 200 سجل لكل قائمة)، وليست بديلاً عن تقارير تاريخية إجمالية من قاعدة البيانات.</p>
    <CatalogOrdersAdmin orders={catalogOrders} updateStatus={catalogOrderStatus} updatePrice={catalogOrderPrice} busy={busy}/>
    <div className="section-title"><div><h3>تنبيهات تحتاج تدخلاً</h3><p>تنبيه بعد دقيقتين دون قبول المتجر، أو دقيقة دون إسناد مندوب، أو انقطاع نبض مندوب الطلب النشط لأكثر من 60 ثانية.</p></div><a href="#manager-orders">عرض الطلبات</a></div>
    {!attentionOrders.length?<EmptyState title="لا توجد طلبات متأخرة حسب حدود التنبيه الحالية" body="ستظهر هنا الطلبات التي تتجاوز وقت الانتظار المحدد، اعتماداً على السجلات المحمّلة."/>:
      <div className="simple-list">{attentionOrders.map(order=><div className="list-row" key={order.id}>
        <div><b>طلب #{order.id.slice(0,8).toUpperCase()} · {order.store?.name||"متجر"}</b><small>{order.attentionLabel} · منذ {attentionAge(order.attentionAgeMs)} · {order.customer_phone||"لا يوجد هاتف"}</small></div>
        <span className="status status-pending">{order.attentionCode==="merchant_response_overdue"?"بانتظار المتجر":order.attentionCode==="courier_assignment_overdue"?"بانتظار مندوب":"انقطاع اتصال المندوب"}</span>
      </div>)}</div>}
    <form className="pricing-card" id="manager-settings" onSubmit={saveDeliverySettings}>
      <div className="pricing-config">
        <div><b>رسوم التوصيل التي يدفعها الزبون</b><p>تعريفة معتمدة تُحسب آلياً من الخادم حسب المسافة المستقيمة بين الفرع وموقع التسليم.</p>
          <div className="simple-list">{CUSTOMER_DELIVERY_FEE_BANDS.map(band=><div className="list-row" key={band.label}><span>{band.label}</span><b>{money(band.customerFee)}</b></div>)}</div>
        </div>
        <label className="fee-toggle"><input type="checkbox" checked={deliveryFeeEnabled} onChange={event=>setDeliveryFeeEnabled(event.target.checked)}/><span>تفعيل استقبال الطلبات بهذه التعريفة</span></label>
        <div><b>أجرة المندوب — مستقلة تماماً عن رسوم الزبون</b>
          <div className="simple-list">{COURIER_COMPENSATION_BANDS.map(band=><div className="list-row" key={band.label}><span>{band.label}</span><b>{money(band.courierFee)}</b></div>)}</div>
          <p className="muted-note">المسافة المستخدمة حالياً بخط مستقيم وليست مسافة الطريق. لا يقتطع JIB أي مبلغ من مستحقات المندوب.</p>
        </div>
      </div>
      <button className="primary" disabled={busy}>{deliveryFeeEnabled?"حفظ وتفعيل التعريفة":"إيقاف استقبال الطلبات"}</button>
    </form>
    <div className="section-title" id="manager-orders"><div><h3>مراقبة الطلبات ودفتر COD</h3><p>تأكيد استلام COD بعد استلام النقدية فعلياً من المندوب.</p></div></div>
    {!orders.length?<EmptyState title="لا توجد طلبات" body="ستظهر الطلبات الحقيقية هنا بعد بدء استقبال الطلبات."/>:
      <div className="order-list">{orders.map(order=><article className="order-card" key={order.id}>
        <div className="row-between"><b>طلب #{order.id.slice(0,8).toUpperCase()} · {order.store?.name||"متجر"}</b><span className={"status status-"+order.status}>{STATUS_LABEL[order.status]||order.status}</span></div>
        <div className="order-details"><span>{order.customer_phone} · {order.branch?.address||""}</span><strong>{money(order.total_mad)}</strong></div>
        <p>{order.delivery_address}</p>
        {order.status==="accepted"&&!order.courier_id&&<p className="muted-note">بانتظار الإسناد الآلي إلى مندوب معتمد ومتصل وموقعه حديث.</p>}
        {order.courier_id&&<div className="route-order-controls"><small>المندوب: {couriers.find(c=>c.user_id===order.courier_id)?.legal_name||order.courier_id.slice(0,8)} · ترتيب المسار: {order.courier_route_sequence||"—"}</small>{order.status==="assigned"&&<div className="row-actions"><button type="button" className="secondary small-button" disabled={busy||orders.filter(x=>x.courier_id===order.courier_id&&x.status==="assigned").sort((a,b)=>(a.courier_route_sequence||0)-(b.courier_route_sequence||0)).findIndex(x=>x.id===order.id)<=0} onClick={()=>reorderOrder(order.id,(order.courier_route_sequence||1)-1)}>↑ تقديم في المسار</button><button type="button" className="secondary small-button" disabled={busy||orders.filter(x=>x.courier_id===order.courier_id&&x.status==="assigned").sort((a,b)=>(a.courier_route_sequence||0)-(b.courier_route_sequence||0)).findIndex(x=>x.id===order.id)>=orders.filter(x=>x.courier_id===order.courier_id&&x.status==="assigned").length-1} onClick={()=>reorderOrder(order.id,(order.courier_route_sequence||1)+1)}>↓ تأخير في المسار</button></div>}</div>}
        <div className="item-snapshot">{(order.order_items||[]).map((item,i)=><span key={i}>{item.product_name_snapshot} × {item.quantity}</span>)}</div>
        <div className="row-between"><small>COD: {order.payment_status==="reconciled"?"تم تسليمه إلى JIB":order.payment_status==="collected"?"محصل من الزبون — بانتظار تسليمه":"بانتظار التحصيل"}</small>
          {order.payment_status==="collected"&&<button className="primary small-button" disabled={busy} onClick={()=>reconcileCOD(order.id)}>تأكيد استلام COD من المندوب</button>}
        </div>
      </article>)}</div>}
    <div id="manager-stores" className="manager-anchor"><ReviewList title="متاجر تنتظر المراجعة" rows={stores} getName={x=>x.name} getExtra={x=>(CATEGORY_LABEL[x.category]||x.category)+" · "+x.city+" · "+(x.phone||"بدون هاتف")+(x.description?" · "+x.description:"")} review={(id,status)=>review("admin_review_store",id,status)} busy={busy}/></div>
    <div id="manager-branches" className="manager-anchor"><BranchHoursPanel branches={branches.filter(branch=>branch.status==="approved")} save={saveBranchHours} busy={busy}/></div>
    <div className="manager-anchor"><ReviewList title="فروع تنتظر المراجعة" rows={branches} getName={x=>x.name} getExtra={x=>(x.store?.name||"متجر")+" · "+x.city+" · "+x.address+" · "+STATUS_LABEL[x.status]} review={(id,status)=>review("admin_review_branch",id,status)} busy={busy}/>
    <ReviewList title="منتجات تنتظر المراجعة" rows={products} getName={x=>x.name} getExtra={x=>(x.store?.name||"متجر")+" · "+money(x.price_mad)+(x.description?" · "+x.description:"")} review={(id,status)=>review("admin_review_product",id,status)} busy={busy}/></div>
    <div id="manager-catalog" className="manager-anchor"><CatalogImportManager stores={catalogStores} products={catalogProducts} operationalProducts={managerProducts} regions={managerCatalogRegions} reviewStore={reviewCatalogStore} reviewProduct={reviewCatalogProduct} savePrice={saveCatalogPrice} clearPrice={clearCatalogPrice} saveImage={saveCatalogImage} verifyImageRights={verifyCatalogImageRights} approveVisualMatch={approveCatalogImageVisualMatch} approveOperationalVisualMatch={approveOperationalImageVisualMatch} addProduct={addCatalogProduct} addStore={addCatalogStore} createRegion={createCatalogRegion} updateRegion={updateCatalogRegion} deleteRegion={deleteCatalogRegion} moveStore={moveCatalogStore} updateStore={updateCatalogStore} busy={busy}/></div>
    <ProductOptionsManager products={products.filter(product=>product.status==="approved")}/>
    <form className="courier-invite-form" onSubmit={inviteCourier}><div><b>فتح حساب لمندوب جديد</b><small>أدخل بريده الإلكتروني لإرسال دعوة آمنة لإنشاء الحساب وتعيين كلمة المرور.</small></div><input type="email" required placeholder="courier@example.com" value={courierInviteEmail} onChange={e=>setCourierInviteEmail(e.target.value)}/><button className="primary" disabled={busy}>إرسال دعوة الحساب</button></form>
    <section className="audit-log-panel" id="manager-audit">
      <div className="section-title"><div><h3>سجل العمليات الإدارية</h3><p>آخر التغييرات التي نفذها مدير JIB على المتاجر والفروع والمنتجات والدفاتر والإعدادات</p></div></div>
      {!auditEvents.length?<EmptyState title="لا توجد تغييرات إدارية مسجلة بعد" body="سيحفظ النظام التغييرات الإدارية المستقبلية تلقائياً مع اسم صاحب الإجراء ونوع السجل والحقول المسموح بتدقيقها."/>:
        <div className="simple-list">{auditEvents.slice(0,50).map(event=><article className="list-row audit-log-row" key={event.id}>
          <div className="audit-log-main">
            <b>{describeAuditAction(event.action)} · {describeAuditEntity(event.entity_type)}</b>
            <small>{new Date(event.created_at).toLocaleString("ar-MA")} · السجل {String(event.entity_id||"—").slice(0,8)} · المدير {String(event.actor_id||"—").slice(0,8)}</small>
            {event.before_state&&<small>قبل: {formatAuditState(event.before_state)}</small>}
            {event.after_state&&<small>بعد: {formatAuditState(event.after_state)}</small>}
          </div>
        </article>)}</div>}
    </section>
    <div className="section-title"><div><h3>إدارة المندوبين والتتبع المباشر</h3><p>تظهر هنا مواقع جميع المندوبين المعتمدين لك وحدك. يُعد الموقع متأخراً عند غياب التحديث لأكثر من 60 ثانية.</p></div></div>
    {!couriers.length?<EmptyState title="لا توجد حسابات مندوبين" body="بعد إنشاء المندوب لحسابه وإرسال وثائقه سيظهر هنا لاعتماده."/>:<div className="courier-tracking-grid">{couriers.map(c=>{const ageMs=c.last_seen_at?Date.now()-new Date(c.last_seen_at).getTime():null;const fresh=Boolean(ageMs!==null&&ageMs<=60000);const stale=Boolean(ageMs!==null&&ageMs>60000);const points=courierRoutes?.[c.user_id]||[];return <article className="courier-admin-card" key={c.user_id}>
      <div className="row-between"><b>{c.legal_name||"مقدم طلب جديد"}</b><span className={"status "+(c.is_approved?"status-approved":c.kyc_status==="rejected"?"status-rejected":"status-pending")}>{c.is_approved?"معتمد":c.kyc_status==="rejected"?"مرفوض":"قيد المراجعة"}</span></div>
      <small>{c.user_id.slice(0,8)} · {c.city} · {c.vehicle_type}</small>
      {c.identity_document_url&&<a href={c.identity_document_url} target="_blank" rel="noopener noreferrer">فتح وثيقة الهوية (رابط مؤقت)</a>}
      {c.is_approved&&<div className="courier-gps-status"><b>{fresh?(c.is_online?"متصل — GPS حديث":"GPS حديث — غير متاح لاستقبال الطلبات"):stale?"تنبيه: انقطع تحديث GPS منذ أكثر من 60 ثانية":c.is_online?"متصل لكن GPS غير حديث":"غير متصل"}</b>{c.last_seen_at&&<small>آخر نبض: {new Date(c.last_seen_at).toLocaleString("ar-MA")}</small>}{c.current_latitude!==null&&c.current_longitude!==null&&<a href={"https://www.google.com/maps?q="+c.current_latitude+","+c.current_longitude} target="_blank" rel="noopener noreferrer">فتح الموقع الحالي على الخريطة</a>}</div>}
      <div className="row-actions">{!c.is_approved&&<><button className="secondary" disabled={busy||!c.identity_document_url} onClick={()=>review("admin_review_courier",c.user_id,"approved")}>اعتماد</button><button className="danger" disabled={busy} onClick={()=>review("admin_review_courier",c.user_id,"rejected")}>رفض</button></>}<button className="secondary" type="button" onClick={()=>loadCourierRoute(c.user_id)}>سجل المسار (90 يوماً)</button></div>
      {points.length>0&&<div className="courier-route-points"><b>{points.length} نقطة محفوظة — الأحدث أولاً</b>{points.slice(0,12).map(point=><a key={point.id} href={"https://www.google.com/maps?q="+point.latitude+","+point.longitude} target="_blank" rel="noopener noreferrer">{new Date(point.recorded_at).toLocaleString("ar-MA")} · فتح النقطة على الخريطة</a>)}</div>}
    </article>;})}</div>}
    <div className="section-title" id="manager-wallet"><div><h3>التسويات كل 15 يوماً</h3><p>أنشئ كشفاً لفترة 15 يوماً، ثم سجّل الدفع بعد تحويل المستحق فعلياً.</p></div></div>
    <div className="simple-list">{couriers.filter(c=>c.is_approved).map(c=><div className="list-row" key={c.user_id}><span>مندوب {c.user_id.slice(0,8)} · {c.city}</span><button className="secondary" disabled={busy} onClick={()=>createSettlement(c.user_id)}>إنشاء كشف آخر 15 يوماً</button></div>)}</div>
    <div className="simple-list settlement-list">{settlements.map(item=><div className="list-row" key={item.id}><div><b>مندوب {item.courier_id.slice(0,8)}</b><small>{item.period_start} — {item.period_end}</small></div><strong>{money(item.delivery_earnings_mad)}</strong><span className={"status "+(item.status==="paid"?"status-approved":"status-pending")}>{item.status==="paid"?"مدفوعة":"بانتظار الدفع"}</span>{item.status==="pending"&&<button className="primary" disabled={busy} onClick={()=>markSettlementPaid(item.id)}>سجّل الدفع</button>}</div>)}</div>
    <p className="muted-note">كشف التسوية يحتسب أجور التوصيل المسجلة في الفترة فقط. مبالغ COD تظهر في بند مستقل ولا تخصم من أجرة المندوب. زر «سجّل الدفع» يجب استخدامه بعد الدفع الفعلي فقط.</p>
    <div className="notice-box"><b>حساب المدير لا يُنشأ من شاشة التسجيل</b><p>إضافة أول مدير تتم يدوياً من SQL بعد التسجيل، ولا يستطيع المستخدم منح نفسه دور الإدارة أو التاجر أو المندوب.</p></div>
  </>;
}


function CatalogRegionManager({stores,products,regions,addStore,createRegion,updateRegion,deleteRegion,moveStore,updateStore,busy}){
  const [search,setSearch]=useState("");
  const [expanded,setExpanded]=useState("");
  const [drafts,setDrafts]=useState({});
  const [createDraft,setCreateDraft]=useState({city:"Rabat",name:"",notes:""});
  const [editing,setEditing]=useState("");
  const [editingStore,setEditingStore]=useState("");
  const [storeEdits,setStoreEdits]=useState({});
  const [regionEdits,setRegionEdits]=useState({});
  const needle=search.trim().toLocaleLowerCase();
  const filtered=regions.filter(region=>!needle||[region.city,region.name,...stores.filter(store=>store.region_id===region.id).map(store=>store.store_name)].join(" ").toLocaleLowerCase().includes(needle));
  const setDraft=(key,field,value)=>setDrafts(current=>({...current,[key]:{...(current[key]||{}),[field]:value}}));
  const setRegionEdit=(id,field,value)=>setRegionEdits(current=>({...current,[id]:{...(current[id]||{}),[field]:value}}));
  return <section className="catalog-region-manager">
    <div className="section-title"><div><h3>إدارة المناطق والمتاجر</h3><p>أنشئ مناطق فارغة، وعدّلها، وانقل المتاجر بينها، وتحكم في حالة كل منطقة يدوياً.</p></div><span className="catalog-stage-tag">{regions.length} منطقة</span></div>
    <form className="catalog-region-create" onSubmit={async event=>{event.preventDefault();const ok=await createRegion(createDraft);if(ok)setCreateDraft({city:"Rabat",name:"",notes:""});}}>
      <b>إنشاء منطقة جديدة</b>
      <input required minLength="2" placeholder="المدينة (مثلاً الرباط)" value={createDraft.city} onChange={event=>setCreateDraft(v=>({...v,city:event.target.value}))}/>
      <input required minLength="2" placeholder="اسم الحي أو المنطقة" value={createDraft.name} onChange={event=>setCreateDraft(v=>({...v,name:event.target.value}))}/>
      <input placeholder="ملاحظات داخلية (اختياري)" value={createDraft.notes} onChange={event=>setCreateDraft(v=>({...v,notes:event.target.value}))}/>
      <button className="primary" disabled={busy}>إنشاء المنطقة</button>
    </form>
    <input className="catalog-region-search" aria-label="البحث عن منطقة أو متجر" placeholder="ابحث باسم المنطقة أو المدينة أو المتجر..." value={search} onChange={event=>setSearch(event.target.value)}/>
    {!filtered.length?<p className="muted-note">لا توجد مناطق مطابقة. أنشئ منطقة جديدة من النموذج أعلاه.</p>:
      <div className="catalog-region-grid">{filtered.map(region=>{
        const regionStores=stores.filter(store=>store.region_id===region.id);
        const approved=regionStores.filter(store=>store.approval_status==="approved_for_import").length;
        const pending=regionStores.filter(store=>store.approval_status==="pending").length;
        const rejected=regionStores.filter(store=>store.approval_status==="rejected").length;
        const open=expanded===region.id;
        const draft=drafts[region.id]||{};
        const edit=regionEdits[region.id]||region;
        return <article className="catalog-region-card" key={region.id}>
          <button type="button" className="catalog-region-head" aria-expanded={open} onClick={()=>setExpanded(open?"":region.id)}>
            <span><b>{region.name}</b><small>{region.city}</small></span>
            <span className="catalog-region-counts"><strong>{regionStores.length}</strong><small>متجر</small></span>
            <span className="catalog-region-chevron">{open?"−":"＋"}</span>
          </button>
          <div className="catalog-region-summary"><span>{approved} معتمد</span><span>{pending} قيد المراجعة</span><span>{rejected} مرفوض</span><span>{region.is_active?"المنطقة مفعلة":"المنطقة متوقفة"}</span><span>{region.service_enabled?"إعداد الطلبات مفعّل":"إعداد الطلبات متوقف"}</span></div>
          {open&&<>
            <div className="catalog-region-settings">
              <div className="catalog-region-actions">
                <button type="button" className="secondary small-button" disabled={busy} onClick={()=>{setEditing(editing===region.id?"":region.id);setRegionEdit(region.id,"city",region.city);setRegionEdit(region.id,"name",region.name);setRegionEdit(region.id,"notes",region.notes||"");}}>تعديل البيانات</button>
                <button type="button" className="secondary small-button" disabled={busy} onClick={()=>updateRegion(region.id,{is_active:!region.is_active})}>{region.is_active?"إيقاف المنطقة":"تفعيل المنطقة"}</button>
                <button type="button" className="secondary small-button" disabled={busy} onClick={()=>updateRegion(region.id,{service_enabled:!region.service_enabled})}>{region.service_enabled?"إيقاف استقبال الطلبات":"السماح باستقبال الطلبات"}</button>
                <button type="button" className="danger small-button" disabled={busy||regionStores.length>0} title={regionStores.length?"انقل المتاجر أولاً":"حذف المنطقة الفارغة"} onClick={()=>deleteRegion(region.id)}>حذف</button>
              </div>
              {editing===region.id&&<form className="catalog-region-edit-form" onSubmit={async event=>{event.preventDefault();const ok=await updateRegion(region.id,edit);if(ok)setEditing("");}}>
                <input required minLength="2" aria-label="المدينة" value={edit.city||""} onChange={event=>setRegionEdit(region.id,"city",event.target.value)}/>
                <input required minLength="2" aria-label="اسم المنطقة" value={edit.name||""} onChange={event=>setRegionEdit(region.id,"name",event.target.value)}/>
                <input aria-label="ملاحظات المنطقة" placeholder="ملاحظات داخلية" value={edit.notes||""} onChange={event=>setRegionEdit(region.id,"notes",event.target.value)}/>
                <button className="primary" disabled={busy}>حفظ التعديلات</button>
              </form>}
            </div>
            <div className="catalog-region-stores">{regionStores.length?regionStores.slice().sort((a,b)=>a.store_name.localeCompare(b.store_name,"ar")).map(store=>{
              const count=products.filter(product=>product.import_store_id===store.id).length;
              return <article className="catalog-region-store-item" key={store.id}>
                <div className="catalog-region-store">
                  <div><b>{store.store_name}</b><small>{store.category||"بدون تصنيف"} · {count} منتج</small></div>
                  <div className="catalog-region-store-controls">
                    <span className={"status "+(store.approval_status==="approved_for_import"?"status-approved":store.approval_status==="rejected"?"status-rejected":"status-pending")}>{store.approval_status==="approved_for_import"?"معتمد":store.approval_status==="rejected"?"مرفوض":"قيد المراجعة"}</span>
                    <select aria-label={"نقل "+store.store_name+" إلى منطقة أخرى"} value={store.region_id||""} disabled={busy} onChange={event=>moveStore(store.id,event.target.value)}>
                      <option value={region.id}>هذه المنطقة</option>
                      {regions.filter(item=>item.id!==region.id).map(item=><option key={item.id} value={item.id}>{item.city} · {item.name}</option>)}
                    </select>
                    <button type="button" className="secondary small-button" disabled={busy} onClick={()=>{setEditingStore(editingStore===store.id?"":store.id);setStoreEdits(v=>({...v,[store.id]:{store_name:store.store_name,category:store.category||"other"}}));}}>تعديل</button>
                  </div>
                </div>
                {editingStore===store.id&&<form className="catalog-region-store-edit" onSubmit={async event=>{event.preventDefault();const ok=await updateStore(store.id,storeEdits[store.id]||{});if(ok)setEditingStore("");}}>
                  <input required minLength="2" maxLength="160" aria-label="اسم المتجر" value={storeEdits[store.id]?.store_name||""} onChange={event=>setStoreEdits(v=>({...v,[store.id]:{...(v[store.id]||{}),store_name:event.target.value}}))}/>
                  <select aria-label="تصنيف المتجر" value={storeEdits[store.id]?.category||"other"} onChange={event=>setStoreEdits(v=>({...v,[store.id]:{...(v[store.id]||{}),category:event.target.value}}))}>
                    <option value="restaurant">مطعم</option><option value="cafe">مقهى</option><option value="grocery">بقالة / سوبرماركت</option><option value="bakery">مخبزة</option><option value="pharmacy">صيدلية</option><option value="retail">متجر</option><option value="electronics">إلكترونيات</option><option value="other">أخرى</option>
                  </select>
                  <button className="primary small-button" disabled={busy}>حفظ</button>
                </form>}
              </article>;
            }):<p className="muted-note">هذه المنطقة فارغة حالياً. يمكنك إضافة أول متجر إليها.</p>}</div>
            <form className="catalog-region-add-form" onSubmit={async event=>{
              event.preventDefault();
              const ok=await addStore({type:"branch",brandName:draft.brandName||"",branchName:draft.branchName||"",category:draft.category||"restaurant",city:region.city,area:region.name,regionId:region.id,sourceUrl:draft.sourceUrl||""});
              if(ok)setDrafts(current=>({...current,[region.id]:{category:"restaurant"}}));
            }}>
              <b>إضافة متجر إلى {region.name}</b>
              <input required minLength="2" placeholder="اسم العلامة التجارية" value={draft.brandName||""} onChange={event=>setDraft(region.id,"brandName",event.target.value)}/>
              <input required minLength="2" placeholder="اسم الفرع أو المتجر" value={draft.branchName||""} onChange={event=>setDraft(region.id,"branchName",event.target.value)}/>
              <select value={draft.category||"restaurant"} onChange={event=>setDraft(region.id,"category",event.target.value)}>
                <option value="restaurant">مطعم</option><option value="cafe">مقهى</option><option value="grocery">بقالة / سوبرماركت</option><option value="bakery">مخبزة / حلويات</option><option value="pharmacy">صيدلية</option><option value="retail">متجر</option><option value="electronics">إلكترونيات</option><option value="other">أخرى</option>
              </select>
              <input required type="url" placeholder="رابط الموقع الرسمي أو Google Maps" value={draft.sourceUrl||""} onChange={event=>setDraft(region.id,"sourceUrl",event.target.value)}/>
              <button className="primary" disabled={busy}>إضافة المتجر إلى هذه المنطقة</button>
              <small>سيُضاف إلى قائمة المراجعة أولاً، ولن يظهر للزبائن قبل اعتماده.</small>
            </form>
          </>}
          {!open&&<button type="button" className="catalog-region-add-link" onClick={()=>setExpanded(region.id)}>عرض المتاجر وإضافة متجر لهذه المنطقة ←</button>}
        </article>;
      })}</div>}
    <p className="muted-note">حالة المنطقة محفوظة في لوحة الإدارة. ربط إيقاف المنطقة بظهورها للزبائن وإيقاف الطلبات عنها يأتي في خطوة ربط التوفر الجغرافي.</p>
  </section>;
}

function CatalogImportManager({stores,products,operationalProducts=[],regions=[],reviewStore,reviewProduct,savePrice,clearPrice,saveImage,verifyImageRights,approveVisualMatch,approveOperationalVisualMatch,addProduct,addStore,createRegion,updateRegion,deleteRegion,moveStore,updateStore,busy}){
  const [tab,setTab]=useState("stores");
  const [query,setQuery]=useState("");
  const [showAll,setShowAll]=useState(false);
  const [priceDrafts,setPriceDrafts]=useState({});
  const [rightsEvidenceDrafts,setRightsEvidenceDrafts]=useState({});
  const [imageUrlDrafts,setImageUrlDrafts]=useState({});
  const [visualSourceDrafts,setVisualSourceDrafts]=useState({});
  const [visualNotesDrafts,setVisualNotesDrafts]=useState({});
  const [visualCharacteristicsDrafts,setVisualCharacteristicsDrafts]=useState({});
  const [newProduct,setNewProduct]=useState({storeId:"",name:"",category:"",price:"",sourceUrl:"",imageUrl:""});
  const [newStore,setNewStore]=useState({type:"branch",brandName:"",branchName:"",category:"restaurant",city:"Rabat",area:"",sourceUrl:""});
  const storeNames=new Map(stores.map(store=>[store.id,store.store_name]));
  const needle=query.trim().toLocaleLowerCase();
  const matchingStores=stores.filter(store=>[store.store_name,store.category,store.city,store.area].filter(Boolean).join(" ").toLocaleLowerCase().includes(needle));
  const matchingProducts=products.filter(product=>[product.product_name,product.category,storeNames.get(product.import_store_id)].filter(Boolean).join(" ").toLocaleLowerCase().includes(needle));
  const visibleStores=matchingStores.slice(0,showAll?matchingStores.length:40);
  const visibleProducts=matchingProducts.slice(0,showAll?matchingProducts.length:40);
  const imageProducts=matchingProducts;
  const visibleImageProducts=imageProducts.slice(0,showAll?imageProducts.length:40);
  const authorizedStores=stores.filter(store=>store.partnership_status==="authorized").length;
  const productsByImportStore=new Map();
  for(const product of products){
    if(!product.import_store_id)continue;
    productsByImportStore.set(product.import_store_id,(productsByImportStore.get(product.import_store_id)||0)+1);
  }
  const branchImportRecords=stores.filter(store=>String(store.external_key||"").startsWith("branch:"));
  const branchReadiness=branchImportRecords.map(store=>getImportedBranchEvidence(store,productsByImportStore.get(store.id)||0));
  const branchCoordinatesEvidence=branchReadiness.filter(item=>item.coordinatesMentioned).length;
  const branchHoursEvidence=branchReadiness.filter(item=>item.hoursEvidence).length;
  const branchPickupConfirmed=branchReadiness.filter(item=>item.pickupConfirmed).length;
  const branchProductsLinked=branchReadiness.filter(item=>item.productCount>0).length;
  const operationalBranchesLinked=branchReadiness.filter(item=>item.operationalBranchLinked).length;
  const operationallyReadyBranches=branchReadiness.filter(item=>item.operationallyReady).length;
  const importApprovedStores=stores.filter(store=>store.approval_status==="approved_for_import").length;
  const importApprovedProducts=products.filter(product=>product.approval_status==="approved_for_import").length;
  const unresolvedBranches=stores.filter(store=>store.coverage_status==="brand_list_only").length;
  const imagesWithUrl=products.filter(product=>Boolean(product.image_url)).length;
  const missingImages=products.filter(product=>!product.image_url).length;
  const imageRightsPending=products.filter(product=>product.image_url&&!["licensed","merchant_supplied"].includes(product.image_rights_status)).length;
  const merchantPrices=products.filter(product=>product.price_source_status==="merchant_confirmed").length;
  return <section className="catalog-import-panel">
    <div className="section-title"><div><h3>إدارة العلامات والمنتجات</h3><p>تحكم في سجلات العلامات والمنتجات والأسعار المرجعية من مكان واحد</p></div><span className="catalog-stage-tag">إدارة JIB</span></div>
    <div className="catalog-import-stats">
      <div><b>{stores.length}</b><span>جميع سجلات الدليل</span></div>
      <div><b>{stores.filter(store=>String(store.external_key||"").startsWith("branch:")).length}</b><span>فروع مدرجة</span></div>
      <div><b>{stores.filter(store=>!String(store.external_key||"").startsWith("branch:")).length}</b><span>علامات تجارية</span></div>
      <div><b>{authorizedStores}</b><span>إذن إدراج للمراجعة</span></div>
      <div><b>{importApprovedStores}</b><span>موافق عليها للاستيراد</span></div>
      <div><b>{products.length}</b><span>سجلات المنتجات</span></div>
      <div><b>{importApprovedProducts}</b><span>منتجات موافق عليها للاستيراد</span></div>
      <div><b>{imagesWithUrl}</b><span>منتجات لها صورة</span></div>
      <div><b>{imageRightsPending}</b><span>صور تنتظر إثبات الإذن</span></div>
      <div><b>{missingImages}</b><span>منتجات بلا صورة</span></div>
    </div>
    <div className="catalog-import-readiness-audit">
      <div className="section-title"><div><h4>فحص جاهزية سجلات الفروع</h4><p>هذه المؤشرات مشتقة من أدلة الاستيراد والربط الموجود حالياً، وليست اعتماداً تشغيلياً تلقائياً.</p></div><span className="catalog-stage-tag">{branchImportRecords.length} فرع مدرج</span></div>
      <div className="catalog-import-stats">
        <div><b>{branchImportRecords.length}</b><span>سجلات فروع في الدليل</span></div>
        <div><b>{branchCoordinatesEvidence}</b><span>لديها إحداثيات مذكورة بالمصدر</span></div>
        <div><b>{branchHoursEvidence}</b><span>لديها دليل ساعات عمل</span></div>
        <div><b>{branchPickupConfirmed}</b><span>لديها إثبات استلام مؤكد</span></div>
        <div><b>{branchProductsLinked}</b><span>لديها منتجات مرتبطة مباشرة بالفرع</span></div>
        <div><b>{operationalBranchesLinked}</b><span>مرتبطة بفروع تشغيل JIB</span></div>
        <div><b>{operationallyReadyBranches}</b><span>جاهزة وفق بوابة التشغيل</span></div>
      </div>
      <p className="muted-note">إذن إدراج السجل لا يثبت موافقة التاجر على الاستلام أو ساعات العمل أو مخزون الفرع، ولا ينشئ ربطاً بجدول الفروع والمنتجات. لا يتم استقبال طلب فعلي قبل إكمال كل هذه الروابط مع تفعيل منطقة التوصيل وتوفر مندوب معتمد.</p>
    </div>
    <div className="catalog-import-warning catalog-region-closed"><b>الكتالوج المستورد غير متاح للطلب التجريبي</b><p>الأسعار من القوائم العامة مرجعية فقط، وليست أسعار بيع معتمدة. لن تُفتح الطلبات المستوردة حتى يُربط كل منتج بمنتج وفرع تشغيليين، وتعتمد أنت السعر، ويعمل جسر الطلب إلى جدول orders والتوزيع التلقائي. تبقى السجلات الحالية محفوظة للمراجعة.</p></div>
    {regions.length===0&&<div className="catalog-import-warning catalog-region-closed"><b>إعداد مناطق التوصيل غير متاح في قاعدة البيانات الحالية</b><p>قائمة المناطق لا تُحمّل حالياً. يجب تطبيق ترحيلات JIB الخاصة بالمناطق والتحقق من التوفر قبل تفعيل إدارة المناطق أو استقبال طلبات GPS. لن يتم حذف العلامات أو المنتجات بسبب ذلك.</p></div>}
    {regions.length>0&&<CatalogRegionManager stores={stores} products={products} regions={regions} addStore={addStore} createRegion={createCatalogRegion} updateRegion={updateCatalogRegion} deleteRegion={deleteCatalogRegion} moveStore={moveCatalogStore} updateStore={updateCatalogStore} busy={busy}/>}
    <div className="catalog-import-controls">
      <div className="catalog-tabs">
        <button type="button" className={tab==="stores"?"active":""} onClick={()=>{setTab("stores");setShowAll(false);}}>المتاجر ({stores.length})</button>
        <button type="button" className={tab==="products"?"active":""} onClick={()=>{setTab("products");setShowAll(false);}}>المنتجات ({products.length})</button>
        <button type="button" className={tab==="images"?"active":""} onClick={()=>{setTab("images");setShowAll(false);}}>الصور والحقوق ({imageRightsPending})</button>
      </div>
      <input aria-label="بحث في سجل الاستيراد" placeholder="ابحث بالاسم أو التصنيف أو المدينة..." value={query} onChange={event=>{setQuery(event.target.value);setShowAll(false);}}/>
    </div>
    {tab==="stores"&&<form className="catalog-manual-product-form" onSubmit={async event=>{event.preventDefault();const added=await addStore(newStore);if(added)setNewStore({type:"branch",brandName:"",branchName:"",category:"restaurant",city:"Rabat",area:"",sourceUrl:""});}}>
      <b>إضافة علامة أو فرع يدوياً</b>
      <select value={newStore.type} onChange={event=>setNewStore(v=>({...v,type:event.target.value}))}><option value="branch">فرع تابع لعلامة</option><option value="brand">علامة تجارية فقط</option></select>
      <input required minLength="2" placeholder="اسم العلامة التجارية" value={newStore.brandName} onChange={event=>setNewStore(v=>({...v,brandName:event.target.value}))}/>
      {newStore.type==="branch"&&<input required minLength="2" placeholder="اسم الفرع أو المركز التجاري" value={newStore.branchName} onChange={event=>setNewStore(v=>({...v,branchName:event.target.value}))}/>}
      <select value={newStore.category} onChange={event=>setNewStore(v=>({...v,category:event.target.value}))}><option value="restaurant">مطعم</option><option value="cafe">مقهى</option><option value="grocery">بقالة / سوبرماركت</option><option value="bakery">مخبزة / حلويات</option><option value="retail">متجر</option><option value="other">أخرى</option></select>
      <input required placeholder="المدينة" value={newStore.city} onChange={event=>setNewStore(v=>({...v,city:event.target.value}))}/>
      <input required minLength="3" placeholder="المنطقة أو العنوان" value={newStore.area} onChange={event=>setNewStore(v=>({...v,area:event.target.value}))}/>
      <input required type="url" placeholder="رابط خرائط Google أو الموقع الرسمي" value={newStore.sourceUrl} onChange={event=>setNewStore(v=>({...v,sourceUrl:event.target.value}))}/>
      <button className="primary" disabled={busy}>إضافة إلى قائمة المراجعة</button>
      <small>الإضافة لا تعني الشراكة أو التفعيل. سيبقى الإدراج مخفياً عن الزبائن حتى اعتماده يدوياً.</small>
    </form>}
    {tab==="products"&&<form className="catalog-manual-product-form" onSubmit={async event=>{event.preventDefault();const added=await addProduct(newProduct);if(added)setNewProduct({storeId:"",name:"",category:"",price:"",sourceUrl:"",imageUrl:""});}}>
      <b>إضافة منتج يدوياً</b>
      <select required value={newProduct.storeId} onChange={e=>setNewProduct(v=>({...v,storeId:e.target.value}))}><option value="">اختر العلامة</option>{stores.filter(store=>!String(store.external_key||"").startsWith("branch:")).map(store=><option key={store.id} value={store.id}>{store.store_name}</option>)}</select>
      <input required minLength="2" placeholder="اسم المنتج" value={newProduct.name} onChange={e=>setNewProduct(v=>({...v,name:e.target.value}))}/>
      <input placeholder="التصنيف (اختياري)" value={newProduct.category} onChange={e=>setNewProduct(v=>({...v,category:e.target.value}))}/>
      <input type="number" min="0" step="0.5" placeholder="السعر المرجعي بالدرهم (اختياري)" value={newProduct.price} onChange={e=>setNewProduct(v=>({...v,price:e.target.value}))}/>
      <input type="url" placeholder="رابط المصدر الرسمي أو قائمة التاجر (اختياري)" value={newProduct.sourceUrl} onChange={e=>setNewProduct(v=>({...v,sourceUrl:e.target.value}))}/>
      <input type="url" placeholder="رابط صورة مقدمة من التاجر أو مرخصة (اختياري)" value={newProduct.imageUrl} onChange={e=>setNewProduct(v=>({...v,imageUrl:e.target.value}))}/>
      <small>سيبقى المنتج قيد المراجعة حتى اعتماده يدوياً. لا تضف صورة إلا إذا كانت مقدمة من التاجر أو مرخصة للاستخدام.</small>
      <button className="primary" disabled={busy}>إضافة المنتج إلى المراجعة</button>
    </form>}
    {tab==="stores"?<>
      <div className="catalog-import-list">
        {!visibleStores.length?<p className="muted-note">لا توجد متاجر تطابق البحث.</p>:visibleStores.map(store=><article className="catalog-import-row" key={store.id}>
          <div className="catalog-import-copy">
            <b>{store.store_name}</b>
            <small>{store.category||"بدون تصنيف"} · {store.city||"مدينة غير محددة"} · {store.area||"لا توجد منطقة/بيانات فرع"}</small>
            <small>{String(store.external_key||"").startsWith("branch:")?"فرع محدد في دليل عام — يلزم التحقق من العنوان والإحداثيات وساعات التشغيل":"اسم علامة في قائمة عامة — لا يثبت وجود فرع تشغيلي"} · {store.partnership_status==="authorized"?"إذن إدراج مسجل؛ لا يفعّل التشغيل":"إذن الإدراج غير مسجل"}</small>
            {String(store.external_key||"").startsWith("branch:")&&<div className="catalog-import-branch-audit">
              <small>منتجات مرتبطة بهذا السجل: {productsByImportStore.get(store.id)||0}</small>
              <small>الإحداثيات: {getImportedBranchEvidence(store,productsByImportStore.get(store.id)||0).coordinatesMentioned?"مذكورة في المصدر؛ يلزم حفظها ومراجعتها":"غير مذكورة في دليل الاستيراد"}</small>
              <small>ساعات العمل: {getImportedBranchEvidence(store,productsByImportStore.get(store.id)||0).hoursEvidence?"يوجد دليل ساعات يحتاج مراجعة":"غير موثقة في دليل الاستيراد"}</small>
              <small>الاستلام من الفرع: {getImportedBranchEvidence(store,productsByImportStore.get(store.id)||0).pickupConfirmed?"يوجد إثبات صريح":"لا يوجد إثبات استلام مؤكد"}</small>
              <small>الربط التشغيلي: {getImportedBranchEvidence(store,productsByImportStore.get(store.id)||0).operationalBranchLinked?"مرتبط بسجل فرع JIB":"غير مربوط بفرع تشغيلي"}</small>
            </div>}
            {store.source_url&&<a href={store.source_url} target="_blank" rel="noopener noreferrer">فتح مصدر القائمة</a>}
          </div>
          <div className="catalog-import-actions">
            <span className={"status "+(store.approval_status==="approved_for_import"?"status-approved":"status-pending")}>{store.approval_status==="approved_for_import"?"موافق للاستيراد":store.approval_status==="rejected"?"مرفوض":"قيد المراجعة"}</span>
            <button type="button" className={store.approval_status==="approved_for_import"?"danger":"secondary"} disabled={busy} onClick={()=>reviewStore(store.id,store.approval_status!=="approved_for_import")}>{store.approval_status==="approved_for_import"?"إرجاع للمراجعة":"اعتماد للاستيراد"}</button>
          </div>
        </article>)}
      </div>
      {matchingStores.length>40&&<button type="button" className="secondary catalog-more" onClick={()=>setShowAll(!showAll)}>{showAll?"عرض أقل":"عرض كل المتاجر المتبقية ("+(matchingStores.length-40)+")"}</button>}
    </>:tab==="images"?<>
      <div className="catalog-image-review-intro"><b>مراجعة الصور قبل نشرها</b><p>يمكنك معاينة الصورة داخل لوحة المدير، وإضافة أو استبدال رابطها. لا تظهر الصورة للزبائن إلا بعد توثيق إذن مكتوب صالح واعتماد سجل المنتج والمتجر. تغيير الصورة يلغي إثباتها السابق تلقائياً.</p>
      {!PILOT_IMAGE_REVIEW_SCHEMA_READY&&<div className="catalog-import-warning catalog-region-closed"><b>اعتماد المطابقة البصرية متوقف مؤقتاً</b><p>ترحيل PR14 غير مطبق على قاعدة JIB الحقيقية ولم يختبر بعد على قاعدة معزولة؛ يمكن مراجعة حقوق الصورة، لكن اعتماد المطابقة البصرية معطل.</p></div>}</div>
      <div className="catalog-image-review-list">
        {!visibleImageProducts.length?<p className="muted-note">لا توجد منتجات تطابق البحث.</p>:visibleImageProducts.map(product=><article className="catalog-image-review-row" key={product.id}>
          <div className="catalog-image-preview">{product.image_url?<img src={product.image_url} alt={"معاينة "+product.product_name} loading="lazy" referrerPolicy="no-referrer"/>:<div className="catalog-image-empty">لا توجد صورة</div>}</div>
          <div className="catalog-image-review-main">
            <b>{product.product_name}</b>
            <small>{storeNames.get(product.import_store_id)||"متجر غير محدد"} · {product.category||"بدون تصنيف"}</small>
            <span className={"status "+(["licensed","merchant_supplied"].includes(product.image_rights_status)?"status-approved":"status-pending")}>{product.image_rights_status==="licensed"?"ترخيص موثق":product.image_rights_status==="merchant_supplied"?"مقدمة من التاجر":product.image_url?"تحتاج إثبات الإذن":"تحتاج صورة"}</span>
            {product.image_url&&<a href={product.image_url} target="_blank" rel="noopener noreferrer">فتح الصورة الأصلية</a>}
            {product.image_rights_evidence&&<a href={product.image_rights_evidence} target="_blank" rel="noopener noreferrer">فتح إثبات حق الاستخدام</a>}
            <label className="catalog-image-url-editor">رابط الصورة (HTTPS)
              <input type="url" placeholder="https://…/product-image.jpg" value={imageUrlDrafts[product.id]??(product.image_url||"")} onChange={event=>setImageUrlDrafts(v=>({...v,[product.id]:event.target.value}))}/>
            </label>
            <button type="button" className="secondary small-button" disabled={busy||Boolean((imageUrlDrafts[product.id]??(product.image_url||""))&&!isHttpsEvidenceUrl(imageUrlDrafts[product.id]??(product.image_url||"")) )||((imageUrlDrafts[product.id]??(product.image_url||""))===(product.image_url||""))} onClick={()=>saveCatalogImage(product.id,imageUrlDrafts[product.id]??"")}>حفظ رابط الصورة</button>
            {product.image_url&&!["licensed","merchant_supplied"].includes(product.image_rights_status)&&<div className="catalog-image-rights-review">
              <label>رابط إثبات الإذن المكتوب (ليس رابط الصورة أو صفحة المنتج)
                <input type="url" placeholder="https://…/permission.pdf" value={rightsEvidenceDrafts[product.id]??""} onChange={event=>setRightsEvidenceDrafts(v=>({...v,[product.id]:event.target.value}))}/>
              </label>
              <button type="button" className="primary small-button" disabled={busy||!canVerifyImageRights({imageUrl:product.image_url,evidenceUrl:rightsEvidenceDrafts[product.id]??""})} onClick={()=>verifyImageRights(product.id,rightsEvidenceDrafts[product.id]??"")}>توثيق إذن استخدام الصورة</button>
            </div>}
            {product.image_url&&["licensed","merchant_supplied"].includes(product.image_rights_status)&&<div className="catalog-image-rights-review">
              <label>مصدر الصورة
                <select value={visualSourceDrafts[product.id]??product.image_source_type??""} onChange={event=>setVisualSourceDrafts(v=>({...v,[product.id]:event.target.value}))}>
                  <option value="">اختر المصدر</option>
                  <option value="merchant_supplied">صورة من التاجر</option>
                  <option value="ai_generated">مولدة بالذكاء الاصطناعي</option>
                  <option value="stock">مكتبة صور مرخصة</option>
                  <option value="original_photography">تصوير أصلي لـ JIB</option>
                </select>
              </label>
              <label>ملاحظات فحص المطابقة (20 حرفاً على الأقل)
                <textarea rows="2" value={visualNotesDrafts[product.id]??product.image_visual_match_notes??""} onChange={event=>setVisualNotesDrafts(v=>({...v,[product.id]:event.target.value}))} placeholder="اذكر العناصر التي ظهرت بالصورة وتطابق المنتج…"/>
              </label>
              <label>الخصائص التي تحققت منها (افصل بينها بفواصل)
                <textarea rows="2" value={visualCharacteristicsDrafts[product.id]??(Array.isArray(product.image_visual_characteristics)?product.image_visual_characteristics.join("، "):"")} onChange={event=>setVisualCharacteristicsDrafts(v=>({...v,[product.id]:event.target.value}))} placeholder="عدد الطبقات، المكونات، اللون، الشكل…"/>
              </label>
              <button type="button" className="primary small-button" disabled={!PILOT_IMAGE_REVIEW_SCHEMA_READY||busy||!(visualSourceDrafts[product.id]??product.image_source_type)||String(visualNotesDrafts[product.id]??product.image_visual_match_notes??"").trim().length<20||!String(visualCharacteristicsDrafts[product.id]??"").trim()} onClick={()=>approveVisualMatch(product.id,visualSourceDrafts[product.id]??product.image_source_type,String(visualNotesDrafts[product.id]??product.image_visual_match_notes??""),visualCharacteristicsDrafts[product.id]??"")}>اعتماد المطابقة البصرية</button>
              <small>الحالة البصرية: {product.image_visual_match_status==="pass"?"مطابقة معتمدة":product.image_visual_match_status==="fail"?"مرفوضة":"قيد المراجعة"}</small>
            </div>}
            <small>حالة إدراج المنتج: {product.approval_status==="approved_for_import"?"معتمد للدليل":"قيد المراجعة"} · حالة السعر: {product.price_source_status==="merchant_confirmed"?"مؤكد من التاجر":"غير مؤكد من التاجر"}</small>
          </div>
        </article>)}
      </div>
      {imageProducts.length>40&&<button type="button" className="secondary catalog-more" onClick={()=>setShowAll(!showAll)}>{showAll?"عرض أقل":"عرض كل المنتجات المتبقية ("+(imageProducts.length-40)+")"}</button>}
      <div className="catalog-image-review-intro"><b>المنتجات التشغيلية المعتمدة</b><p>مراجعة مستقلة لصور منتجات المتاجر التشغيلية؛ لا تكفي موافقة الحقوق وحدها لإظهار الصورة دون مطابقة بصرية.</p></div>
      <div className="catalog-image-review-list">
        {operationalProducts.filter(product=>Boolean(product.image_url)).map(product=>{
          const key="op:"+product.id;
          return <article className="catalog-image-review-row" key={key}>
            <div className="catalog-image-preview"><img src={product.image_url} alt={"معاينة "+product.name} loading="lazy" referrerPolicy="no-referrer"/></div>
            <div className="catalog-image-review-main">
              <b>{product.name}</b>
              <small>{product.store?.name||"متجر تشغيلي"} · {product.category||"بدون تصنيف"}</small>
              <span className={"status "+(["licensed","merchant_supplied"].includes(product.image_rights_status)?"status-approved":"status-pending")}>{["licensed","merchant_supplied"].includes(product.image_rights_status)?"حقوق موثقة":"حقوق غير موثقة"}</span>
              {product.image_rights_evidence&&<a href={product.image_rights_evidence} target="_blank" rel="noopener noreferrer">فتح إثبات حق الاستخدام</a>}
              {["licensed","merchant_supplied"].includes(product.image_rights_status)&&product.image_rights_evidence&&<div className="catalog-image-rights-review">
                <label>مصدر الصورة
                  <select value={visualSourceDrafts[key]??product.image_source_type??""} onChange={event=>setVisualSourceDrafts(v=>({...v,[key]:event.target.value}))}>
                    <option value="">اختر المصدر</option><option value="merchant_supplied">صورة من التاجر</option><option value="ai_generated">مولدة بالذكاء الاصطناعي</option><option value="stock">مكتبة صور مرخصة</option><option value="original_photography">تصوير أصلي لـ JIB</option>
                  </select>
                </label>
                <label>ملاحظات المطابقة
                  <textarea rows="2" value={visualNotesDrafts[key]??product.image_visual_match_notes??""} onChange={event=>setVisualNotesDrafts(v=>({...v,[key]:event.target.value}))} placeholder="اشرح العناصر المطابقة للمنتج…"/>
                </label>
                <label>الخصائص التي تم التحقق منها
                  <textarea rows="2" value={visualCharacteristicsDrafts[key]??(Array.isArray(product.image_visual_characteristics)?product.image_visual_characteristics.join("، "):"")} onChange={event=>setVisualCharacteristicsDrafts(v=>({...v,[key]:event.target.value}))} placeholder="الشكل، المكونات، اللون، المقاس…"/>
                </label>
                <button type="button" className="primary small-button" disabled={!PILOT_IMAGE_REVIEW_SCHEMA_READY||busy||!(visualSourceDrafts[key]??product.image_source_type)||String(visualNotesDrafts[key]??product.image_visual_match_notes??"").trim().length<20||!String(visualCharacteristicsDrafts[key]??"").trim()} onClick={()=>approveOperationalVisualMatch(product.id,visualSourceDrafts[key]??product.image_source_type,String(visualNotesDrafts[key]??product.image_visual_match_notes??""),visualCharacteristicsDrafts[key]??"")}>اعتماد المطابقة البصرية</button>
              </div>}
              <small>حالة المطابقة: {product.image_visual_match_status==="pass"?"معتمدة":product.image_visual_match_status==="fail"?"مرفوضة":"قيد المراجعة"}</small>
            </div>
          </article>;
        })}
      </div>
    </>:<>
      <div className="catalog-import-list">
        {!visibleProducts.length?<p className="muted-note">لا توجد منتجات تطابق البحث.</p>:visibleProducts.map(product=><article className="catalog-import-row" key={product.id}>
          <div className="catalog-import-copy">
            <b>{product.product_name}</b>
            <small>{storeNames.get(product.import_store_id)||"متجر غير محدد"} · {product.category||"بدون تصنيف"}</small>
            <small>السعر المرجعي المدرج: {product.jib_price_mad==null?"غير محدد":money(product.jib_price_mad)} · المصدر: {product.price_source_status==="merchant_confirmed"?"مؤكد من التاجر":"قائمة عامة غير مؤكدة"}</small>
            <small>{product.image_url?"يوجد رابط صورة":"لا توجد صورة"} · {product.image_rights_status==="licensed"||product.image_rights_status==="merchant_supplied"?"حق الاستخدام موثق":"الصورة مخفية عن الزبون حتى توثيق الإذن"}</small>
            {product.image_rights_evidence&&<a href={product.image_rights_evidence} target="_blank" rel="noopener noreferrer">فتح إثبات حق استخدام الصورة</a>}
            {/^https?:\/\//i.test(String(product.source_url||""))&&<a href={product.source_url} target="_blank" rel="noopener noreferrer">مصدر السعر/القائمة</a>}
            {String(product.source_url||"").startsWith("manual://")&&<small>مصدر الإدخال: يدوي من مدير JIB؛ السعر غير منشور حتى تأكيده من التاجر.</small>}
          </div>
          <div className="catalog-import-actions">
            {product.image_url&& !["licensed","merchant_supplied"].includes(product.image_rights_status)&&<div className="catalog-image-rights-review">
              <label>رابط إثبات الإذن المكتوب (وليس رابط الصورة أو صفحة المنتج)
                <input type="url" placeholder="https://…/image-permission.pdf" value={rightsEvidenceDrafts[product.id]??""} onChange={event=>setRightsEvidenceDrafts(v=>({...v,[product.id]:event.target.value}))}/>
              </label>
              <button type="button" className="secondary small-button" disabled={busy||!canVerifyImageRights({imageUrl:product.image_url,evidenceUrl:rightsEvidenceDrafts[product.id]??""})} onClick={()=>verifyImageRights(product.id,rightsEvidenceDrafts[product.id]??"")}>تأكيد حق استخدام الصورة</button>
            </div>}
            <label className="catalog-price-editor">سعر JIB (DH)<input type="number" min="0" step="0.5" value={priceDrafts[product.id]??(product.jib_price_mad??"")} onChange={e=>setPriceDrafts(v=>({...v,[product.id]:e.target.value}))}/></label>
            <button type="button" className="primary small-button" disabled={busy||String(priceDrafts[product.id]??product.jib_price_mad??"")===""||Number(priceDrafts[product.id]??product.jib_price_mad)<=0} onClick={()=>savePrice(product.id,priceDrafts[product.id]??product.jib_price_mad)}>حفظ السعر</button>
            {product.jib_price_mad!=null&&<button type="button" className="secondary small-button" disabled={busy} onClick={()=>clearPrice(product.id)}>إزالة سعر JIB</button>}
            <span className={"status "+(product.approval_status==="approved_for_import"?"status-approved":"status-pending")}>{product.approval_status==="approved_for_import"?"موافق للاستيراد":"قيد المراجعة"}</span>
            <button type="button" className={product.approval_status==="approved_for_import"?"danger":"secondary"} disabled={busy} onClick={()=>reviewProduct(product.id,product.approval_status!=="approved_for_import")}>{product.approval_status==="approved_for_import"?"إرجاع للمراجعة":"اعتماد للاستيراد"}</button>
          </div>
        </article>)}
      </div>
      {matchingProducts.length>40&&<button type="button" className="secondary catalog-more" onClick={()=>setShowAll(!showAll)}>{showAll?"عرض أقل":"عرض كل المنتجات المتبقية ("+(matchingProducts.length-40)+")"}</button>}
    </>}
    <p className="muted-note">تصل طلبات المنتجات المدرجة إلى JIB للمراجعة اليدوية قبل تأكيد التوفر والسعر النهائي والتوصيل. اعتماد الإدراج لا يثبت الشراكة التجارية. تبقى روابط الصور مخفية حتى توثيق إذن استخدامها كتابةً.</p>
  </section>;
}

function CatalogOrdersAdmin({orders=[]}){
  return <section className="catalog-orders-admin">
    <div className="section-title"><div><h3>سجل طلبات الكتالوغ القديم</h3><p>{orders.length} طلباً محفوظاً — للقراءة فقط.</p></div></div>
    {!orders.length
      ?<EmptyState title="لا توجد طلبات كتالوغ قديمة" body="سيُستخدم مسار orders الموحد للطلبات الجديدة بعد اكتمال الربط والاختبار."/>
      :<div className="order-list">{orders.map(order=><article className="order-card" key={order.id}>
        <div className="row-between"><b>سجل طلب #{String(order.id).slice(0,8).toUpperCase()}</b><span className={"status status-"+order.status}>{CATALOG_ORDER_STATUS[order.status]||order.status}</span></div>
        <div className="order-details"><span>{order.customer_phone||"—"} · {order.delivery_city||"—"}</span><strong>{money(order.subtotal_mad)}</strong></div>
        <p>{order.delivery_address}</p>
        {order.manager_note&&<p className="muted-note">آخر ملاحظة محفوظة: {order.manager_note}</p>}
        <div className="simple-list">{(order.catalog_order_items||[]).map((item,index)=><div className="list-row" key={item.id||index}>
          <div><b>{item.product_name_snapshot}</b><small>{item.store_name_snapshot} · {item.quantity} × {money(item.unit_price_mad)}</small></div>
          <strong>{money(item.line_total_mad)}</strong>
        </div>)}</div>
        <small>{order.created_at?new Date(order.created_at).toLocaleString("ar-MA"):"—"}</small>
      </article>)}</div>}
    <p className="muted-note">هذا المسار لا يغيّر الأسعار أو الحالات ولا ينشئ تعييناً للمندوب. لا يُقبل إنشاء طلبات كتالوغ جديدة حتى تفعيل الجسر الآمن إلى orders.</p>
  </section>;
}

function ProductOptionsManager({products}){
  const [productId,setProductId]=useState(products[0]?.id||"");
  const [groups,setGroups]=useState([]);
  const [options,setOptions]=useState([]);
  const [groupForm,setGroupForm]=useState({title:"",selection_type:"single",is_required:true,max_select:1});
  const [optionForm,setOptionForm]=useState({group_id:"",name:"",price_delta_mad:"0"});
  const [saving,setSaving]=useState(false);
  const [message,setMessage]=useState("");
  useEffect(()=>{if(!products.some(product=>product.id===productId))setProductId(products[0]?.id||"");},[products,productId]);
  const load=useCallback(async()=>{
    if(!productId){setGroups([]);setOptions([]);return;}
    const {data:groupRows,error:groupError}=await supabase.from("product_option_groups")
      .select("id,product_id,title,selection_type,is_required,min_select,max_select,is_active,display_order")
      .eq("product_id",productId).order("display_order");
    if(groupError){setMessage(errorText(groupError));return;}
    const ids=(groupRows||[]).map(group=>group.id);
    let optionRows=[];
    if(ids.length){
      const result=await supabase.from("product_options").select("id,group_id,name,price_delta_mad,is_active,display_order")
        .in("group_id",ids).order("display_order");
      if(result.error){setMessage(errorText(result.error));return;}
      optionRows=result.data||[];
    }
    setGroups(groupRows||[]);setOptions(optionRows);
    setOptionForm(current=>({...current,group_id:current.group_id&&ids.includes(current.group_id)?current.group_id:(ids[0]||"")}));
  },[productId]);
  useEffect(()=>{load();},[load]);
  const createGroup=async(event)=>{
    event.preventDefault();if(!productId)return;
    setSaving(true);setMessage("");
    const max=Number(groupForm.max_select)||1;
    const min=groupForm.is_required?1:0;
    const {error}=await supabase.from("product_option_groups").insert({
      product_id:productId,title:groupForm.title.trim(),selection_type:groupForm.selection_type,
      is_required:groupForm.is_required,min_select:min,max_select:groupForm.selection_type==="single"?1:max,
      is_active:false,display_order:groups.length
    });
    if(error)setMessage(errorText(error));else{setGroupForm({title:"",selection_type:"single",is_required:true,max_select:1});setMessage("تم إنشاء مجموعة الاختيارات، وهي متوقفة حتى مراجعة الخيارات والأسعار.");await load();}
    setSaving(false);
  };
  const createOption=async(event)=>{
    event.preventDefault();if(!optionForm.group_id)return;
    setSaving(true);setMessage("");
    const {error}=await supabase.from("product_options").insert({
      group_id:optionForm.group_id,name:optionForm.name.trim(),price_delta_mad:Number(optionForm.price_delta_mad||0),is_active:true,display_order:options.filter(option=>option.group_id===optionForm.group_id).length
    });
    if(error)setMessage(errorText(error));else{setOptionForm(current=>({...current,name:"",price_delta_mad:"0"}));setMessage("تمت إضافة الاختيار. راجع السعر مع المتجر قبل تفعيل المجموعة.");await load();}
    setSaving(false);
  };
  const toggleGroup=async group=>{
    setSaving(true);setMessage("");
    const count=options.filter(option=>option.group_id===group.id&&option.is_active).length;
    if(!group.is_active&&count===0){setMessage("أضف اختيارات فعلية قبل تفعيل المجموعة.");setSaving(false);return;}
    const {error}=await supabase.from("product_option_groups").update({is_active:!group.is_active}).eq("id",group.id);
    if(error)setMessage(errorText(error));else await load();
    setSaving(false);
  };
  const selectedProduct=products.find(product=>product.id===productId);
  return <section className="option-admin-panel">
    <div className="section-title"><div><h3>تخصيص المنتجات والوجبات</h3><p>إعداد الأحجام والمشروبات والإضافات من لوحة JIB Manager. المجموعات الجديدة متوقفة افتراضياً حتى تأكيدها من المتجر.</p></div></div>
    {!products.length?<p className="muted-note">لا توجد منتجات معتمدة لتخصيصها.</p>:<>
      <label className="checkout-field">المنتج
        <select value={productId} onChange={event=>setProductId(event.target.value)}>
          {products.map(product=><option key={product.id} value={product.id}>{product.name} · {money(product.price_mad)}</option>)}
        </select>
      </label>
      {selectedProduct&&<p className="muted-note">السعر الأساسي: {money(selectedProduct.price_mad)}. الزيادات تضاف إلى السعر الأساسي ويعيد الخادم التحقق منها عند الطلب.</p>}
      <form className="option-admin-form" onSubmit={createGroup}>
        <b>إنشاء مجموعة اختيار</b>
        <label>اسم المجموعة<input required maxLength="80" value={groupForm.title} onChange={event=>setGroupForm({...groupForm,title:event.target.value})} placeholder="مثلاً: حجم الوجبة أو المشروب"/></label>
        <div className="split-fields">
          <label>نوع الاختيار<select value={groupForm.selection_type} onChange={event=>setGroupForm({...groupForm,selection_type:event.target.value,max_select:event.target.value==="single"?1:2})}><option value="single">اختيار واحد</option><option value="multiple">عدة اختيارات</option></select></label>
          <label>الحد الأقصى<input type="number" min="1" max="20" disabled={groupForm.selection_type==="single"} value={groupForm.max_select} onChange={event=>setGroupForm({...groupForm,max_select:event.target.value})}/></label>
        </div>
        <label className="inline-check"><input type="checkbox" checked={groupForm.is_required} onChange={event=>setGroupForm({...groupForm,is_required:event.target.checked})}/> الاختيار إجباري</label>
        <button className="primary" disabled={saving}>إنشاء المجموعة</button>
      </form>
      <div className="option-admin-groups">{groups.map(group=><article className="option-admin-group" key={group.id}>
        <div className="row-between"><b>{group.title}</b><button type="button" className={group.is_active?"danger":"secondary"} disabled={saving} onClick={()=>toggleGroup(group)}>{group.is_active?"إيقاف":"تفعيل بعد التأكيد"}</button></div>
        <small>{group.selection_type==="single"?"اختيار واحد":"اختيارات متعددة"} · {group.is_required?"إجباري":"اختياري"} · {options.filter(option=>option.group_id===group.id).length} اختيار</small>
        {options.filter(option=>option.group_id===group.id).map(option=><div className="option-admin-option" key={option.id}><span>{option.name}</span><b>{Number(option.price_delta_mad)>0?"+"+money(option.price_delta_mad):money(0)}</b></div>)}
      </article>)}</div>
      {groups.length>0&&<form className="option-admin-form" onSubmit={createOption}>
        <b>إضافة اختيار للمجموعة</b>
        <label>المجموعة<select required value={optionForm.group_id} onChange={event=>setOptionForm({...optionForm,group_id:event.target.value})}>{groups.map(group=><option key={group.id} value={group.id}>{group.title}</option>)}</select></label>
        <label>اسم الاختيار<input required maxLength="100" value={optionForm.name} onChange={event=>setOptionForm({...optionForm,name:event.target.value})} placeholder="مثلاً: Coca-Cola"/></label>
        <label>الزيادة على السعر (درهم)<input type="number" min="0" step="0.5" required value={optionForm.price_delta_mad} onChange={event=>setOptionForm({...optionForm,price_delta_mad:event.target.value})}/></label>
        <button className="primary" disabled={saving}>إضافة الاختيار</button>
      </form>}
    </>}
    {message&&<p className="muted-note" role="status">{message}</p>}
  </section>;
}

function ReviewList({title,rows,getName,getExtra,review,busy}){
  const pending=rows.filter(row=>row.status==="pending");
  return <div className="review-section"><div className="section-title"><div><h3>{title}</h3><p>{pending.length} قيد المراجعة</p></div></div>
    {!pending.length?<p className="muted-note">لا توجد عناصر قيد المراجعة.</p>:<div className="simple-list">{pending.map(row=><div className="list-row" key={row.id}><div><b>{getName(row)}</b><small>{getExtra(row)}</small></div><div className="row-actions"><button className="secondary" disabled={busy} onClick={()=>review(row.id,"approved")}>اعتماد</button><button className="danger" disabled={busy} onClick={()=>review(row.id,"rejected")}>رفض</button></div></div>)}</div>}
  </div>;
}

createRoot(document.getElementById("root")).render(<App/>);
