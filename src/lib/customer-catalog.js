const BRANCH_BRAND_ALIASES = {
  "Marjane": "Marjane Hyper",
  "Marjane Market": "Marjane Market",
  "Yatout": "Yatout Home"
};

export function getCatalogBrandNameForBranch(branchName) {
  const name = String(branchName || "").trim();
  return BRANCH_BRAND_ALIASES[name] || name;
}

export function getCatalogBrandKey(value) {
  const name = String(value || "")
    .trim()
    .replace(/\\s+\\((?:Glovo(?:\\s+Rabat)?|Yassir(?:\\s+Rabat)?)\\)$/i, "")
    .normalize("NFD")
    .replace(/\\p{M}/gu, "")
    .replace(/[’‘`]/g, "'")
    .replace(/\\s+/g, " ")
    .toLocaleLowerCase("ar");
  const aliases = {
    "marjane": "marjane hyper",
    "yatout": "yatout home"
  };
  return aliases[name] || name;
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
