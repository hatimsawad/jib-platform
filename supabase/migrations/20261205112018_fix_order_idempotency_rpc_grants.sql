-- The default function ACL grants EXECUTE to PUBLIC; restrict the RPC to signed-in users.
revoke all on function public.create_order_idempotent(uuid,uuid,text,double precision,double precision,numeric,jsonb)
  from public, anon, authenticated;
grant execute on function public.create_order_idempotent(uuid,uuid,text,double precision,double precision,numeric,jsonb)
  to authenticated;
