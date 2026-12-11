export function isHttpsEvidenceUrl(value) {
  if (typeof value !== "string" || !value.trim()) return false;
  try {
    const parsed = new URL(value.trim());
    return parsed.protocol === "https:" && Boolean(parsed.hostname);
  } catch {
    return false;
  }
}

export function canVerifyImageRights({ imageUrl, evidenceUrl } = {}) {
  return isHttpsEvidenceUrl(imageUrl) && isHttpsEvidenceUrl(evidenceUrl);
}
