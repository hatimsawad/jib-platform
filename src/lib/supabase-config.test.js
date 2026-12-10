import test from "node:test";
import assert from "node:assert/strict";
import { getSupabaseBrowserConfigStatus } from "./supabase-config.js";

test("accepts a Supabase publishable key for browser use", () => {
  assert.equal(getSupabaseBrowserConfigStatus("https://example.supabase.co", "sb_publishable_example"), "ready");
});

test("rejects a secret or service-role key for browser use", () => {
  assert.equal(getSupabaseBrowserConfigStatus("https://example.supabase.co", "sb_secret_example"), "invalid-publishable-key");
  assert.equal(getSupabaseBrowserConfigStatus("https://example.supabase.co", "service_role_example"), "invalid-publishable-key");
});

test("reports missing Supabase configuration", () => {
  assert.equal(getSupabaseBrowserConfigStatus("", "sb_publishable_example"), "missing");
  assert.equal(getSupabaseBrowserConfigStatus("https://example.supabase.co", ""), "missing");
});
