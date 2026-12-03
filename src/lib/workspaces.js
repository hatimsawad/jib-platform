const WORKSPACE_BY_PATH = Object.freeze({
  "/": "customer",
  "/manager": "manager",
  "/merchant": "merchant",
  "/courier": "courier"
});

const RECOVERY_PATH_BY_WORKSPACE = Object.freeze({
  customer: "/",
  manager: "/manager",
  merchant: "/merchant",
  courier: "/courier"
});

export function resolveWorkspace(pathname = "/") {
  const normalized = String(pathname || "/").replace(/\/+$/, "") || "/";
  return WORKSPACE_BY_PATH[normalized] || "customer";
}

export function getWorkspaceRecoveryPath(workspace) {
  return RECOVERY_PATH_BY_WORKSPACE[workspace] || "/";
}

export function canManageStoreCatalog(storeStatus) {
  return storeStatus === "approved";
}

export function isValidContactPhone(value) {
  const phone = String(value ?? "").trim();
  return /^[+0-9 ()-]{8,24}$/.test(phone) && phone.replace(/\D/g, "").length >= 8;
}
