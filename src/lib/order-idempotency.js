const STORAGE_KEY = "jib-order-request-v1";
const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

function normalizeOrderRequest(payload = {}) {
  return {
    user_id: String(payload.user_id || ""),
    branch_id: String(payload.branch_id || ""),
    delivery_address: String(payload.delivery_address || ""),
    customer_phone: String(payload.customer_phone || ""),
    customer_latitude: Number(payload.customer_latitude),
    customer_longitude: Number(payload.customer_longitude),
    expected_delivery_fee: Number(payload.expected_delivery_fee),
    items: (Array.isArray(payload.items) ? payload.items : []).map((item) => ({
      product_id: String(item.product_id || ""),
      quantity: Number(item.quantity),
      expected_price_mad: Number(item.expected_price_mad),
      option_ids: (Array.isArray(item.option_ids) ? item.option_ids : []).map(String).sort()
    }))
  };
}

// Store only a compact fingerprint, never the customer's address or phone number.
export function fingerprintOrderRequest(payload) {
  const serialized = JSON.stringify(normalizeOrderRequest(payload));
  let hash = 14695981039346656037n;
  for (let index = 0; index < serialized.length; index += 1) {
    hash ^= BigInt(serialized.charCodeAt(index));
    hash = BigInt.asUintN(64, hash * 1099511628211n);
  }
  return hash.toString(16).padStart(16, "0");
}

function createRequestId() {
  const cryptoApi = globalThis.crypto;
  if (cryptoApi?.randomUUID) return cryptoApi.randomUUID();
  const bytes = new Uint8Array(16);
  if (cryptoApi?.getRandomValues) cryptoApi.getRandomValues(bytes);
  else for (let index = 0; index < bytes.length; index += 1) bytes[index] = Math.floor(Math.random() * 256);
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  return `${hex.slice(0,8)}-${hex.slice(8,12)}-${hex.slice(12,16)}-${hex.slice(16,20)}-${hex.slice(20)}`;
}

export function getOrCreateOrderRequestId(storage, payload, createId = createRequestId) {
  const fingerprint = fingerprintOrderRequest(payload);
  try {
    const saved = JSON.parse(storage?.getItem(STORAGE_KEY) || "null");
    if (saved?.fingerprint === fingerprint && UUID_PATTERN.test(saved.request_id || "")) {
      return saved.request_id;
    }
  } catch {
    // Ignore corrupt or inaccessible browser storage and create a fresh request key.
  }

  const requestId = createId();
  try {
    storage?.setItem(STORAGE_KEY, JSON.stringify({ fingerprint, request_id: requestId }));
  } catch {
    // In-memory single-flight protection remains active if persistent storage is unavailable.
  }
  return requestId;
}

export function clearOrderRequestId(storage, requestId) {
  if (!storage || !UUID_PATTERN.test(String(requestId || ""))) return false;
  try {
    const saved = JSON.parse(storage.getItem(STORAGE_KEY) || "null");
    if (saved?.request_id !== requestId) return false;
    storage.removeItem(STORAGE_KEY);
    return true;
  } catch {
    return false;
  }
}
