import test from "node:test";
import assert from "node:assert/strict";
import {
  filterCustomerDirectory,
  getCatalogBrandNameForBranch,
  getCatalogBrandSourceStores,\n  groupCatalogBrandListings,
  getCatalogStoreProductCount,
  getCatalogPricePresentation,
  getCatalogStoreCoverageLabel
} from "./customer-catalog.js";

test("public local listings are not described as fully verified delivery branches", () => {
  assert.match(getCatalogStoreCoverageLabel("verified_listing"), /بيانات الفرع الفعلي لم تُربط/);
});

test("brand-only records are not described as confirmed Rabat branches", () => {
  assert.match(getCatalogStoreCoverageLabel("brand_list_only"), /وجود فرع محلي غير مثبت/);
});

test("public listing price is clearly marked as unconfirmed", () => {
  const result = getCatalogPricePresentation({
    jib_price_mad: "49.00",
    observed_price_mad: "49.00",
    price_source_status: "public_listing"
  });
  assert.equal(result.amount, 49);
  assert.equal(result.merchantConfirmed, false);
  assert.equal(result.label, "سعر مرجعي علني غير مؤكد");
});

test("merchant-confirmed price is presented as confirmed", () => {
  const result = getCatalogPricePresentation({
    jib_price_mad: 55,
    price_source_status: "merchant_confirmed"
  });
  assert.equal(result.amount, 55);
  assert.equal(result.merchantConfirmed, true);
  assert.equal(result.label, "سعر مؤكد من التاجر");
});

test("missing and invalid prices never become zero-value prices", () => {
  assert.equal(getCatalogPricePresentation({ jib_price_mad: null }).amount, null);
  assert.equal(getCatalogPricePresentation({ jib_price_mad: "not-a-price" }).amount, null);
  assert.equal(getCatalogPricePresentation({ jib_price_mad: -10 }).amount, null);
});

test("owner-approved JIB reference prices are visible without claiming merchant confirmation", () => {
  const result = getCatalogPricePresentation({
    jib_price_mad: "12.00",
    observed_price_mad: null,
    price_source_status: "not_public"
  });
  assert.equal(result.amount, 12);
  assert.equal(result.merchantConfirmed, false);
  assert.equal(result.label, "سعر مرجعي اعتمده JIB؛ لم يؤكده التاجر");
});

test("products with no price remain unavailable for priced display", () => {
  const result = getCatalogPricePresentation({
    jib_price_mad: null,
    observed_price_mad: null,
    price_source_status: "not_public"
  });
  assert.equal(result.amount, null);
  assert.equal(result.label, "السعر غير متوفر");
});

test("branch brand mapping keeps Marjane Market separate from Marjane Hyper", () => {
  assert.equal(getCatalogBrandNameForBranch("Marjane"), "Marjane Hyper");
  assert.equal(getCatalogBrandNameForBranch("Marjane Market"), "Marjane Market");
  assert.equal(getCatalogBrandNameForBranch("Yatout"), "Yatout Home");
  assert.equal(getCatalogBrandNameForBranch("PAUL"), "PAUL");
});


test("customer directory search filters store names and locations", () => {
  const rows = [
    { store_name: "McDonald's El Menzeh", category: "restaurant", city: "Rabat" },
    { store_name: "Marjane Market Hay Riad", category: "grocery", city: "Rabat" }
  ];
  assert.deepEqual(filterCustomerDirectory(rows, { search: "menzeh" }), [rows[0]]);
  assert.deepEqual(filterCustomerDirectory(rows, { search: "hay riad" }), [rows[1]]);
});

test("customer directory category chips filter both operational and imported listings", () => {
  const rows = [
    { store_name: "Cafe A", category: "cafe" },
    { store_name: "Shop B", category: "retail" }
  ];
  assert.deepEqual(filterCustomerDirectory(rows, { category: "cafe" }), [rows[0]]);
  assert.deepEqual(filterCustomerDirectory(rows, { category: "all" }), rows);
});

test("customer directory search is accent-insensitive and combines with category", () => {
  const rows = [
    { store_name: "Pâtisserie Cyril", category: "bakery", city: "Rabat" },
    { store_name: "Pâtisserie Other", category: "restaurant", city: "Rabat" }
  ];
  assert.deepEqual(filterCustomerDirectory(rows, { category: "bakery", search: "patisserie cyril" }), [rows[0]]);
  assert.deepEqual(filterCustomerDirectory(rows, { category: "cafe", search: "patisserie" }), []);
});

test("brand matching strips imported source suffixes and normalizes aliases", async () => {
  const { getCatalogBrandKey } = await import("./customer-catalog.js");
  assert.equal(getCatalogBrandKey("KFC (Glovo Rabat)"), getCatalogBrandKey("KFC"));
  assert.equal(getCatalogBrandKey("Tacos Avenue (Glovo Rabat)"), getCatalogBrandKey("Tacos Avenue"));
  assert.equal(getCatalogBrandKey("McDonald's (Glovo Rabat)"), getCatalogBrandKey("McDonald's"));
  assert.equal(getCatalogBrandKey("Marjane"), getCatalogBrandKey("Marjane Hyper"));
  assert.equal(getCatalogBrandKey("Yatout"), getCatalogBrandKey("Yatout Home"));
});

test("brand matching keeps distinct grocery brands separate", async () => {
  const { getCatalogBrandKey } = await import("./customer-catalog.js");
  assert.notEqual(getCatalogBrandKey("Marjane Market"), getCatalogBrandKey("Marjane Hyper"));
});

test("branch names resolve their base brand while preserving branch-specific product sources", () => {
  const stores = [
    { id: "kfc-glovo", store_name: "KFC (Glovo Rabat)", listing_type: "brand_listing" },
    { id: "kfc-carrousel", store_name: "KFC - Carrousel", listing_type: "brand_listing" },
    { id: "bk-glovo", store_name: "Burger King (Glovo Rabat)", listing_type: "brand_listing" },
    { id: "mcd", store_name: "McDonald's", listing_type: "brand_listing" }
  ];
  const kfcBranch = { store_name: "KFC - Carrousel", listing_type: "branch_listing" };
  assert.deepEqual(getCatalogBrandSourceStores(kfcBranch, stores).map(row => row.id).sort(), ["kfc-carrousel", "kfc-glovo"]);
  const bkBranch = { store_name: "Burger King - Arribat Center", listing_type: "branch_listing" };
  assert.deepEqual(getCatalogBrandSourceStores(bkBranch, stores).map(row => row.id), ["bk-glovo"]);
});

test("branch product count aggregates unique products across source records", () => {
  const stores = [
    { id: "one", store_name: "KFC (Glovo Rabat)", listing_type: "brand_listing" },
    { id: "two", store_name: "KFC - Carrousel", listing_type: "brand_listing" }
  ];
  const branch = { store_name: "KFC - Carrousel", listing_type: "branch_listing" };
  const names = { one: ["Zinger", "Fries"], two: ["Fries", "Twister"] };
  assert.equal(getCatalogStoreProductCount(branch, stores, names), 3);
});

test("brand directory groups duplicate import sources into one canonical brand", () => {
  const rows = [
    { id: "mcd-glovo", store_name: "McDonald's (Glovo Rabat)", listing_type: "brand_listing" },
    { id: "mcd-branch", store_name: "McDonald's - Gare Rabat Agdal", listing_type: "brand_listing" },
    { id: "marjane-market", store_name: "Marjane Market", listing_type: "brand_listing" },
    { id: "marjane-hyper", store_name: "Marjane Hyper", listing_type: "brand_listing" }
  ];
  const grouped = groupCatalogBrandListings(rows, { "mcd-glovo": ["Big Mac"], "mcd-branch": ["McChicken", "Fries"] });
  assert.equal(grouped.length, 3);
  const mcd = grouped.find(row => row.store_name === "McDonald's");
  assert.equal(mcd.source_record_count, 2);
  assert.equal(mcd.id, "mcd-branch");
  assert.notEqual(grouped.find(row => row.store_name === "Marjane Market").id, grouped.find(row => row.store_name === "Marjane Hyper").id);
});
