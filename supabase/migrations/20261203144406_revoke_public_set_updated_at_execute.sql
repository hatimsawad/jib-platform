-- Keep the timestamp trigger callable only through its existing triggers.
-- Trigger execution does not require clients to hold direct EXECUTE privilege.
revoke all on function public.set_updated_at() from public, anon, authenticated;
