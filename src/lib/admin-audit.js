const ENTITY_LABELS = Object.freeze({
  stores: "متجر",
  store_branches: "فرع",
  products: "منتج تشغيلي",
  catalog_regions: "منطقة توصيل",
  catalog_import_stores: "علامة في الدليل",
  catalog_import_products: "منتج في دليل العلامات",
  courier_profiles: "حساب مندوب",
  delivery_settings: "إعدادات التوصيل",
  orders: "طلب",
  courier_settlements: "تسوية مندوب",
  courier_wallet_ledger: "حركة دفتر المندوب"
});

const ACTION_LABELS = Object.freeze({
  insert: "إضافة",
  update: "تعديل",
  delete: "حذف"
});

const FIELD_LABELS = Object.freeze({
  name: "الاسم",
  store_name: "المتجر",
  product_name: "المنتج",
  category: "التصنيف",
  city: "المدينة",
  area: "الحي أو المنطقة",
  region_id: "معرف المنطقة",
  is_active: "المنطقة مفعلة",
  service_enabled: "استقبال الطلبات مفعل",
  notes: "ملاحظات",
  status: "الحالة",
  approval_status: "حالة الاعتماد",
  partnership_status: "حالة الشراكة",
  coverage_status: "حالة التغطية",
  is_open: "حالة الفتح",
  is_available: "متاح للبيع",
  hours_mode: "نظام ساعات العمل",
  timezone: "المنطقة الزمنية",
  availability_override: "استثناء ساعات العمل",
  opening_hours: "جدول العمل",
  price_mad: "السعر",
  jib_price_mad: "سعر JIB",
  price_source_status: "مصدر السعر",
  image_rights_status: "حالة حقوق الصورة",
  kyc_status: "حالة وثائق المندوب",
  is_approved: "المندوب معتمد",
  is_online: "الوردية نشطة",
  vehicle_type: "وسيلة التنقل",
  delivery_fee_enabled: "رسوم التوصيل مفعلة",
  payment_status: "حالة COD",
  courier_id: "معرف المندوب",
  total_mad: "إجمالي الطلب",
  period_start: "بداية الفترة",
  period_end: "نهاية الفترة",
  delivery_earnings_mad: "أجرة التوصيل المستحقة",
  paid_at: "وقت الدفع",
  order_id: "معرف الطلب",
  entry_type: "نوع الحركة",
  amount_mad: "المبلغ"
});

export function describeAuditAction(action) {
  return ACTION_LABELS[action] || String(action || "إجراء غير معروف");
}

export function describeAuditEntity(entityType) {
  return ENTITY_LABELS[entityType] || String(entityType || "سجل غير معروف");
}

function formatAuditValue(value) {
  if (value === true) return "نعم";
  if (value === false) return "لا";
  if (value === null || value === undefined) return "—";
  if (Array.isArray(value) || typeof value === "object") return JSON.stringify(value);
  return String(value);
}

export function formatAuditState(state) {
  if (!state || typeof state !== "object" || Array.isArray(state)) return "—";
  const parts = Object.entries(state).map(([key, value]) => {
    const label = FIELD_LABELS[key] || key;
    return label + ": " + formatAuditValue(value);
  });
  return parts.length ? parts.join(" · ") : "—";
}
