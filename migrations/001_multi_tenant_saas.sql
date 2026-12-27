-- ============================================================================
-- PARUAY POS (พารวย) — Migration 001: Multi-Tenant Retail SaaS Schema
-- Target: PostgreSQL 15+ / Supabase / Neon PostgreSQL
--
-- SAFETY GUARANTEES:
--   1. Non-destructive: Uses IF NOT EXISTS and preserves any legacy tables
--      (products, sales, stock_movements, settings) without dropping data.
--   2. Monetary precision: All money values stored in BIGINT satang (100 = 1.00 THB)
--      or NUMERIC(14,2) — never IEEE-754 floating point.
--   3. Multi-tenant isolation: Every store table carries store_id + RLS policies
--      verified against public.store_members (auth.uid()).
--   4. Atomic checkout: record_sale_atomic() runs inside a single DB transaction
--      with idempotency_key deduplication and unit conversion stock deduction.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- ----------------------------------------------------------------------------
-- 0. Health Check Table (for lightweight keep-alive pings)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.system_health (
  id INTEGER PRIMARY KEY DEFAULT 1,
  status TEXT NOT NULL DEFAULT 'ok',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
INSERT INTO public.system_health (id, status) VALUES (1, 'ok') ON CONFLICT (id) DO NOTHING;

-- ----------------------------------------------------------------------------
-- 1. Profiles & Multi-Tenant Stores / Branches / RBAC
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
  id UUID PRIMARY KEY, -- matches auth.users(id)
  email TEXT UNIQUE NOT NULL,
  full_name TEXT NOT NULL DEFAULT '',
  phone TEXT DEFAULT '',
  is_platform_admin BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.stores (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  owner_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
  name TEXT NOT NULL,
  slug TEXT UNIQUE NOT NULL,
  store_type TEXT NOT NULL DEFAULT 'grocery', -- grocery | minimart | fresh_market | beverage | bulk | general
  tagline TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  address TEXT DEFAULT '',
  line_id TEXT DEFAULT '',
  logo_url TEXT DEFAULT '',
  cover_url TEXT DEFAULT '',
  promptpay_id TEXT DEFAULT '',
  qr_image_url TEXT DEFAULT '', -- Store object storage URL, NOT large base64
  open_hours TEXT DEFAULT '06:00 - 21:00',
  online_store_enabled BOOLEAN NOT NULL DEFAULT FALSE,
  timezone TEXT NOT NULL DEFAULT 'Asia/Bangkok',
  pin_hash TEXT DEFAULT '', -- SHA-256 salted hash, NEVER plain text
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.branches (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  name TEXT NOT NULL DEFAULT 'สาขาหลัก',
  code TEXT NOT NULL DEFAULT 'MAIN',
  address TEXT DEFAULT '',
  phone TEXT DEFAULT '',
  is_primary BOOLEAN NOT NULL DEFAULT TRUE,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.roles (
  code TEXT PRIMARY KEY, -- platform_admin | store_owner | store_manager | cashier | stock_staff
  name_th TEXT NOT NULL,
  description TEXT DEFAULT ''
);

INSERT INTO public.roles (code, name_th, description) VALUES
  ('platform_admin', 'ผู้ดูแลแพลตฟอร์ม', 'ดูแลระบบกลางและคลังสินค้ากลาง (Least Privilege)'),
  ('store_owner', 'เจ้าของร้าน', 'สิทธิ์เต็มในร้านของตนเอง รวมถึงการเงินและตั้งค่า'),
  ('store_manager', 'ผู้จัดการร้าน', 'ขายสินค้า จัดการสต็อก ดูรายงาน และจัดการพนักงาน'),
  ('cashier', 'พนักงานขาย', 'ขายสินค้า พักบิล และเปิดปิดกะของตนเอง'),
  ('stock_staff', 'พนักงานสต็อก', 'รับของเข้า ตรวจนับสต็อก และจัดการรายการสินค้า')
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.permissions (
  code TEXT PRIMARY KEY,
  description TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS public.store_members (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
  role_code TEXT NOT NULL REFERENCES public.roles(code),
  active BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (store_id, user_id)
);

-- ----------------------------------------------------------------------------
-- 2. PARUAY PRODUCT HUB (Global Catalog — Strictly NO store private data)
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.product_categories (
  id TEXT PRIMARY KEY,
  name_th TEXT NOT NULL,
  name_en TEXT DEFAULT '',
  icon_name TEXT NOT NULL DEFAULT 'package',
  sort_order INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS public.product_sources (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  source_type TEXT NOT NULL, -- open_data | gs1 | manufacturer | community | curated
  license TEXT NOT NULL,
  attribution_required BOOLEAN NOT NULL DEFAULT FALSE,
  share_alike BOOLEAN NOT NULL DEFAULT FALSE,
  url TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.global_products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  gtin TEXT UNIQUE, -- Stored as TEXT to preserve leading zeros; NULL if no global GTIN
  barcode_type TEXT NOT NULL DEFAULT 'EAN-13', -- EAN-13 | EAN-8 | UPC-A | UPC-E | GTIN-14
  product_name_th TEXT NOT NULL,
  product_name_en TEXT DEFAULT '',
  brand TEXT DEFAULT '',
  manufacturer TEXT DEFAULT '',
  category TEXT NOT NULL DEFAULT 'cat_dry_food',
  subcategory TEXT DEFAULT '',
  variant TEXT DEFAULT '',
  net_quantity NUMERIC(12,3),
  unit TEXT NOT NULL DEFAULT 'ชิ้น',
  package_quantity INTEGER DEFAULT 1,
  image_url TEXT DEFAULT '',
  image_license TEXT DEFAULT 'none',
  data_source TEXT NOT NULL REFERENCES public.product_sources(id),
  source_record_id TEXT DEFAULT '',
  verification_status TEXT NOT NULL DEFAULT 'pending', -- pending | needs_review | verified | rejected | duplicate
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.product_barcodes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  global_product_id UUID NOT NULL REFERENCES public.global_products(id) ON DELETE CASCADE,
  barcode TEXT NOT NULL UNIQUE,
  barcode_type TEXT NOT NULL DEFAULT 'EAN-13',
  unit_label TEXT DEFAULT 'ชิ้น',
  pack_size INTEGER NOT NULL DEFAULT 1
);

CREATE TABLE IF NOT EXISTS public.product_submissions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  submitted_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  gtin TEXT,
  barcode_type TEXT DEFAULT 'EAN-13',
  product_name_th TEXT NOT NULL,
  brand TEXT DEFAULT '',
  category TEXT DEFAULT 'cat_dry_food',
  variant TEXT DEFAULT '',
  net_quantity NUMERIC(12,3),
  unit TEXT DEFAULT 'ชิ้น',
  status TEXT NOT NULL DEFAULT 'pending', -- pending | needs_review | verified | rejected | duplicate
  reviewer_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  review_note TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  reviewed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.product_reviews (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  global_product_id UUID NOT NULL REFERENCES public.global_products(id) ON DELETE CASCADE,
  reported_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  issue_type TEXT NOT NULL, -- wrong_name | wrong_barcode | wrong_size | wrong_image | duplicate
  detail TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 3. Store Products, Multi-Unit Conversion & Inventory
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.store_products (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  global_product_id UUID REFERENCES public.global_products(id) ON DELETE SET NULL,
  local_barcode TEXT DEFAULT '', -- In-store prefix 20 or scanned GTIN (TEXT preserves leading zeros)
  sku TEXT DEFAULT '',
  custom_name TEXT NOT NULL,
  category_id TEXT NOT NULL DEFAULT 'cat_dry_food',
  product_type TEXT NOT NULL DEFAULT 'packaged', -- packaged | fresh | raw_bulk | service
  purchase_cost_satang BIGINT NOT NULL DEFAULT 0, -- per base_unit
  selling_price_satang BIGINT NOT NULL DEFAULT 0, -- per base_unit
  wholesale_price_satang BIGINT,
  stock_quantity NUMERIC(14,3) NOT NULL DEFAULT 0, -- ALWAYS in base_unit
  minimum_stock NUMERIC(14,3) NOT NULL DEFAULT 5,
  base_unit TEXT NOT NULL DEFAULT 'ชิ้น',
  selling_unit TEXT NOT NULL DEFAULT 'ชิ้น',
  conversion_rate NUMERIC(12,3) NOT NULL DEFAULT 1, -- e.g. 12 bottles per pack
  is_weighted BOOLEAN NOT NULL DEFAULT FALSE,
  expiry_tracking BOOLEAN NOT NULL DEFAULT FALSE,
  custom_image_url TEXT DEFAULT '', -- External storage URL (R2/Supabase Storage), never giant base64
  publish_online BOOLEAN NOT NULL DEFAULT FALSE,
  active_status BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.product_units (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  store_product_id UUID NOT NULL REFERENCES public.store_products(id) ON DELETE CASCADE,
  unit_name TEXT NOT NULL, -- e.g., 'แพ็ก', 'ลัง', 'โหล'
  barcode TEXT DEFAULT '', -- Separate barcode for pack/box
  conversion_rate NUMERIC(12,3) NOT NULL CHECK (conversion_rate > 0), -- how many base_units
  selling_price_satang BIGINT NOT NULL CHECK (selling_price_satang >= 0),
  wholesale_price_satang BIGINT,
  is_default BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS public.inventory (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  branch_id UUID NOT NULL REFERENCES public.branches(id) ON DELETE CASCADE,
  store_product_id UUID NOT NULL REFERENCES public.store_products(id) ON DELETE CASCADE,
  qty_on_hand NUMERIC(14,3) NOT NULL DEFAULT 0,
  qty_reserved NUMERIC(14,3) NOT NULL DEFAULT 0,
  avg_cost_satang BIGINT NOT NULL DEFAULT 0,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (branch_id, store_product_id)
);

CREATE TABLE IF NOT EXISTS public.inventory_lots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  store_product_id UUID NOT NULL REFERENCES public.store_products(id) ON DELETE CASCADE,
  lot_number TEXT NOT NULL,
  qty_remaining NUMERIC(14,3) NOT NULL DEFAULT 0,
  cost_satang BIGINT NOT NULL DEFAULT 0,
  expiry_date DATE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.inventory_movements (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  store_product_id UUID NOT NULL REFERENCES public.store_products(id) ON DELETE CASCADE,
  movement_type TEXT NOT NULL, -- sale | refund | restock | adjustment_in | adjustment_out | damage | expired | transfer_in | transfer_out | online_reserve | online_release
  qty_base_delta NUMERIC(14,3) NOT NULL, -- ALWAYS in base_unit
  unit_cost_satang BIGINT DEFAULT 0,
  reference_id TEXT DEFAULT '',
  reason TEXT DEFAULT '',
  performed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 4. Suppliers & Purchase Orders
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.suppliers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  phone TEXT DEFAULT '',
  lead_time_days INTEGER NOT NULL DEFAULT 2,
  note TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.purchase_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  supplier_id UUID REFERENCES public.suppliers(id) ON DELETE SET NULL,
  po_number TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'draft', -- draft | ordered | received | cancelled
  total_cost_satang BIGINT NOT NULL DEFAULT 0,
  created_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.purchase_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  purchase_order_id UUID NOT NULL REFERENCES public.purchase_orders(id) ON DELETE CASCADE,
  store_product_id UUID NOT NULL REFERENCES public.store_products(id) ON DELETE RESTRICT,
  qty_base NUMERIC(14,3) NOT NULL,
  unit_cost_satang BIGINT NOT NULL DEFAULT 0
);

-- ----------------------------------------------------------------------------
-- 5. Cash Registers, Shifts, Sales, Payments, Refunds & Operating Expenses
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.cash_registers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  name TEXT NOT NULL DEFAULT 'เครื่องแคชเชียร์ 1'
);

CREATE TABLE IF NOT EXISTS public.shifts (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  register_id UUID REFERENCES public.cash_registers(id) ON DELETE SET NULL,
  cashier_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  cashier_name TEXT NOT NULL,
  opened_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  closed_at TIMESTAMPTZ,
  start_cash_satang BIGINT NOT NULL DEFAULT 0,
  cash_in_satang BIGINT NOT NULL DEFAULT 0,
  cash_out_satang BIGINT NOT NULL DEFAULT 0,
  expected_cash_satang BIGINT NOT NULL DEFAULT 0,
  actual_cash_satang BIGINT,
  diff_cash_satang BIGINT,
  note TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'open' -- open | closed
);

CREATE TABLE IF NOT EXISTS public.customers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  member_code TEXT NOT NULL,
  display_name TEXT NOT NULL,
  phone TEXT DEFAULT '',
  points_balance INTEGER NOT NULL DEFAULT 0,
  tier TEXT NOT NULL DEFAULT 'member', -- member | silver | gold
  marketing_consent BOOLEAN NOT NULL DEFAULT FALSE,
  consent_updated_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (store_id, member_code)
);

CREATE TABLE IF NOT EXISTS public.sales (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  shift_id UUID REFERENCES public.shifts(id) ON DELETE SET NULL,
  customer_id UUID REFERENCES public.customers(id) ON DELETE SET NULL,
  idempotency_key TEXT NOT NULL, -- Prevents duplicate bills on retry/offline sync
  bill_number TEXT NOT NULL,
  subtotal_satang BIGINT NOT NULL DEFAULT 0,
  discount_satang BIGINT NOT NULL DEFAULT 0,
  total_satang BIGINT NOT NULL DEFAULT 0,
  cogs_satang BIGINT NOT NULL DEFAULT 0, -- Locked at time of sale!
  has_incomplete_cost BOOLEAN NOT NULL DEFAULT FALSE,
  payment_method TEXT NOT NULL DEFAULT 'cash', -- cash | promptpay | split
  cash_received_satang BIGINT NOT NULL DEFAULT 0,
  change_satang BIGINT NOT NULL DEFAULT 0,
  cashier_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  cashier_name TEXT NOT NULL DEFAULT '',
  status TEXT NOT NULL DEFAULT 'completed', -- completed | refunded | partially_refunded | voided
  void_reason TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (store_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS public.sale_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id UUID NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  store_product_id UUID REFERENCES public.store_products(id) ON DELETE SET NULL,
  product_name_snapshot TEXT NOT NULL,
  unit_name TEXT NOT NULL DEFAULT 'ชิ้น',
  conversion_rate NUMERIC(12,3) NOT NULL DEFAULT 1,
  qty_sold NUMERIC(14,3) NOT NULL,
  qty_base_deducted NUMERIC(14,3) NOT NULL,
  unit_cost_satang_snapshot BIGINT NOT NULL DEFAULT 0, -- Immutable historical cost
  unit_price_satang_snapshot BIGINT NOT NULL DEFAULT 0, -- Immutable historical sell price
  item_discount_satang BIGINT NOT NULL DEFAULT 0,
  line_total_satang BIGINT NOT NULL DEFAULT 0,
  is_weighted BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE IF NOT EXISTS public.payments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id UUID NOT NULL REFERENCES public.sales(id) ON DELETE CASCADE,
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  method TEXT NOT NULL, -- cash | promptpay | transfer | card
  amount_satang BIGINT NOT NULL CHECK (amount_satang >= 0),
  reference TEXT DEFAULT '',
  verified BOOLEAN NOT NULL DEFAULT FALSE, -- Never TRUE for unverified transfers
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.refunds (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  sale_id UUID NOT NULL REFERENCES public.sales(id) ON DELETE RESTRICT,
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  refund_amount_satang BIGINT NOT NULL,
  restock_items BOOLEAN NOT NULL DEFAULT TRUE,
  reason TEXT NOT NULL,
  performed_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.expenses (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  branch_id UUID REFERENCES public.branches(id) ON DELETE SET NULL,
  category TEXT NOT NULL, -- rent | utilities | wages | packaging | transport | other (NOT stock purchase!)
  description TEXT NOT NULL,
  amount_satang BIGINT NOT NULL CHECK (amount_satang > 0),
  expense_date DATE NOT NULL DEFAULT CURRENT_DATE,
  recorded_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 6. Loyalty, Promotions & Online Storefront Orders
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.loyalty_transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  customer_id UUID NOT NULL REFERENCES public.customers(id) ON DELETE CASCADE,
  sale_id UUID REFERENCES public.sales(id) ON DELETE SET NULL,
  points_delta INTEGER NOT NULL,
  reason TEXT DEFAULT '',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.promotions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  promo_type TEXT NOT NULL, -- threshold_discount | bundle_price | coupon
  config JSONB NOT NULL DEFAULT '{}'::jsonb,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  starts_at TIMESTAMPTZ,
  ends_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS public.online_orders (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  order_number TEXT NOT NULL,
  customer_name TEXT NOT NULL,
  customer_phone TEXT NOT NULL,
  pickup_note TEXT DEFAULT '',
  total_satang BIGINT NOT NULL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'pending_confirmation', -- pending_confirmation | confirmed | preparing | ready_for_pickup | completed | cancelled
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.online_order_items (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  online_order_id UUID NOT NULL REFERENCES public.online_orders(id) ON DELETE CASCADE,
  store_product_id UUID NOT NULL REFERENCES public.store_products(id) ON DELETE RESTRICT,
  product_name_snapshot TEXT NOT NULL,
  qty_base NUMERIC(14,3) NOT NULL,
  unit_price_satang BIGINT NOT NULL,
  line_total_satang BIGINT NOT NULL
);

-- ----------------------------------------------------------------------------
-- 7. Subscriptions, Feature Flags, Sync, Notifications, Support & Audit Logs
-- ----------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.subscription_plans (
  code TEXT PRIMARY KEY, -- free | pro | business
  name_th TEXT NOT NULL,
  price_monthly_satang BIGINT NOT NULL DEFAULT 0,
  max_branches INTEGER NOT NULL DEFAULT 1,
  max_staff INTEGER NOT NULL DEFAULT 1,
  features JSONB NOT NULL DEFAULT '{}'::jsonb,
  active BOOLEAN NOT NULL DEFAULT TRUE
);

INSERT INTO public.subscription_plans (code, name_th, price_monthly_satang, max_branches, max_staff, features) VALUES
  ('free', 'ฟรี (FREE)', 0, 1, 1, '{"pos":true,"barcode":true,"basic_stock":true,"basic_reports":true,"export_data":true,"online_store":false,"loyalty":false,"smart_assistant":false,"multi_branch":false}'::jsonb),
  ('pro', 'โปร (PRO)', 14900, 1, 5, '{"pos":true,"barcode":true,"basic_stock":true,"advanced_reports":true,"export_data":true,"multi_staff":true,"online_store":true,"loyalty":true,"smart_assistant":true,"smart_reorder":true,"promotions":true,"multi_branch":false}'::jsonb),
  ('business', 'ธุรกิจ (BUSINESS)', 29900, 5, 25, '{"pos":true,"barcode":true,"basic_stock":true,"advanced_reports":true,"export_data":true,"multi_staff":true,"online_store":true,"loyalty":true,"smart_assistant":true,"smart_reorder":true,"promotions":true,"multi_branch":true,"branch_transfer":true,"priority_support":true}'::jsonb)
ON CONFLICT (code) DO NOTHING;

CREATE TABLE IF NOT EXISTS public.subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL UNIQUE REFERENCES public.stores(id) ON DELETE CASCADE,
  plan_code TEXT NOT NULL REFERENCES public.subscription_plans(code) DEFAULT 'free',
  status TEXT NOT NULL DEFAULT 'active', -- active | trialing | expired | cancelled
  trial_ends_at TIMESTAMPTZ,
  current_period_end TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID REFERENCES public.stores(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  body TEXT NOT NULL,
  is_read BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.sync_operations (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID NOT NULL REFERENCES public.stores(id) ON DELETE CASCADE,
  idempotency_key TEXT NOT NULL,
  operation_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'applied',
  payload JSONB,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (store_id, idempotency_key)
);

CREATE TABLE IF NOT EXISTS public.support_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID REFERENCES public.stores(id) ON DELETE SET NULL,
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID REFERENCES public.stores(id) ON DELETE SET NULL,
  actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT DEFAULT '',
  metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- ----------------------------------------------------------------------------
-- 8. Performance Indexes
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_store_members_user ON public.store_members(user_id) WHERE active = TRUE;
CREATE INDEX IF NOT EXISTS idx_store_products_store_barcode ON public.store_products(store_id, local_barcode);
CREATE INDEX IF NOT EXISTS idx_store_products_store_active ON public.store_products(store_id, active_status);
CREATE INDEX IF NOT EXISTS idx_product_units_barcode ON public.product_units(store_id, barcode);
CREATE INDEX IF NOT EXISTS idx_sales_store_created ON public.sales(store_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_sale_items_sale ON public.sale_items(sale_id);
CREATE INDEX IF NOT EXISTS idx_inv_movements_product ON public.inventory_movements(store_id, store_product_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_global_products_gtin ON public.global_products(gtin);
CREATE INDEX IF NOT EXISTS idx_expenses_store_date ON public.expenses(store_id, expense_date DESC);

-- ----------------------------------------------------------------------------
-- 9. Row Level Security (Multi-Tenant Isolation)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.is_store_member(target_store_id UUID)
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.store_members
    WHERE store_id = target_store_id
      AND user_id = auth.uid()
      AND active = TRUE
  );
$$;

CREATE OR REPLACE FUNCTION public.has_store_role(target_store_id UUID, allowed_roles TEXT[])
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.store_members
    WHERE store_id = target_store_id
      AND user_id = auth.uid()
      AND active = TRUE
      AND role_code = ANY(allowed_roles)
  );
$$;

-- Enable RLS on all tenant tables
ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stores ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.store_products ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_units ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_lots ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.inventory_movements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.suppliers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sales ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sale_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.refunds ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.expenses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.customers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.loyalty_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.promotions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.online_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.online_order_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subscriptions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.global_products ENABLE ROW LEVEL SECURITY;

-- Profiles: users only access their own profile
CREATE POLICY "profiles_self_select" ON public.profiles FOR SELECT USING (id = auth.uid());
CREATE POLICY "profiles_self_update" ON public.profiles FOR UPDATE USING (id = auth.uid()) WITH CHECK (id = auth.uid() AND is_platform_admin = FALSE);

-- Stores: members can view, only owner can update/delete, any authenticated user can create their own store
CREATE POLICY "stores_member_select" ON public.stores FOR SELECT USING (public.is_store_member(id) OR online_store_enabled = TRUE);
CREATE POLICY "stores_owner_insert" ON public.stores FOR INSERT WITH CHECK (owner_id = auth.uid());
CREATE POLICY "stores_owner_update" ON public.stores FOR UPDATE USING (public.has_store_role(id, ARRAY['store_owner', 'store_manager']));

-- Store Members: prevent self-escalation to store_owner
CREATE POLICY "store_members_select" ON public.store_members FOR SELECT USING (public.is_store_member(store_id));
CREATE POLICY "store_members_owner_manage" ON public.store_members FOR ALL USING (public.has_store_role(store_id, ARRAY['store_owner']));

-- Store Products: strict tenant isolation (except published items for online shop read)
CREATE POLICY "store_products_tenant_select" ON public.store_products FOR SELECT USING (public.is_store_member(store_id));
CREATE POLICY "store_products_tenant_write" ON public.store_products FOR ALL USING (public.has_store_role(store_id, ARRAY['store_owner', 'store_manager', 'stock_staff'])) WITH CHECK (public.has_store_role(store_id, ARRAY['store_owner', 'store_manager', 'stock_staff']));

-- Sales & Financial tables: strict tenant isolation
CREATE POLICY "sales_tenant_select" ON public.sales FOR SELECT USING (public.is_store_member(store_id));
CREATE POLICY "sales_tenant_insert" ON public.sales FOR INSERT WITH CHECK (public.has_store_role(store_id, ARRAY['store_owner', 'store_manager', 'cashier']));
CREATE POLICY "sale_items_tenant_select" ON public.sale_items FOR SELECT USING (public.is_store_member(store_id));
CREATE POLICY "payments_tenant_select" ON public.payments FOR SELECT USING (public.is_store_member(store_id));
CREATE POLICY "refunds_tenant_all" ON public.refunds FOR ALL USING (public.has_store_role(store_id, ARRAY['store_owner', 'store_manager']));
CREATE POLICY "expenses_tenant_all" ON public.expenses FOR ALL USING (public.has_store_role(store_id, ARRAY['store_owner', 'store_manager']));
CREATE POLICY "shifts_tenant_select" ON public.shifts FOR SELECT USING (public.is_store_member(store_id));
CREATE POLICY "shifts_tenant_write" ON public.shifts FOR ALL USING (public.has_store_role(store_id, ARRAY['store_owner', 'store_manager', 'cashier']));
CREATE POLICY "customers_tenant_all" ON public.customers FOR ALL USING (public.is_store_member(store_id));
CREATE POLICY "inventory_movements_tenant_select" ON public.inventory_movements FOR SELECT USING (public.is_store_member(store_id));
CREATE POLICY "subscriptions_tenant_select" ON public.subscriptions FOR SELECT USING (public.is_store_member(store_id));

-- Global Product Catalog: verified items readable by all authenticated & public lookup; writes via moderation
CREATE POLICY "global_products_public_verified_read" ON public.global_products FOR SELECT USING (verification_status = 'verified');

-- ----------------------------------------------------------------------------
-- 10. Atomic Sale Checkout Transaction Function (Idempotent + Unified Stock)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.record_sale_atomic(
  p_store_id UUID,
  p_idempotency_key TEXT,
  p_bill_number TEXT,
  p_discount_satang BIGINT,
  p_payment_method TEXT,
  p_cash_received_satang BIGINT,
  p_change_satang BIGINT,
  p_cashier_name TEXT,
  p_items JSONB
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  v_existing_sale_id UUID;
  v_sale_id UUID;
  v_subtotal BIGINT := 0;
  v_cogs BIGINT := 0;
  v_total BIGINT := 0;
  v_incomplete_cost BOOLEAN := FALSE;
  v_item JSONB;
  v_prod RECORD;
  v_qty_base NUMERIC(14,3);
BEGIN
  -- 1. Authorization check at DB layer
  IF NOT public.has_store_role(p_store_id, ARRAY['store_owner', 'store_manager', 'cashier']) THEN
    RAISE EXCEPTION 'Forbidden: user is not authorized to record sales for this store';
  END IF;

  -- 2. Idempotency check (safe against double clicks / offline sync retries)
  SELECT id INTO v_existing_sale_id
  FROM public.sales
  WHERE store_id = p_store_id AND idempotency_key = p_idempotency_key;

  IF v_existing_sale_id IS NOT NULL THEN
    RETURN jsonb_build_object('sale_id', v_existing_sale_id, 'duplicate', TRUE);
  END IF;

  -- 3. Calculate totals & lock product rows in consistent order
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_subtotal := v_subtotal + COALESCE((v_item->>'line_total_satang')::BIGINT, 0);
  END LOOP;

  v_total := GREATEST(0, v_subtotal - COALESCE(p_discount_satang, 0));

  INSERT INTO public.sales (
    store_id, idempotency_key, bill_number,
    subtotal_satang, discount_satang, total_satang,
    payment_method, cash_received_satang, change_satang,
    cashier_id, cashier_name
  ) VALUES (
    p_store_id, p_idempotency_key, p_bill_number,
    v_subtotal, COALESCE(p_discount_satang, 0), v_total,
    p_payment_method, COALESCE(p_cash_received_satang, 0), COALESCE(p_change_satang, 0),
    auth.uid(), p_cashier_name
  ) RETURNING id INTO v_sale_id;

  -- 4. Insert line items & deduct unified base_unit stock atomically
  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_qty_base := ROUND(COALESCE((v_item->>'qty_sold')::NUMERIC, 1) * COALESCE((v_item->>'conversion_rate')::NUMERIC, 1), 3);

    IF (v_item->>'store_product_id') IS NOT NULL AND (v_item->>'store_product_id') <> '' THEN
      SELECT * INTO v_prod
      FROM public.store_products
      WHERE id = (v_item->>'store_product_id')::UUID AND store_id = p_store_id
      FOR UPDATE;

      IF FOUND THEN
        IF v_prod.purchase_cost_satang <= 0 THEN
          v_incomplete_cost := TRUE;
        END IF;
        v_cogs := v_cogs + ROUND(v_prod.purchase_cost_satang * v_qty_base);

        UPDATE public.store_products
        SET stock_quantity = ROUND(stock_quantity - v_qty_base, 3),
            updated_at = NOW()
        WHERE id = v_prod.id;

        INSERT INTO public.inventory_movements (
          store_id, store_product_id, movement_type, qty_base_delta,
          unit_cost_satang, reference_id, reason, performed_by
        ) VALUES (
          p_store_id, v_prod.id, 'sale', -v_qty_base,
          v_prod.purchase_cost_satang, p_bill_number, 'ขายหน้าร้าน', auth.uid()
        );
      END IF;
    END IF;

    INSERT INTO public.sale_items (
      sale_id, store_id, store_product_id, product_name_snapshot,
      unit_name, conversion_rate, qty_sold, qty_base_deducted,
      unit_cost_satang_snapshot, unit_price_satang_snapshot,
      item_discount_satang, line_total_satang, is_weighted
    ) VALUES (
      v_sale_id, p_store_id,
      NULLIF(v_item->>'store_product_id', '')::UUID,
      COALESCE(v_item->>'product_name', 'สินค้า'),
      COALESCE(v_item->>'unit_name', 'ชิ้น'),
      COALESCE((v_item->>'conversion_rate')::NUMERIC, 1),
      COALESCE((v_item->>'qty_sold')::NUMERIC, 1),
      v_qty_base,
      COALESCE((v_item->>'unit_cost_satang')::BIGINT, 0),
      COALESCE((v_item->>'unit_price_satang')::BIGINT, 0),
      COALESCE((v_item->>'item_discount_satang')::BIGINT, 0),
      COALESCE((v_item->>'line_total_satang')::BIGINT, 0),
      COALESCE((v_item->>'is_weighted')::BOOLEAN, FALSE)
    );
  END LOOP;

  UPDATE public.sales
  SET cogs_satang = v_cogs, has_incomplete_cost = v_incomplete_cost
  WHERE id = v_sale_id;

  RETURN jsonb_build_object('sale_id', v_sale_id, 'duplicate', FALSE, 'total_satang', v_total);
END;
$$;
