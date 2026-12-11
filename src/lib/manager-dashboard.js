const ACTIVE_ORDER_STATUSES = new Set(["placed", "accepted", "assigned", "picked_up"]);

function toTimestamp(value) {
  if (!value) return null;
  const timestamp = typeof value === "number" ? value : Date.parse(value);
  return Number.isFinite(timestamp) ? timestamp : null;
}

function isFreshCourier(courier, nowMs, staleAfterMs) {
  if (!courier?.is_approved || !courier?.is_online) return false;
  const lastSeen = toTimestamp(courier.last_seen_at);
  return lastSeen !== null && nowMs - lastSeen < staleAfterMs && nowMs - lastSeen >= -30_000;
}

export function getManagerAttentionOrders(
  orders = [],
  { now = Date.now(), merchantWaitMs = 120_000, courierWaitMs = 60_000, courierStaleAfterMs = 60_000, couriers = null } = {}
) {
  const nowMs = toTimestamp(now) ?? Date.now();
  const courierById = new Map(Array.isArray(couriers) ? couriers.map((courier) => [courier.user_id, courier]) : []);
  return orders.flatMap((order) => {
    const createdAt = toTimestamp(order.created_at);
    if (!createdAt) return [];

    if (order.status === "placed") {
      const ageMs = nowMs - createdAt;
      if (ageMs < merchantWaitMs) return [];
      return [{
        ...order,
        attentionCode: "merchant_response_overdue",
        attentionLabel: "الطلب ينتظر قبول المتجر",
        attentionAgeMs: ageMs
      }];
    }

    if (order.status === "accepted" && !order.courier_id) {
      const acceptedAt = toTimestamp(order.merchant_accepted_at) ?? createdAt;
      const ageMs = nowMs - acceptedAt;
      if (ageMs < courierWaitMs) return [];
      return [{
        ...order,
        attentionCode: "courier_assignment_overdue",
        attentionLabel: "الطلب ينتظر إسناد مندوب",
        attentionAgeMs: ageMs
      }];
    }

    if ((order.status === "assigned" || order.status === "picked_up") && order.courier_id && couriers !== null) {
      const courier = courierById.get(order.courier_id);
      if (isFreshCourier(courier, nowMs, courierStaleAfterMs)) return [];
      const lastSeen = toTimestamp(courier?.last_seen_at);
      const attentionAgeMs = !courier?.is_online || !courier?.is_approved || lastSeen === null
        ? courierStaleAfterMs
        : Math.max(courierStaleAfterMs, nowMs - lastSeen);
      const attentionLabel = !courier
        ? "لا توجد إشارة اتصال مسجلة للمندوب"
        : !courier.is_online
          ? "المندوب غير متصل أثناء تنفيذ الطلب"
          : "انقطع نبض موقع المندوب لأكثر من 60 ثانية";
      return [{
        ...order,
        attentionCode: "courier_disconnected",
        attentionLabel,
        attentionAgeMs
      }];
    }

    return [];
  }).sort((a, b) => b.attentionAgeMs - a.attentionAgeMs);
}

export function getManagerDashboardMetrics({
  orders = [],
  stores = [],
  products = [],
  branches = [],
  couriers = [],
  now = Date.now(),
  courierStaleAfterMs = 60_000
} = {}) {
  const nowMs = toTimestamp(now) ?? Date.now();
  const activeOrders = orders.filter((order) => ACTIVE_ORDER_STATUSES.has(order.status));
  const codAwaitingRemittance = orders
    .filter((order) => order.payment_status === "collected")
    .reduce((sum, order) => sum + Number(order.total_mad || 0), 0);
  const pendingStoreReviews = stores.filter((store) => store.status === "pending").length;
  const pendingBranchReviews = branches.filter((branch) => branch.status === "pending").length;
  const pendingProductReviews = products.filter((product) => product.status === "pending").length;
  const pendingCourierReviews = couriers.filter((courier) =>
    !courier.is_approved && courier.kyc_status === "pending"
  ).length;

  return {
    ordersLoaded: orders.length,
    activeOrders: activeOrders.length,
    waitingMerchant: orders.filter((order) => order.status === "placed").length,
    waitingCourier: orders.filter((order) =>
      order.status === "accepted" && !order.courier_id
    ).length,
    inDelivery: orders.filter((order) =>
      order.status === "assigned" || order.status === "picked_up"
    ).length,
    deliveredOrders: orders.filter((order) => order.status === "delivered").length,
    cancelledOrders: orders.filter((order) => order.status === "cancelled").length,
    approvedStores: stores.filter((store) => store.status === "approved").length,
    enabledApprovedBranches: branches.filter((branch) =>
      branch.status === "approved" && branch.is_open
    ).length,
    availableApprovedProducts: products.filter((product) =>
      product.status === "approved" && product.is_available
    ).length,
    approvedCouriers: couriers.filter((courier) => courier.is_approved).length,
    onlineCouriers: couriers.filter((courier) =>
      isFreshCourier(courier, nowMs, courierStaleAfterMs)
    ).length,
    pendingReviews:
      pendingStoreReviews + pendingBranchReviews + pendingProductReviews + pendingCourierReviews,
    codAwaitingRemittance: Number(codAwaitingRemittance.toFixed(2))
  };
}
