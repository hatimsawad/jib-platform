-- JIB: unified brand/catalog/order schema proposal v0.1
-- STATUS: DRAFT ONLY. NOT A SUPABASE MIGRATION.
-- This file MUST remain under docs/proposals until tested from a clean bootstrap
-- in a separate disposable Supabase project and reviewed by the user.
-- Never apply to project eqktaqqkyubsiikelagl without explicit written approval.
--
-- Design goals:
-- 1) One brand row with many operational stores/branches.
-- 2) One canonical brand product with branch-specific price/availability.
-- 3) One-time mappings from imported catalog rows to operational records.
-- 4) markup_dh defaults to zero and is disabled unless explicitly approved.
-- 5) Offers are manager-controlled and hidden unless active/in-window.
-- 6) Orders keep immutable line/price/fee snapshots.
--
-- Known existing schema facts (read-only inspected 2026-12-11):
-- stores(id, owner_id, name, category, ...)
-- store_branches(id, store_id, name, address, latitude, longitude, status, ...)
-- products(id, store_id, name, price_mad, status, is_available, ...)
-- orders already has branch_id, store_id, subtotal_mad, delivery_fee_mad,
-- total_mad, courier_fee_mad, COD payment fields.
-- order_items already has product_name_snapshot, unit_price_mad, quantity,
-- line_total_mad, customization_snapshot and customization_total_mad.
-- catalog_import_stores and catalog_import_products contain import/source rows.
-- catalog_orders and catalog_order_items currently contain zero rows.
-- No SQL below has been executed.

BEGIN;

CREATE TABLE IF NOT EXISTS public.brands (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 160),
  slug text NOT NULL,
  code text NOT NULL,
  category text,
  logo_url text,
  status text NOT NULL DEFAULT 'hidden'
    CHECK (status IN ('hidden','approved','suspended','archived')),
  markup_enabled boolean NOT NULL DEFAULT false,
  markup_dh numeric(10,2) NOT NULL DEFAULT 0 CHECK (markup_dh >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT brands_slug_nonempty CHECK (slug = lower(slug) AND slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  CONSTRAINT brands_code_nonempty CHECK (code = upper(code) AND code ~ '^[A-Z0-9_-]+$')
);
CREATE UNIQUE INDEX IF NOT EXISTS brands_slug_uq ON public.brands(slug);
CREATE UNIQUE INDEX IF NOT EXISTS brands_code_uq ON public.brands(code);

CREATE TABLE IF NOT EXISTS public.brand_products (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id uuid NOT NULL REFERENCES public.brands(id) ON DELETE RESTRICT,
  name text NOT NULL CHECK (char_length(btrim(name)) BETWEEN 2 AND 180),
  slug text NOT NULL,
  code text NOT NULL,
  category text,
  description text,
  image_url text,
  image_rights_status text NOT NULL DEFAULT 'original_required'
    CHECK (image_rights_status IN ('original_required','merchant_supplied','licensed')),
  image_rights_evidence text,
  image_rights_verified_at timestamptz,
  image_rights_verified_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  status text NOT NULL DEFAULT 'hidden'
    CHECK (status IN ('hidden','approved','suspended','archived')),
  markup_enabled boolean NOT NULL DEFAULT false,
  markup_dh numeric(10,2) NOT NULL DEFAULT 0 CHECK (markup_dh >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT brand_products_slug_nonempty CHECK (slug = lower(slug) AND slug ~ '^[a-z0-9]+(?:-[a-z0-9]+)*$'),
  CONSTRAINT brand_products_code_nonempty CHECK (code = upper(code) AND code ~ '^[A-Z0-9_-]+$'),
  CONSTRAINT brand_products_image_evidence_check CHECK (
    image_rights_status = 'original_required'
    OR (image_url IS NOT NULL AND image_url ~ '^https://'
        AND image_rights_evidence IS NOT NULL AND image_rights_evidence ~ '^https://'
        AND image_rights_verified_at IS NOT NULL AND image_rights_verified_by IS NOT NULL)
  )
);
CREATE UNIQUE INDEX IF NOT EXISTS brand_products_brand_slug_uq ON public.brand_products(brand_id, slug);
CREATE UNIQUE INDEX IF NOT EXISTS brand_products_brand_code_uq ON public.brand_products(brand_id, code);
CREATE INDEX IF NOT EXISTS brand_products_brand_status_idx ON public.brand_products(brand_id, status);

ALTER TABLE public.stores
  ADD COLUMN IF NOT EXISTS brand_id uuid,
  ADD COLUMN IF NOT EXISTS slug text,
  ADD COLUMN IF NOT EXISTS code text;
ALTER TABLE public.store_branches
  ADD COLUMN IF NOT EXISTS slug text,
  ADD COLUMN IF NOT EXISTS code text;
ALTER TABLE public.products
  ADD COLUMN IF NOT EXISTS brand_product_id uuid,
  ADD COLUMN IF NOT EXISTS slug text,
  ADD COLUMN IF NOT EXISTS code text,
  ADD COLUMN IF NOT EXISTS markup_enabled boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS markup_dh numeric(10,2) NOT NULL DEFAULT 0;
ALTER TABLE public.catalog_import_stores
  ADD COLUMN IF NOT EXISTS brand_id uuid,
  ADD COLUMN IF NOT EXISTS operational_store_id uuid,
  ADD COLUMN IF NOT EXISTS operational_branch_id uuid;
ALTER TABLE public.catalog_import_products
  ADD COLUMN IF NOT EXISTS brand_product_id uuid,
  ADD COLUMN IF NOT EXISTS operational_product_id uuid;
ALTER TABLE public.orders
  ADD COLUMN IF NOT EXISTS brand_id uuid,
  ADD COLUMN IF NOT EXISTS markup_total_mad numeric(10,2) NOT NULL DEFAULT 0;
ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS brand_product_id uuid,
  ADD COLUMN IF NOT EXISTS markup_dh_snapshot numeric(10,2) NOT NULL DEFAULT 0;

-- FK additions are guarded so the proposal can be replayed on a disposable DB.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='stores_brand_id_fkey') THEN
    ALTER TABLE public.stores ADD CONSTRAINT stores_brand_id_fkey
      FOREIGN KEY (brand_id) REFERENCES public.brands(id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='products_brand_product_id_fkey') THEN
    ALTER TABLE public.products ADD CONSTRAINT products_brand_product_id_fkey
      FOREIGN KEY (brand_product_id) REFERENCES public.brand_products(id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='catalog_import_stores_brand_id_fkey') THEN
    ALTER TABLE public.catalog_import_stores ADD CONSTRAINT catalog_import_stores_brand_id_fkey
      FOREIGN KEY (brand_id) REFERENCES public.brands(id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='catalog_import_stores_operational_store_id_fkey') THEN
    ALTER TABLE public.catalog_import_stores ADD CONSTRAINT catalog_import_stores_operational_store_id_fkey
      FOREIGN KEY (operational_store_id) REFERENCES public.stores(id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='catalog_import_stores_operational_branch_store_fkey') THEN
    ALTER TABLE public.catalog_import_stores ADD CONSTRAINT catalog_import_stores_operational_branch_store_fkey
      FOREIGN KEY (operational_branch_id, operational_store_id)
      REFERENCES public.store_branches(id, store_id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='catalog_import_products_brand_product_id_fkey') THEN
    ALTER TABLE public.catalog_import_products ADD CONSTRAINT catalog_import_products_brand_product_id_fkey
      FOREIGN KEY (brand_product_id) REFERENCES public.brand_products(id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='catalog_import_products_operational_product_id_fkey') THEN
    ALTER TABLE public.catalog_import_products ADD CONSTRAINT catalog_import_products_operational_product_id_fkey
      FOREIGN KEY (operational_product_id) REFERENCES public.products(id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='orders_brand_id_fkey') THEN
    ALTER TABLE public.orders ADD CONSTRAINT orders_brand_id_fkey
      FOREIGN KEY (brand_id) REFERENCES public.brands(id) ON DELETE RESTRICT;
  END IF;
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname='order_items_brand_product_id_fkey') THEN
    ALTER TABLE public.order_items ADD CONSTRAINT order_items_brand_product_id_fkey
      FOREIGN KEY (brand_product_id) REFERENCES public.brand_products(id) ON DELETE RESTRICT;
  END IF;
END $$;

ALTER TABLE public.products
  ADD CONSTRAINT products_markup_nonnegative CHECK (markup_dh >= 0);
ALTER TABLE public.orders
  ADD CONSTRAINT orders_markup_total_nonnegative CHECK (markup_total_mad >= 0);
ALTER TABLE public.order_items
  ADD CONSTRAINT order_items_markup_snapshot_nonnegative CHECK (markup_dh_snapshot >= 0);

CREATE UNIQUE INDEX IF NOT EXISTS stores_slug_uq ON public.stores(slug) WHERE slug IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS stores_code_uq ON public.stores(code) WHERE code IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS store_branches_slug_uq ON public.store_branches(slug) WHERE slug IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS store_branches_code_uq ON public.store_branches(code) WHERE code IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS products_slug_uq ON public.products(slug) WHERE slug IS NOT NULL;
CREATE UNIQUE INDEX IF NOT EXISTS products_code_uq ON public.products(code) WHERE code IS NOT NULL;

-- One branch may publish one price/availability record per canonical brand product.
CREATE TABLE IF NOT EXISTS public.branch_product_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  branch_id uuid NOT NULL REFERENCES public.store_branches(id) ON DELETE RESTRICT,
  brand_product_id uuid NOT NULL REFERENCES public.brand_products(id) ON DELETE RESTRICT,
  operational_product_id uuid REFERENCES public.products(id) ON DELETE RESTRICT,
  price_mad numeric(10,2),
  price_source_status text NOT NULL DEFAULT 'unverified'
    CHECK (price_source_status IN ('unverified','merchant_confirmed','hidden')),
  is_available boolean NOT NULL DEFAULT false,
  confirmed_at timestamptz,
  confirmed_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT branch_product_offer_price_check CHECK (price_mad IS NULL OR price_mad > 0),
  CONSTRAINT branch_product_offer_confirmed_check CHECK (
    price_source_status <> 'merchant_confirmed'
    OR (price_mad IS NOT NULL AND confirmed_at IS NOT NULL AND confirmed_by IS NOT NULL)
  ),
  CONSTRAINT branch_product_offer_branch_product_uq UNIQUE (branch_id, brand_product_id)
);
CREATE INDEX IF NOT EXISTS branch_product_offers_branch_availability_idx
  ON public.branch_product_offers(branch_id, is_available, price_source_status);

CREATE TABLE IF NOT EXISTS public.featured_offers (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  brand_id uuid REFERENCES public.brands(id) ON DELETE RESTRICT,
  brand_product_id uuid REFERENCES public.brand_products(id) ON DELETE RESTRICT,
  sort_order integer NOT NULL DEFAULT 0 CHECK (sort_order >= 0),
  starts_at timestamptz NOT NULL,
  ends_at timestamptz NOT NULL,
  status text NOT NULL DEFAULT 'draft'
    CHECK (status IN ('draft','active','paused','archived')),
  created_by uuid REFERENCES auth.users(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT featured_offer_one_target CHECK (
    (brand_id IS NOT NULL AND brand_product_id IS NULL)
    OR (brand_id IS NULL AND brand_product_id IS NOT NULL)
  ),
  CONSTRAINT featured_offer_valid_window CHECK (ends_at > starts_at)
);
CREATE INDEX IF NOT EXISTS featured_offers_active_window_idx
  ON public.featured_offers(status, starts_at, ends_at, sort_order);

-- Publicly exposed tables are RLS-protected. No client policies or grants are
-- defined here; manager-only RPCs and customer-safe views must be designed and
-- tested separately before exposing any data.
ALTER TABLE public.brands ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.brand_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.branch_product_offers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.featured_offers ENABLE ROW LEVEL SECURITY;

-- This proposal intentionally does NOT:
-- * backfill/merge existing brands or imported records;
-- * expose exact branch coordinates or raw price-source records;
-- * change catalog_orders or orders RPC behavior;
-- * create a catalog_orders -> orders bridge;
-- * create new idempotency keys (existing private.order_request_keys /
--   create_order_idempotent must be inspected and reused);
-- * change COD, courier fee bands, customer delivery fee bands, or dispatch;
-- * enable markup for any brand/product;
-- * create grants, public RLS policies, manager RPCs, or client API exposure.
--
-- Required next design/test tasks before this becomes a migration:
-- 1) verify existing order_request_keys unique constraints and function contract;
-- 2) define immutable JSON snapshot for product options, base price, markup,
--    delivery fee, courier compensation and the approved price source;
-- 3) define server-only markup precedence: product-level enabled value
--    overrides brand-level enabled value; never add both;
-- 4) verify branch/store/brand ownership invariants and duplicate slug/code data;
-- 5) add admin-only RLS/RPC policy tests and customer-safe views;
-- 6) run this only against a clean isolated Supabase bootstrap, then compare
--    schema and behavior. This file is not approved for production.
ROLLBACK;
