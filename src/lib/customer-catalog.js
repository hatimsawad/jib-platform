const BRANCH_BRAND_ALIASES = {
  "Marjane": "Marjane Hyper",
  "Marjane Market": "Marjane Market",
  "Yatout": "Yatout Home"
};

export function getCatalogBrandNameForBranch(branchName) {
  const raw = String(branchName || "").trim();
  const baseName = raw.split(/\s+-\s+/)[0].trim();
  return BRANCH_BRAND_ALIASES[baseName] || baseName || raw;
}

export function getCatalogBrandKey(value) {
  const name = String(value || "")
    .trim()
    .replace(/\s+\((?:Glovo(?:\s+Rabat)?|Yassir(?:\s+Rabat)?)\)$/i, "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[’‘`]/g, "'")
    .replace(/\s+/g, " ")
    .toLocaleLowerCase("ar");
  const aliases = {
    "marjane": "marjane hyper",
    "yatout": "yatout home"
  };
  return aliases[name] || name;
}

export function groupCatalogBrandListings(records = [], productNamesByStore = {}) {
  const groups = new Map();
  for (const record of records || []) {
    if (record.listing_type !== "brand_listing") continue;
    const canonicalName = getCatalogBrandNameForBranch(record.store_name);
    const key = getCatalogBrandKey(canonicalName);
    if (!key) continue;
    const existing = groups.get(key);
    if (!existing) {
      groups.set(key, { ...record, store_name: canonicalName, source_record_count: 1 });
      continue;
    }
    const currentScore = (productNamesByStore[existing.id] || []).length;
    const candidateScore = (productNamesByStore[record.id] || []).length;
    const preferred = candidateScore > currentScore || (candidateScore === currentScore && String(record.store_name || "") === canonicalName)
      ? record
      : existing;
    groups.set(key, { ...preferred, store_name: canonicalName, source_record_count: existing.source_record_count + 1 });
  }
  return [...groups.values()].sort((a, b) => String(a.store_name || "").localeCompare(String(b.store_name || ""), "ar"));
}

export function getCatalogBrandSourceStores(store, catalogStores = []) {
  if (!store) return [];
  const rawName = String(store.store_name || "").trim();
  const isBranch = store.listing_type === "branch_listing";
  const baseName = isBranch ? getCatalogBrandNameForBranch(rawName) : rawName;
  const baseKey = getCatalogBrandKey(baseName);
  const fullKey = getCatalogBrandKey(rawName);
  return (catalogStores || [])
    .filter((candidate) => {
      if (candidate.listing_type !== "brand_listing") return false;
      const candidateRawKey = getCatalogBrandKey(candidate.store_name);
      const candidateBaseKey = getCatalogBrandKey(getCatalogBrandNameForBranch(candidate.store_name));
      if (isBranch) return candidateRawKey === baseKey || candidateBaseKey === baseKey || candidateRawKey === fullKey;
      return candidateRawKey === fullKey || candidateBaseKey === baseKey;
    })
    .sort((a, b) => {
      if (!isBranch) return 0;
      const aExact = getCatalogBrandKey(a.store_name) === fullKey ? 1 : 0;
      const bExact = getCatalogBrandKey(b.store_name) === fullKey ? 1 : 0;
      return bExact - aExact;
    });
}

export function getCatalogStoreProductCount(store, catalogStores = [], productNamesByStore = {}) {
  const sourceStores = getCatalogBrandSourceStores(store, catalogStores);
  const names = new Set();
  for (const source of sourceStores) {
    for (const name of productNamesByStore[source.id] || []) {
      const normalized = String(name || "").trim().normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("ar");
      if (normalized) names.add(normalized);
    }
  }
  return names.size;
}

export function getCatalogStoreCoverageLabel(coverageStatus) {
  if (coverageStatus === "verified_listing") {
    return "مدرج في قائمة عامة محلية؛ بيانات الفرع الفعلي لم تُربط بعد";
  }
  return "اسم علامة تجارية؛ وجود فرع محلي غير مثبت في سجل JIB";
}

export function getCatalogPricePresentation(product = {}) {
  const sourceStatus = product.price_source_status;
  const ownerApprovedPrice = sourceStatus === "not_public" && product.jib_price_mad !== null && product.jib_price_mad !== undefined;
  const rawPrice = sourceStatus === "merchant_confirmed" || ownerApprovedPrice
    ? product.jib_price_mad
    : sourceStatus === "public_listing"
      ? (product.jib_price_mad ?? product.observed_price_mad)
      : null;
  const parsedPrice = rawPrice === null || rawPrice === undefined || rawPrice === ""
    ? null
    : Number(rawPrice);
  const amount = Number.isFinite(parsedPrice) && parsedPrice >= 0 ? parsedPrice : null;
  const merchantConfirmed = amount !== null && sourceStatus === "merchant_confirmed";

  return {
    amount,
    merchantConfirmed,
    label: merchantConfirmed
      ? "سعر مؤكد من التاجر"
      : amount === null
        ? "السعر غير متوفر"
        : ownerApprovedPrice
          ? "سعر مرجعي اعتمده JIB؛ لم يؤكده التاجر"
          : "سعر مرجعي علني غير مؤكد"
  };
}


export function filterCustomerDirectory(records, { category = "all", search = "" } = {}) {
  const normalize = (value) => String(value || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLocaleLowerCase("ar");
  const term = normalize(search).trim();
  return (records || []).filter((record) => {
    const categoryMatches = !category || category === "all" || record.category === category;
    if (!categoryMatches) return false;
    if (!term) return true;
    const searchable = [record.store_name, record.name, record.city, record.area, record.category]
      .map(normalize)
      .join(" ");
    return searchable.includes(term);
  });
}
