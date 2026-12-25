-- Anonymous users may read active options but must never mutate or truncate option tables.
revoke all privileges on table public.product_option_groups from public, anon;
revoke all privileges on table public.product_options from public, anon;
grant select on table public.product_option_groups to anon;
grant select on table public.product_options to anon;
