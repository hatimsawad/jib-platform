export function isCatalogOrderSchemaMismatch(error) {
  const code = String(error?.code || "");
  const message = [error?.message, error?.details, error?.hint]
    .filter(Boolean)
    .join(" ")
    .toLowerCase();

  if (!message.includes("create_catalog_order")) return false;
  return code === "PGRST202" ||
    /could not find (the )?function|schema cache|function .* does not exist|function .* not found/.test(message);
}
