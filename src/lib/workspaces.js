const WORKSPACE_BY_PATH = Object.freeze({
  "/": "customer",
  "/manager": "manager",
  "/merchant": "merchant",
  "/courier": "courier"
});

export function resolveWorkspace(pathname = "/") {
  const normalized = String(pathname || "/").replace(/\\/+$/, "") || "/";
  return WORKSPACE_BY_PATH[normalized] || "customer";
}
