import test from "node:test";
import assert from "node:assert/strict";
import { restoreCart } from "./cart-storage.js";

test("restores a valid cart and recalculates option totals from saved choices", () => {
  const restored = restoreCart(JSON.stringify([{
    id: "product-1",
    store_id: "store-1",
    name: "Burger",
    price_mad: "45",
    quantity: 2,
    selected_options: [
      { id: "option-1", name: "Cheese", price_delta_mad: "4" },
      { id: "option-2", name: "Double sauce", price_delta_mad: 2.5 }
    ]
  }]));
  assert.equal(restored.length, 1);
  assert.equal(restored[0].price_mad, 45);
  assert.equal(restored[0].customization_total_mad, 6.5);
  assert.equal(restored[0].cart_key, "product-1:option-1,option-2");
});

test("returns an empty cart for malformed or non-array storage", () => {
  assert.deepEqual(restoreCart(null), []);
  assert.deepEqual(restoreCart("{invalid"), []);
  assert.deepEqual(restoreCart(JSON.stringify({ product: "not-an-array" })), []);
  assert.deepEqual(restoreCart("x".repeat(250_001)), []);
});

test("drops invalid products and unsafe quantities", () => {
  const restored = restoreCart(JSON.stringify([
    { id: "missing-name", store_id: "store-1", price_mad: 12, quantity: 1 },
    { id: "bad-price", store_id: "store-1", name: "Bad", price_mad: -1, quantity: 1 },
    { id: "bad-quantity", store_id: "store-1", name: "Bad", price_mad: 12, quantity: 0 },
    { id: "good", store_id: "store-1", name: "Good", price_mad: 12, quantity: 1 }
  ]));
  assert.deepEqual(restored.map((line) => line.id), ["good"]);
});

test("does not mix products from different stores in one restored cart", () => {
  const restored = restoreCart(JSON.stringify([
    { id: "p1", store_id: "store-1", name: "A", price_mad: 10, quantity: 1 },
    { id: "p2", store_id: "store-2", name: "B", price_mad: 20, quantity: 1 },
    { id: "p3", store_id: "store-1", name: "C", price_mad: 30, quantity: 1 }
  ]));
  assert.deepEqual(restored.map((line) => line.id), ["p1", "p3"]);
  assert.ok(restored.every((line) => line.store_id === "store-1"));
});

test("removes duplicate and malformed options before computing customization totals", () => {
  const restored = restoreCart(JSON.stringify([{
    id: "p1",
    store_id: "store-1",
    name: "Meal",
    price_mad: 50,
    quantity: 1,
    selected_options: [
      { id: "a", name: "Extra", price_delta_mad: 5 },
      { id: "a", name: "Extra duplicate", price_delta_mad: 5 },
      { id: "b", name: "No charge", price_delta_mad: 0 },
      { id: "c", name: "Bad", price_delta_mad: -2 }
    ]
  }]));
  assert.deepEqual(restored[0].option_ids, ["a", "b"]);
  assert.equal(restored[0].customization_total_mad, 5);
  assert.equal(restored[0].selected_options.length, 2);
});

test("limits the number of restored cart lines and quantity values", () => {
  const many = Array.from({ length: 60 }, (_, index) => ({
    id: "p-" + index, store_id: "store-1", name: "Item " + index,
    price_mad: 1, quantity: 50
  }));
  const restored = restoreCart(JSON.stringify(many));
  assert.equal(restored.length, 50);
  assert.ok(restored.every((line) => line.quantity === 50));
});

test("3000 deterministic cart records are restored without crossing store boundaries", () => {
  for (let scenario = 0; scenario < 3000; scenario += 1) {
    const store = "store-" + (scenario % 7);
    const lines = Array.from({ length: 1 + (scenario % 6) }, (_, index) => ({
      id: "p-" + scenario + "-" + index,
      store_id: index === 0 ? store : (scenario + index) % 2 === 0 ? store : "other-" + index,
      name: "Item " + index,
      price_mad: 1 + ((scenario + index) % 100),
      quantity: 1 + ((scenario + index) % 50),
      selected_options: [{ id: "o-" + index, name: "Option", price_delta_mad: index / 2 }]
    }));
    const restored = restoreCart(JSON.stringify(lines));
    assert.ok(restored.length <= 50, "line limit in scenario " + scenario);
    assert.ok(restored.every((line) => line.store_id === store), "store isolation in scenario " + scenario);
    assert.ok(restored.every((line) => Number.isFinite(line.customization_total_mad)), "finite option total in scenario " + scenario);
  }
});

test("restores a valid catalog cart with normalized price and quantity", async () => {
  const { restoreCatalogCart } = await import("./cart-storage.js");
  const restored = restoreCatalogCart(JSON.stringify([{
    id: "catalog-product-1", catalog_store_id: "brand-1",
    product_name: "Latte", store_label: "Cafe", price_mad: "18.5", quantity: 2
  }]));
  assert.equal(restored.length, 1);
  assert.equal(restored[0].price_mad, 18.5);
  assert.equal(restored[0].quantity, 2);
});

test("catalog cart rejects malformed, unsafe and unpriced lines", async () => {
  const { restoreCatalogCart } = await import("./cart-storage.js");
  assert.deepEqual(restoreCatalogCart("{bad"), []);
  assert.deepEqual(restoreCatalogCart(JSON.stringify([
    { id: "no-store", product_name: "A", store_label: "X", price_mad: 10, quantity: 1 },
    { id: "no-price", catalog_store_id: "b", product_name: "B", store_label: "X", price_mad: 0, quantity: 1 }
  ])), []);
});

test("catalog cart never mixes brands and limits restored quantities", async () => {
  const { restoreCatalogCart } = await import("./cart-storage.js");
  const restored = restoreCatalogCart(JSON.stringify([
    { id: "a", catalog_store_id: "brand-1", product_name: "A", store_label: "Cafe", price_mad: 10, quantity: 50 },
    { id: "b", catalog_store_id: "brand-2", product_name: "B", store_label: "Shop", price_mad: 20, quantity: 1 },
    { id: "c", catalog_store_id: "brand-1", product_name: "C", store_label: "Cafe", price_mad: 30, quantity: 1 }
  ]));
  assert.deepEqual(restored.map(line => line.id), ["a", "c"]);
  assert.ok(restored.every(line => line.catalog_store_id === "brand-1"));
});

test("catalog cart quantity changes are bounded and remove zero-quantity lines", async () => {
  const { updateCatalogCartQuantity } = await import("./cart-storage.js");
  const cart = [{ id: "p1", quantity: 49 }, { id: "p2", quantity: 1 }];
  assert.equal(updateCatalogCartQuantity(cart, "p1", 1)[0].quantity, 50);
  assert.equal(updateCatalogCartQuantity(cart, "p1", 5)[0].quantity, 50);
  assert.deepEqual(updateCatalogCartQuantity(cart, "p2", -1), [{ id: "p1", quantity: 49 }]);
  assert.deepEqual(updateCatalogCartQuantity(cart, "p1", 0), cart);
  assert.deepEqual(updateCatalogCartQuantity(null, "p1", 1), []);
});
