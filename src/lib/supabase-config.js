export function getSupabaseBrowserConfigStatus(url, key) {
  if (!String(url || "").trim() || !String(key || "").trim()) return "missing";
  const publishableKey = String(key).trim();
  if (!publishableKey.startsWith("sb_publishable_")) return "invalid-publishable-key";
  return "ready";
}
