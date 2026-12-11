-- A3: retire the legacy catalog order RPC that accepts no customer GPS.
-- Keep the overload for compatibility/forensics, but make it non-callable by clients.
REVOKE EXECUTE
ON FUNCTION public.create_catalog_order(text, text, text, text, jsonb)
FROM PUBLIC, anon, authenticated;
