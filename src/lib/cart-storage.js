const MAX_CART_LINES = 50;
const MAX_OPTIONS_PER_LINE = 40;

function isSafeText(value, maxLength = 500) {
  return typeof value === "string" && value.length > 0 && value.length <= maxLength;
}

export function restoreCart(rawValue) {
  if (typeof rawValue !== "string" || rawValue.length > 250_000) return [];
  let parsed;
  try {
    parsed = JSON.parse(rawValue);
  } catch {
    return [];
  }
  if (!Array.isArray(parsed)) return [];

  const normalized = parsed.flatMap((line) => {
    if (!line || typeof line !== "object") return [];
    if (!isSafeText(line.id, 100) || !isSafeText(line.store_id, 100) ||
        !isSafeText(line.name, 120)) return [];

    const price = Number(line.price_mad);
    const quantity = Number(line.quantity);
    if (!Number.isFinite(price) || price <= 0 || price > 1_000_000 ||
        !Number.isInteger(quantity) || quantity < 1 || quantity > 50) return [];

    const rawOptions = Array.isArray(line.selected_options) ? line.selected_options : [];
    const optionMap = new Map();
    for (const option of rawOptions.slice(0, MAX_OPTIONS_PER_LINE)) {
      if (!option || typeof option !== "object" ||
          !isSafeText(option.id, 100) || !isSafeText(option.name, 100) ||
          optionMap.has(option.id)) continue;
      const delta = Number(option.price_delta_mad || 0);
      if (!Number.isFinite(delta) || delta < 0 || delta > 1_000_000) continue;
      optionMap.set(option.id, { id: option.id, name: option.name, price_delta_mad: delta });
    }
    const selectedOptions = [...optionMap.values()];
    const optionIds = selectedOptions.map((option) => option.id).sort();
    const customizationTotal = selectedOptions
      .reduce((sum, option) => sum + option.price_delta_mad, 0);

    return [{
      id: line.id,
      store_id: line.store_id,
      name: line.name,
      description: isSafeText(line.description, 1000) ? line.description : "",
      category: isSafeText(line.category, 100) ? line.category : "",
      image_url: typeof line.image_url === "string" && line.image_url.length <= 2048
        ? line.image_url : null,
      price_mad: price,
      quantity,
      option_ids: optionIds,
      selected_options: selectedOptions,
      customization_total_mad: Number(customizationTotal.toFixed(2)),
      cart_key: line.id + ":" + optionIds.join(",")
    }];
  });

  const firstStoreId = normalized[0]?.store_id;
  if (!firstStoreId) return [];
  return normalized
    .filter((line) => line.store_id === firstStoreId)
    .slice(0, MAX_CART_LINES);
}

export function restoreCatalogCart(rawValue) {
  if (typeof rawValue !== "string" || rawValue.length > 250_000) return [];
  let parsed;
  try { parsed = JSON.parse(rawValue); } catch { return []; }
  if (!Array.isArray(parsed)) return [];
  const normalized = parsed.flatMap((line) => {
    if (!line || typeof line !== "object" ||
        !isSafeText(line.id, 100) ||
        !isSafeText(line.catalog_store_id, 100) ||
        !isSafeText(line.product_name, 160) ||
        !isSafeText(line.store_label, 160)) return [];
    const price = Number(line.price_mad);
    const quantity = Number(line.quantity);
    if (!Number.isFinite(price) || price <= 0 || price > 1_000_000 ||
        !Number.isInteger(quantity) || quantity < 1 || quantity > 50) return [];
    return [{
      id: line.id,
      catalog_store_id: line.catalog_store_id,
      product_name: line.product_name,
      category: isSafeText(line.category, 100) ? line.category : "",
      store_label: line.store_label,
      price_mad: price,
      quantity
    }];
  });
  const firstStoreId = normalized[0]?.catalog_store_id;
  if (!firstStoreId) return [];
  return normalized.filter(line => line.catalog_store_id === firstStoreId).slice(0, MAX_CART_LINES);
}

export function updateCatalogCartQuantity(cart, productId, delta) {
  if (!Array.isArray(cart) || typeof productId !== "string" ||
      !Number.isInteger(delta) || delta === 0) return Array.isArray(cart) ? cart : [];
  return cart.flatMap((line) => {
    if (line?.id !== productId) return [line];
    const quantity = Math.max(0, Math.min(50, Number(line.quantity || 0) + delta));
    return quantity > 0 ? [{ ...line, quantity }] : [];
  });
}
