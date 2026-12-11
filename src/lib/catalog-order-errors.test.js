import test from "node:test";
import assert from "node:assert/strict";
import { isCatalogOrderSchemaMismatch } from "./catalog-order-errors.js";

test("detects the missing GPS-aware JIB catalog order RPC", () => {
  assert.equal(isCatalogOrderSchemaMismatch({
    code: "PGRST202",
    message: "Could not find the function public.create_catalog_order(p_customer_latitude, p_customer_longitude) in the schema cache"
  }), true);
});

test("detects a PostgreSQL missing-function error for catalog orders", () => {
  assert.equal(isCatalogOrderSchemaMismatch({
    code: "42883",
    message: "function public.create_catalog_order does not exist"
  }), true);
});

test("does not classify unrelated order errors as a schema mismatch", () => {
  assert.equal(isCatalogOrderSchemaMismatch({
    code: "AUTH_REQUIRED",
    message: "You must sign in before creating an order"
  }), false);
});
