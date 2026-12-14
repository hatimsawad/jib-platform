const BRANCH_BRAND_ALIASES = {
  "Marjane": "Marjane Hyper",
  "Marjane Market": "Marjane Market",
  "Yatout": "Yatout Home",
  "McDonald's": "McDonald's",
  "McDonalds": "McDonald's",
  "KFC": "KFC",
  "PAUL": "PAUL",
  "Paul": "PAUL",
  "Burger King": "Burger King",
  "Tacos Avenue": "Tacos Avenue"
};

const CHAIN_PREFIXES = [
  "McDonald's", "McDonalds", "KFC", "PAUL", "Paul",
  "Burger King", "Tacos Avenue"
];

function stripKnownBranchSuffix(value) {
  const raw = String(value || "").trim();
  const normalized = raw.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("en");
  for (const prefix of CHAIN_PREFIXES) {
    const normalizedPrefix = prefix.normalize("NFD").replace(/\p{M}/gu, "").toLocaleLowerCase("en");
    if (normalized.startsWith(normalizedPrefix + " - ") ||
        normalized.startsWith(normalizedPrefix + " – ") ||
        normalized.startsWith(normalizedPrefix + " — ")) {
      return BRANCH_BRAND_ALIASES[prefix] || prefix;
    }
  }
  return raw;
}

export function getCatalogBrandNameForBranch(branchName) {
  const name = String(branchName || "").trim();
  const canonical = stripKnownBranchSuffix(name);
  if (canonical !== name) return BRANCH_BRAND_ALIASES[name] || BRANCH_BRAND_ALIASES[canonical] || canonical;

  // Imported branch names are not all part of a known franchise list. Treat a spaced
  // dash suffix as a branch label so products can be found under the matching brand row.
  const genericBrandName = name.split(/\s+(?:-|–|—)\s+/, 2)[0]?.trim() || name;
  return BRANCH_BRAND_ALIASES[name] || BRANCH_BRAND_ALIASES[genericBrandName] || genericBrandName;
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

export function getCatalogDisplayName(record = {}) {
  const raw = String(record.store_name || "").trim();
  const base = record.listing_type === "branch_listing"
    ? getCatalogBrandNameForBranch(raw)
    : stripKnownBranchSuffix(raw);
  return base.replace(/\s+\((?:Glovo(?:\s+Rabat)?|Yassir(?:\s+Rabat)?)\)$/i, "").trim() || raw;
}

export function buildCustomerBrandDirectory(stores = [], products = []) {
  const groups = new Map();
  const storeGroupKeys = new Map();
  const normalizeText = (value) => String(value || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .trim()
    .toLocaleLowerCase("ar");

  for (const store of stores || []) {
    const displayName = getCatalogDisplayName(store);
    const key = getCatalogBrandKey(
      store.listing_type === "branch_listing"
        ? getCatalogBrandNameForBranch(displayName)
        : displayName
    );
    if (!key) continue;

    let group = groups.get(key);
    if (!group) {
      group = {
        id: "catalog-brand-" + key,
        brand_key: key,
        store_name: displayName,
        category: store.category || "other",
        city: store.city || "Rabat",
        coverage_status: store.coverage_status || "brand_list_only",
        partnership_status: store.partnership_status || "unverified",
        is_orderable: store.is_orderable !== false,
        listing_type: "brand_listing",
        source_store_ids: [],
        branch_names: [],
        branch_areas: [],
        product_count: 0,
        priced_count: 0,
        _has_brand_record: false
      };
      groups.set(key, group);
    }

    if (store.listing_type === "brand_listing") {
      group.is_orderable = group.is_orderable || store.is_orderable === true;
      group.source_store_ids.push(store.id);
      if (!group._has_brand_record || displayName.length < group.store_name.length || !group.store_name) {
        group.store_name = displayName;
      }
      group._has_brand_record = true;
      if (!group.category && store.category) group.category = store.category;
      if (store.city) group.city = store.city;
      if (store.coverage_status === "verified_listing") group.coverage_status = "verified_listing";
      if (store.partnership_status === "authorized") group.partnership_status = "authorized";
      else if (store.partnership_status === "unverified" && group.partnership_status !== "authorized") {
        group.partnership_status = "unverified";
      }
    } else {
      group.branch_names.push(String(store.store_name || displayName).trim());
      if (store.area) group.branch_areas.push(String(store.area).trim());
      if (store.city) group.city = store.city;
      if (store.category && (!group.category || group.category === "other")) group.category = store.category;
      if (store.coverage_status === "verified_listing") group.coverage_status = "verified_listing";
    }
    storeGroupKeys.set(store.id, key);
  }

  for (const product of products || []) {
    const key = storeGroupKeys.get(product.import_store_id);
    if (!key) continue;
    const group = groups.get(key);
    const productKey = normalizeText(product.product_name) + "|" + normalizeText(product.category);
    if (!productKey || productKey === "|") continue;
    if (!group._products) group._products = new Map();
    const existing = group._products.get(productKey) || { priced: false, name: String(product.product_name || "").trim() };
    const hasPrice = [product.jib_price_mad, product.observed_price_mad]
      .some((value) => value !== null && value !== undefined && value !== "" && Number.isFinite(Number(value)) && Number(value) > 0);
    existing.priced = existing.priced || hasPrice;
    group._products.set(productKey, existing);
  }

  return [...groups.values()].map((group) => {
    const uniqueAreas = [...new Set(group.branch_areas.filter(Boolean))];
    const productsMap = group._products || new Map();
    const productRows = [...productsMap.values()];
    const productNames = [...new Set(productRows.map((row) => row.name).filter(Boolean))];
    const sourceIds = [...new Set(group.source_store_ids)];
    const branchNames = [...new Set(group.branch_names)];
    return {
      ...group,
      _has_brand_record: undefined,
      source_store_ids: sourceIds,
      branch_names: branchNames,
      branch_areas: uniqueAreas,
      branch_count: branchNames.length,
      product_count: productsMap.size,
      product_names: productNames,
      priced_count: productRows.filter((row) => row.priced).length,
      has_products: productsMap.size > 0
    };
  }).sort((a, b) =>
    Number(b.has_products) - Number(a.has_products) ||
    b.product_count - a.product_count ||
    a.store_name.localeCompare(b.store_name, "ar")
  );
}

export function getCatalogStoreCoverageLabel(coverageStatus) {
  if (coverageStatus === "verified_listing") {
    return "مدرج في قائمة عامة محلية؛ بيانات الفرع الفعلي لم تُربط بعد";
  }
  return "اسم علامة تجارية؛ وجود فرع محلي غير مثبت في سجل JIB";
}

export function getCatalogPricePresentation(product = {}) {
  const sourceStatus = product.price_source_status;
  const ownerApproved = product.owner_price_approved === true ||
    Boolean(product.owner_price_approved_at && product.owner_price_approved_by);
  const approvedPrice = product.owner_approved_unit_price_mad ??
    (ownerApproved ? product.jib_price_mad : null);
  const parsedPrice = approvedPrice === null || approvedPrice === undefined || approvedPrice === ""
    ? null
    : Number(approvedPrice);
  const amount = ownerApproved && Number.isFinite(parsedPrice) && parsedPrice > 0
    ? parsedPrice
    : null;
  const merchantConfirmed = amount !== null && sourceStatus === "merchant_confirmed";

  return {
    amount,
    merchantConfirmed,
    label: merchantConfirmed
      ? "سعر أكده التاجر واعتمده JIB"
      : amount === null
        ? "السعر غير معتمد للعرض"
        : "سعر مرجعي اعتمده JIB؛ لم يؤكده التاجر"
  };
}

export function getCatalogDirectoryPricePresentation(product = {}) {
  const approved = getCatalogPricePresentation(product);
  if (approved.amount !== null) return approved;

  const referenceValue = product.jib_price_mad ?? product.observed_price_mad;
  const referenceAmount = referenceValue === null || referenceValue === undefined || referenceValue === ""
    ? null
    : Number(referenceValue);
  if (product.price_source_status !== "public_listing" ||
      !Number.isFinite(referenceAmount) || referenceAmount <= 0) {
    return approved;
  }

  return {
    amount: referenceAmount,
    merchantConfirmed: false,
    orderable: false,
    referenceOnly: true,
    label: "سعر منشور في مصدر عام؛ قد يتغير لدى الفرع"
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
    const searchable = [record.store_name, record.name, record.city, record.area, record.category, ...(record.branch_areas || []), ...(record.product_names || [])]
      .map(normalize)
      .join(" ");
    return searchable.includes(term);
  });
}


export function filterCatalogProducts(products = [], { search = "", category = "all", pricedOnly = false } = {}) {
  const normalize = (value) => String(value || "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .replace(/[’‘`]/g, "'")
    .replace(/\s+/g, " ")
    .trim()
    .toLocaleLowerCase("ar");
  const term = normalize(search);
  return (products || []).filter((product) => {
    if (category !== "all" && product.category !== category) return false;
    if (pricedOnly && getCatalogPricePresentation(product).amount === null) return false;
    if (!term) return true;
    return [product.product_name, product.category, product.description]
      .map(normalize)
      .some((value) => value.includes(term));
  });
}
