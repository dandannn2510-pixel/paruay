-- ============================================================================
-- PARUAY POS SaaS — Migration 002: Fix RLS Bootstrap Policies & Atomic Store Creation
-- Fixes the chicken-and-egg RLS issue where:
--   1. New Supabase users could not INSERT their own row in public.profiles
--   2. Newly inserted public.stores failed SELECT RETURNING before store_members existed
--   3. New store owners could not INSERT their initial store_members / branches / subscriptions
-- Safe to run multiple times (idempotent).
-- ============================================================================

-- 1. Profiles: allow authenticated user to INSERT their own profile row
DROP POLICY IF EXISTS "profiles_self_insert" ON public.profiles;
CREATE POLICY "profiles_self_insert" ON public.profiles
  FOR INSERT
  WITH CHECK (id = auth.uid() AND is_platform_admin = FALSE);

-- 2. Stores: allow store owner_id = auth.uid() to SELECT their own store immediately on INSERT RETURNING
DROP POLICY IF EXISTS "stores_member_select" ON public.stores;
CREATE POLICY "stores_member_select" ON public.stores
  FOR SELECT
  USING (owner_id = auth.uid() OR public.is_store_member(id) OR online_store_enabled = TRUE);

-- 3. Store Members: allow store owner (via stores.owner_id) to bootstrap initial membership
DROP POLICY IF EXISTS "store_members_owner_bootstrap" ON public.store_members;
CREATE POLICY "store_members_owner_bootstrap" ON public.store_members
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.stores s
      WHERE s.id = store_id AND s.owner_id = auth.uid()
    )
  );

-- 4. Branches & Subscriptions: allow store owners/members to read & manage
DROP POLICY IF EXISTS "branches_tenant_select" ON public.branches;
CREATE POLICY "branches_tenant_select" ON public.branches
  FOR SELECT
  USING (public.is_store_member(store_id));

DROP POLICY IF EXISTS "branches_owner_write" ON public.branches;
CREATE POLICY "branches_owner_write" ON public.branches
  FOR ALL
  USING (
    EXISTS (
      SELECT 1 FROM public.stores s
      WHERE s.id = store_id AND s.owner_id = auth.uid()
    ) OR public.has_store_role(store_id, ARRAY['store_owner', 'store_manager'])
  )
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.stores s
      WHERE s.id = store_id AND s.owner_id = auth.uid()
    ) OR public.has_store_role(store_id, ARRAY['store_owner', 'store_manager'])
  );

DROP POLICY IF EXISTS "subscriptions_owner_insert" ON public.subscriptions;
CREATE POLICY "subscriptions_owner_insert" ON public.subscriptions
  FOR INSERT
  WITH CHECK (
    EXISTS (
      SELECT 1 FROM public.stores s
      WHERE s.id = store_id AND s.owner_id = auth.uid()
    )
  );

-- 5. Product Units & Sale Items write policies for cross-device sync
DROP POLICY IF EXISTS "product_units_tenant_all" ON public.product_units;
CREATE POLICY "product_units_tenant_all" ON public.product_units
  FOR ALL
  USING (public.is_store_member(store_id))
  WITH CHECK (public.has_store_role(store_id, ARRAY['store_owner', 'store_manager', 'stock_staff']));

DROP POLICY IF EXISTS "sale_items_tenant_insert" ON public.sale_items;
CREATE POLICY "sale_items_tenant_insert" ON public.sale_items
  FOR INSERT
  WITH CHECK (public.has_store_role(store_id, ARRAY['store_owner', 'store_manager', 'cashier']));

-- 6. Atomic Store Bootstrap RPC (guarantees profile + store + owner membership + branch + subscription in 1 transaction)
CREATE OR REPLACE FUNCTION public.create_store_with_owner(
  p_name TEXT,
  p_slug TEXT,
  p_store_type TEXT DEFAULT 'grocery',
  p_email TEXT DEFAULT '',
  p_full_name TEXT DEFAULT ''
)
RETURNS public.stores
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_uid UUID := auth.uid();
  v_store public.stores;
BEGIN
  IF v_uid IS NULL THEN
    RAISE EXCEPTION 'Unauthorized: login required';
  END IF;

  INSERT INTO public.profiles (id, email, full_name, updated_at)
  VALUES (
    v_uid,
    COALESCE(NULLIF(TRIM(LOWER(p_email)), ''), v_uid::TEXT || '@users.local'),
    COALESCE(NULLIF(TRIM(p_full_name), ''), 'เจ้าของร้าน'),
    NOW()
  )
  ON CONFLICT (id) DO UPDATE
    SET full_name = COALESCE(NULLIF(EXCLUDED.full_name, ''), public.profiles.full_name),
        updated_at = NOW();

  INSERT INTO public.stores (owner_id, name, slug, store_type)
  VALUES (v_uid, TRIM(p_name), TRIM(p_slug), COALESCE(NULLIF(TRIM(p_store_type), ''), 'grocery'))
  RETURNING * INTO v_store;

  INSERT INTO public.store_members (store_id, user_id, role_code, active)
  VALUES (v_store.id, v_uid, 'store_owner', TRUE)
  ON CONFLICT (store_id, user_id) DO NOTHING;

  INSERT INTO public.branches (store_id, name, code, is_primary)
  VALUES (v_store.id, 'สาขาหลัก', 'MAIN', TRUE);

  INSERT INTO public.subscriptions (store_id, plan_code, status)
  VALUES (v_store.id, 'free', 'active')
  ON CONFLICT (store_id) DO NOTHING;

  RETURN v_store;
END;
$$;
