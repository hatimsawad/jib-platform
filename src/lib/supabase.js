import { createClient } from "@supabase/supabase-js";
import { getSupabaseBrowserConfigStatus } from "./supabase-config.js";

const url = import.meta.env.VITE_SUPABASE_URL?.trim();
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();

export const isReadOnlyPreview =
  import.meta.env.VITE_JIB_PREVIEW_READ_ONLY === "true" &&
  import.meta.env.PROD;

const READ_ONLY_PREVIEW_RPCS = new Set([
  "admin_list_audit_events",
  "courier_wallet_summary",
  "get_customer_order_live_locations",
  "get_delivery_quote"
]);

function previewReadOnlyResponse() {
  return new Response(JSON.stringify({
    code: "PREVIEW_READ_ONLY",
    message: "This JIB preview is connected in read-only mode. Writes are disabled until an isolated test database is approved."
  }), {
    status: 403,
    statusText: "Preview is read-only",
    headers: { "Content-Type": "application/json; charset=utf-8" }
  });
}

// Safety guard for the SSO-protected Preview build. Production does not use this
// fetch wrapper. Database RLS remains the real security boundary; this guard
// prevents normal Preview UI flows from mutating the live project.
async function previewFetch(input, init = {}) {
  const rawUrl = typeof input === "string" ? input : String(input?.url || input);
  const requestUrl = new URL(rawUrl, url);
  const method = String(init?.method || input?.method || "GET").toUpperCase();
  const path = requestUrl.pathname;

  if (["GET", "HEAD", "OPTIONS"].includes(method)) {
    return globalThis.fetch(input, init);
  }

  if (path === "/auth/v1/token" && method === "POST") {
    const grant = requestUrl.searchParams.get("grant_type");
    if (grant === "password" || grant === "refresh_token") {
      return globalThis.fetch(input, init);
    }
    return previewReadOnlyResponse();
  }

  if (path === "/auth/v1/logout" && method === "POST") {
    return globalThis.fetch(input, init);
  }

  if (path.startsWith("/rest/v1/rpc/") && method === "POST") {
    const rpcName = decodeURIComponent(path.split("/").pop() || "").toLowerCase();
    if (READ_ONLY_PREVIEW_RPCS.has(rpcName)) {
      return globalThis.fetch(input, init);
    }
    return previewReadOnlyResponse();
  }

  if (
    path.startsWith("/rest/v1/") ||
    path.startsWith("/auth/v1/") ||
    path.startsWith("/storage/v1/") ||
    path.startsWith("/functions/v1/")
  ) {
    return previewReadOnlyResponse();
  }

  return globalThis.fetch(input, init);
}

export const supabaseConfigurationStatus = getSupabaseBrowserConfigStatus(url, publishableKey);
export const supabaseConfigured = supabaseConfigurationStatus === "ready";

const browserFetch = isReadOnlyPreview ? previewFetch : globalThis.fetch.bind(globalThis);
const globalOptions = {
  headers: { "X-Client-Info": "jib-web" },
  fetch: browserFetch
};

export const supabase = supabaseConfigured ? createClient(url, publishableKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce" },
  global: globalOptions
}) : null;

export const publicSupabase = supabaseConfigured ? createClient(url, publishableKey, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false, storageKey: "jib-public-readonly" },
  global: { ...globalOptions, headers: { "X-Client-Info": "jib-web-public" } }
}) : null;
