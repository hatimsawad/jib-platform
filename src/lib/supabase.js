import { createClient } from "@supabase/supabase-js";
import { getSupabaseBrowserConfigStatus } from "./supabase-config.js";
const url = import.meta.env.VITE_SUPABASE_URL?.trim();
const publishableKey = import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
export const supabaseConfigurationStatus = getSupabaseBrowserConfigStatus(url, publishableKey);
export const supabaseConfigured = supabaseConfigurationStatus === "ready";
export const supabase = supabaseConfigured ? createClient(url, publishableKey, {
  auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, flowType: "pkce" },
  global: { headers: { "X-Client-Info": "jib-web" } }
}) : null;

export const publicSupabase = supabaseConfigured ? createClient(url, publishableKey, {
  auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
  global: { headers: { "X-Client-Info": "jib-web-public" } }
}) : null;
