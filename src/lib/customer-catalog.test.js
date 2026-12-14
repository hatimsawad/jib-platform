import test from "node:test";
import assert from "node:assert/strict";
import {
  buildCustomerBrandDirectory,
  filterCustomerDirectory,
  filterCatalogProducts,
  getCatalogBrandNameForBranch,
  getCatalogDirectoryPricePresentation,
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
  assert.equal(result.amount, null);
  assert.equal(result.merchantConfirmed, false);
  assert.equal(result.label, "السعر غير معتمد للعرض");
});

test("public listing price is browseable as a reference without becoming an approved sale price", () => {
  const result = getCatalogDirectoryPricePresentation({
    jib_price_mad: "49.00",
    observed_price_mad: "49.00",
    price_source_status: "public_listing",
    is_orderable: false
  });
  assert.equal(result.amount, 49);
  assert.equal(result.merchantConfirmed, false);
  assert.equal(result.orderable, false);
  assert.equal(result.referenceOnly, true);
  assert.match(result.label, /مصدر عام/);
});

test("merchant-confirmed price is presented as confirmed", () => {
  const result = getCatalogPricePresentation({
    jib_price_mad: 55,
    price_source_status: "merchant_confirmed",
    owner_price_approved: true
  });
  assert.equal(result.amount, 55);
  assert.equal(result.merchantConfirmed, true);
  assert.equal(result.label, "سعر أكده التاجر واعتمده JIB");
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
    price_source_status: "not_public",
    owner_price_approved: true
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
  assert.equal(result.label, "السعر غير معتمد للعرض");
});

test("branch brand mapping keeps Marjane Market separate from Marjane Hyper", () => {
  assert.equal(getCatalogBrandNameForBranch("Marjane"), "Marjane Hyper");
  assert.equal(getCatalogBrandNameForBranch("Marjane Market"), "Marjane Market");
  assert.equal(getCatalogBrandNameForBranch("Yatout"), "Yatout Home");
  assert.equal(getCatalogBrandNameForBranch("PAUL"), "PAUL");
  assert.equal(getCatalogBrandNameForBranch("Bricoma - Hay Riad"), "Bricoma");
  assert.equal(getCatalogBrandNameForBranch("YOKA Sushi - Galeries Indigo"), "YOKA Sushi");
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

test("customer directory merges branches with their brand product records", () => {
  const stores = [
    { id: "brand-kfc", store_name: "KFC (Glovo Rabat)", listing_type: "brand_listing", category: "restaurant", city: "Rabat", coverage_status: "verified_listing", partnership_status: "authorized" },
    { id: "branch-kfc", store_name: "KFC - Arribat Center", listing_type: "branch_listing", category: "restaurant", city: "Rabat", area: "Arribat Center", coverage_status: "verified_listing", partnership_status: "authorized" },
    { id: "brand-paul", store_name: "PAUL", listing_type: "brand_listing", category: "bakery", city: "Rabat", coverage_status: "verified_listing", partnership_status: "authorized" }
  ];
  const products = [
    { import_store_id: "brand-kfc", product_name: "Bucket 8 pcs", category: "Chicken", jib_price_mad: 120 },
    { import_store_id: "brand-kfc", product_name: "Bucket 8 pcs", category: "Chicken", observed_price_mad: 119 },
    { import_store_id: "brand-kfc", product_name: "Zinger", category: "Burger", jib_price_mad: null }
  ];
  const result = buildCustomerBrandDirectory(stores, products);
  assert.equal(result.length, 2);
  const kfc = result.find(row => row.store_name === "KFC");
  assert.equal(kfc.product_count, 2);
  assert.equal(kfc.priced_count, 1);
  assert.equal(kfc.branch_count, 1);
  assert.equal(kfc.branch_areas[0], "Arribat Center");
  assert.deepEqual(kfc.source_store_ids, ["brand-kfc"]);
});

test("directory retains every approved brand even when it has no product rows", () => {
  const result = buildCustomerBrandDirectory([
    { id: "brand-empty", store_name: "New Store", listing_type: "brand_listing", category: "retail", city: "Rabat", coverage_status: "brand_list_only", partnership_status: "unverified" }
  ], []);
  assert.equal(result.length, 1);
  assert.equal(result[0].has_products, false);
  assert.equal(result[0].product_count, 0);
});

test("directory never merges Marjane Market with Marjane Hyper", () => {
  const result = buildCustomerBrandDirectory([
    { id: "m1", store_name: "Marjane Market", listing_type: "brand_listing", category: "grocery" },
    { id: "m2", store_name: "Marjane", listing_type: "branch_listing", category: "grocery", area: "Hay Riad" }
  ], []);
  assert.equal(result.length, 2);
});

test("directory search includes linked product names and branch areas", () => {
  const directory = buildCustomerBrandDirectory([
    { id: "brand-kfc", store_name: "KFC (Glovo Rabat)", listing_type: "brand_listing", category: "restaurant", city: "Rabat" },
    { id: "branch-kfc", store_name: "KFC - Arribat Center", listing_type: "branch_listing", category: "restaurant", city: "Rabat", area: "Arribat Center" }
  ], [
    { import_store_id: "brand-kfc", product_name: "Zinger Burger", category: "Burger", jib_price_mad: 55 }
  ]);
  assert.equal(filterCustomerDirectory(directory, { search: "zinger" }).length, 1);
  assert.equal(filterCustomerDirectory(directory, { search: "arribat" }).length, 1);
});


test("catalog product search matches names and categories without accent sensitivity", () => {
  const rows = [
    { id: "1", product_name: "Crème brûlée", category: "Dessert", jib_price_mad: 25, price_source_status: "public_listing" },
    { id: "2", product_name: "Zinger Burger", category: "Chicken", jib_price_mad: null, price_source_status: "not_public" },
    { id: "3", product_name: "Latte", category: "Coffee", jib_price_mad: 18, price_source_status: "public_listing" }
  ];
  assert.deepEqual(filterCatalogProducts(rows, { search: "creme brulee" }), [rows[0]]);
  assert.deepEqual(filterCatalogProducts(rows, { category: "Chicken" }), [rows[1]]);
  assert.deepEqual(filterCatalogProducts(rows, { pricedOnly: true }), []);
  assert.deepEqual(filterCatalogProducts(rows, { search: "burger", pricedOnly: true }), []);
});

test("customer brand directory keeps region orderability without hiding the brand", () => {
  const directory = buildCustomerBrandDirectory([
    { id: "brand-live", store_name: "KFC", listing_type: "brand_listing", category: "restaurant", is_orderable: true },
    { id: "brand-paused", store_name: "KFC", listing_type: "brand_listing", category: "restaurant", is_orderable: false }
  ], []);
  assert.equal(directory.length, 1);
  assert.equal(directory[0].is_orderable, true);
});

test("customer brand directory marks a paused-only brand as visible but not orderable", () => {
  const directory = buildCustomerBrandDirectory([
    { id: "brand-paused", store_name: "Marjane", listing_type: "brand_listing", category: "grocery", is_orderable: false }
  ], []);
  assert.equal(directory.length, 1);
  assert.equal(directory[0].is_orderable, false);
});


test("legacy customer directory schema keeps approved listings browseable and orderable", () => {
  const directory = buildCustomerBrandDirectory([
    { id: "brand-paul", store_name: "PAUL", listing_type: "brand_listing", category: "bakery" }
  ], [
    { import_store_id: "brand-paul", product_name: "Benoiton nordique", category: "Sandwich", image_url: "https://images.example.test/paul.jpg", jib_price_mad: 35, price_source_status: "public_listing" }
  ]);
  assert.equal(directory.length, 1);
  assert.equal(directory[0].is_orderable, true);
  assert.equal(directory[0].product_count, 1);
  assert.deepEqual(directory[0].source_store_ids, ["brand-paul"]);
});

test("known chain branch rows and branch-named source rows group under one canonical brand", async () => {
  const { getCatalogBrandKey, getCatalogDisplayName } = await import("./customer-catalog.js");
  assert.equal(getCatalogBrandKey(getCatalogDisplayName({ store_name: "McDonald's - Gare Rabat Agdal", listing_type: "brand_listing" })), getCatalogBrandKey("McDonald's"));
  assert.equal(getCatalogBrandKey(getCatalogBrandNameForBranch("KFC - Carrousel")), getCatalogBrandKey("KFC"));
  assert.equal(getCatalogBrandKey(getCatalogBrandNameForBranch("Burger King - Arribat Center")), getCatalogBrandKey("Burger King"));
  assert.equal(getCatalogBrandKey(getCatalogBrandNameForBranch("PAUL - Agdal")), getCatalogBrandKey("PAUL"));

  const directory = buildCustomerBrandDirectory([
    { id: "mcd-main", store_name: "McDonald's (Glovo Rabat)", listing_type: "brand_listing", category: "restaurant" },
    { id: "mcd-agdal", store_name: "McDonald's - Gare Rabat Agdal", listing_type: "brand_listing", category: "restaurant" },
    { id: "kfc-main", store_name: "KFC (Glovo Rabat)", listing_type: "brand_listing", category: "restaurant" },
    { id: "kfc-carrousel", store_name: "KFC - Carrousel", listing_type: "brand_listing", category: "restaurant" }
  ], [
    { import_store_id: "mcd-main", product_name: "Big Mac", category: "Burger", jib_price_mad: 45 },
    { import_store_id: "mcd-agdal", product_name: "McChicken", category: "Burger", jib_price_mad: 39 },
    { import_store_id: "kfc-main", product_name: "Zinger", category: "Burger", jib_price_mad: 42 },
    { import_store_id: "kfc-carrousel", product_name: "Twister", category: "Wrap", jib_price_mad: 38 }
  ]);
  assert.equal(directory.length, 2);
  const mcdonalds = directory.find(row => row.store_name === "McDonald's");
  const kfc = directory.find(row => row.store_name === "KFC");
  assert.equal(mcdonalds.product_count, 2);
  assert.equal(kfc.product_count, 2);
  assert.deepEqual(mcdonalds.source_store_ids.sort(), ["mcd-agdal", "mcd-main"]);
  assert.deepEqual(kfc.source_store_ids.sort(), ["kfc-carrousel", "kfc-main"]);
});
