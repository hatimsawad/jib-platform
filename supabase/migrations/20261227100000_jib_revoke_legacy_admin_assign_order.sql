-- The replacement admin_reassign_order RPC includes an explicit reason, eligibility checks,
-- a lock and durable history. Retire the legacy weaker endpoint.
revoke all on function public.admin_assign_order(uuid,uuid) from public,anon,authenticated;
