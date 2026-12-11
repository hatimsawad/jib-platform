-- A2: make the public customer branch directory obey underlying RLS
-- and omit branch address / precise coordinates from the public API surface.
DROP VIEW public.customer_store_branches;

CREATE VIEW public.customer_store_branches
WITH (security_invoker = true, security_barrier = true)
AS
SELECT
  b.id,
  b.store_id,
  b.name,
  b.city,
  b.status,
  b.is_open,
  b.hours_mode,
  b.timezone,
  b.opening_hours,
  b.availability_override
FROM public.store_branches AS b
JOIN public.stores AS s ON s.id = b.store_id
WHERE b.status = 'approved'
  AND b.is_open IS TRUE
  AND s.status = 'approved';

GRANT SELECT ON public.customer_store_branches TO anon, authenticated;

-- Authenticated customers use the same safe directory view after login.
-- RLS exposes only approved stores and approved/open branches.
DROP POLICY IF EXISTS customer_directory_read_approved_stores_authenticated ON public.stores;
CREATE POLICY customer_directory_read_approved_stores_authenticated
  ON public.stores FOR SELECT TO authenticated
  USING (status = 'approved');

DROP POLICY IF EXISTS customer_directory_read_approved_open_branches_authenticated ON public.store_branches;
CREATE POLICY customer_directory_read_approved_open_branches_authenticated
  ON public.store_branches FOR SELECT TO authenticated
  USING (status = 'approved' AND is_open IS TRUE);

COMMENT ON VIEW public.customer_store_branches IS
  'Public customer directory for approved open branches. SECURITY INVOKER applies store/branch RLS; private address and precise coordinates are intentionally omitted.';
