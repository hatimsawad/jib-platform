-- Defense in depth for the private idempotency-key table.
-- This table has no direct grants to anon, authenticated, or service_role.
-- The SECURITY DEFINER RPC is owned by postgres (BYPASSRLS) and remains
-- the only application path that reads/writes these keys.
ALTER TABLE private.order_request_keys ENABLE ROW LEVEL SECURITY;
