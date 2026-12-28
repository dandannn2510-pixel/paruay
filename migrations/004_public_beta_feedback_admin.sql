-- ============================================================================
-- PARUAY POS SaaS — Migration 004: Public Beta Feedback & Platform Admin RPCs
--
-- Features:
--   1. Extends `public.support_tickets` to collect Public Beta bug reports,
--      usability feedback, and feature suggestions from both logged-in users
--      and anonymous visitors (INSERT-only for public; SELECT/UPDATE for Admins only).
--   2. Adds `public.is_platform_admin()` helper verified server-side.
--   3. Adds Least-Privilege Admin RPCs:
--        - `admin_get_overview()` — aggregate SaaS metrics, store/user counts
--          (NEVER exposes private cost prices, profit margins, or customer phones!)
--        - `admin_list_tickets()` — full feedback/bug inbox for triage
--        - `admin_update_ticket()` — update status & internal admin note
--   4. Safe & idempotent (can be re-run without destroying existing data).
--
-- AFTER RUNNING THIS FILE, promote your own owner account to Platform Admin:
--   UPDATE public.profiles SET is_platform_admin = TRUE WHERE email = 'your-email@gmail.com';
-- ============================================================================

-- 1. Extend support_tickets cleanly
CREATE TABLE IF NOT EXISTS public.support_tickets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  store_id UUID REFERENCES public.stores(id) ON DELETE SET NULL,
  user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
  subject TEXT NOT NULL,
  message TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'open',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

ALTER TABLE public.support_tickets ADD COLUMN IF NOT EXISTS ticket_type TEXT NOT NULL DEFAULT 'bug'; -- bug | usability | feature | comment
ALTER TABLE public.support_tickets ADD COLUMN IF NOT EXISTS severity TEXT NOT NULL DEFAULT 'normal'; -- low | normal | high
ALTER TABLE public.support_tickets ADD COLUMN IF NOT EXISTS reporter_name TEXT DEFAULT '';
ALTER TABLE public.support_tickets ADD COLUMN IF NOT EXISTS reporter_email TEXT DEFAULT '';
ALTER TABLE public.support_tickets ADD COLUMN IF NOT EXISTS contact_info TEXT DEFAULT '';
ALTER TABLE public.support_tickets ADD COLUMN IF NOT EXISTS page_path TEXT DEFAULT '';
ALTER TABLE public.support_tickets ADD COLUMN IF NOT EXISTS app_version TEXT DEFAULT 'beta-2.0';
ALTER TABLE public.support_tickets ADD COLUMN IF NOT EXISTS device_info JSONB NOT NULL DEFAULT '{}'::jsonb;
ALTER TABLE public.support_tickets ADD COLUMN IF NOT EXISTS admin_note TEXT DEFAULT '';
ALTER TABLE public.support_tickets ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ;
ALTER TABLE public.support_tickets ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW();

CREATE INDEX IF NOT EXISTS idx_support_tickets_status_created
  ON public.support_tickets(status, created_at DESC);

-- 2. Platform Admin helper (verified exclusively against public.profiles in DB)
CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS BOOLEAN
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT COALESCE(
    (SELECT p.is_platform_admin FROM public.profiles p WHERE p.id = auth.uid()),
    FALSE
  );
$$;

-- 3. RLS policies for support_tickets
ALTER TABLE public.support_tickets ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS "support_tickets_public_insert" ON public.support_tickets;
CREATE POLICY "support_tickets_public_insert" ON public.support_tickets
  FOR INSERT
  TO anon, authenticated
  WITH CHECK (
    status = 'open'
    AND LENGTH(TRIM(subject)) > 0
    AND LENGTH(TRIM(message)) > 0
  );

DROP POLICY IF EXISTS "support_tickets_admin_select" ON public.support_tickets;
CREATE POLICY "support_tickets_admin_select" ON public.support_tickets
  FOR SELECT
  TO authenticated
  USING (public.is_platform_admin() OR user_id = auth.uid());

DROP POLICY IF EXISTS "support_tickets_admin_update" ON public.support_tickets;
CREATE POLICY "support_tickets_admin_update" ON public.support_tickets
  FOR UPDATE
  TO authenticated
  USING (public.is_platform_admin())
  WITH CHECK (public.is_platform_admin());

-- Allow anon visitors to submit feedback safely
GRANT INSERT ON public.support_tickets TO anon;
GRANT SELECT, INSERT, UPDATE ON public.support_tickets TO authenticated;

-- 4. Admin Overview RPC (Least Privilege — aggregate stats & non-sensitive store directory)
CREATE OR REPLACE FUNCTION public.admin_get_overview()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_total_users BIGINT;
  v_total_stores BIGINT;
  v_active_stores_7d BIGINT;
  v_total_products BIGINT;
  v_total_sales BIGINT;
  v_today_sales BIGINT;
  v_open_tickets BIGINT;
  v_in_progress_tickets BIGINT;
  v_resolved_tickets BIGINT;
  v_recent_users JSONB;
  v_recent_stores JSONB;
  v_daily_signups JSONB;
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Forbidden: platform admin only';
  END IF;

  SELECT COUNT(*) INTO v_total_users FROM public.profiles;
  SELECT COUNT(*) INTO v_total_stores FROM public.stores;
  SELECT COUNT(DISTINCT store_id) INTO v_active_stores_7d
  FROM public.sales
  WHERE created_at >= NOW() - INTERVAL '7 days';

  SELECT COUNT(*) INTO v_total_products FROM public.store_products;
  SELECT COUNT(*) INTO v_total_sales FROM public.sales;
  SELECT COUNT(*) INTO v_today_sales
  FROM public.sales
  WHERE (created_at AT TIME ZONE 'Asia/Bangkok')::date = (NOW() AT TIME ZONE 'Asia/Bangkok')::date;

  SELECT COUNT(*) INTO v_open_tickets FROM public.support_tickets WHERE status = 'open';
  SELECT COUNT(*) INTO v_in_progress_tickets FROM public.support_tickets WHERE status = 'in_progress';
  SELECT COUNT(*) INTO v_resolved_tickets FROM public.support_tickets WHERE status IN ('resolved', 'closed');

  SELECT COALESCE(jsonb_agg(row_to_json(u)), '[]'::jsonb) INTO v_recent_users
  FROM (
    SELECT
      p.id,
      p.email,
      p.full_name,
      p.is_platform_admin,
      p.created_at,
      (SELECT COUNT(*) FROM public.stores s WHERE s.owner_id = p.id) AS store_count
    FROM public.profiles p
    ORDER BY p.created_at DESC
    LIMIT 30
  ) u;

  SELECT COALESCE(jsonb_agg(row_to_json(st)), '[]'::jsonb) INTO v_recent_stores
  FROM (
    SELECT
      s.id,
      s.name,
      s.slug,
      s.store_type,
      s.online_store_enabled,
      s.created_at,
      p.email AS owner_email,
      (SELECT COUNT(*) FROM public.store_products sp WHERE sp.store_id = s.id) AS product_count,
      (SELECT COUNT(*) FROM public.sales sa WHERE sa.store_id = s.id) AS bill_count,
      (SELECT MAX(sa.created_at) FROM public.sales sa WHERE sa.store_id = s.id) AS last_sale_at
    FROM public.stores s
    LEFT JOIN public.profiles p ON p.id = s.owner_id
    ORDER BY s.created_at DESC
    LIMIT 50
  ) st;

  SELECT COALESCE(jsonb_agg(row_to_json(d)), '[]'::jsonb) INTO v_daily_signups
  FROM (
    SELECT
      TO_CHAR(day_series::date, 'YYYY-MM-DD') AS day,
      COALESCE((
        SELECT COUNT(*) FROM public.profiles p
        WHERE (p.created_at AT TIME ZONE 'Asia/Bangkok')::date = day_series::date
      ), 0) AS users,
      COALESCE((
        SELECT COUNT(*) FROM public.stores s
        WHERE (s.created_at AT TIME ZONE 'Asia/Bangkok')::date = day_series::date
      ), 0) AS stores
    FROM generate_series(
      (NOW() AT TIME ZONE 'Asia/Bangkok')::date - INTERVAL '13 days',
      (NOW() AT TIME ZONE 'Asia/Bangkok')::date,
      INTERVAL '1 day'
    ) AS day_series
    ORDER BY day_series ASC
  ) d;

  RETURN jsonb_build_object(
    'totalUsers', v_total_users,
    'totalStores', v_total_stores,
    'activeStores7d', v_active_stores_7d,
    'totalProducts', v_total_products,
    'totalSalesBills', v_total_sales,
    'todaySalesBills', v_today_sales,
    'openTickets', v_open_tickets,
    'inProgressTickets', v_in_progress_tickets,
    'resolvedTickets', v_resolved_tickets,
    'recentUsers', v_recent_users,
    'recentStores', v_recent_stores,
    'dailySignups', v_daily_signups,
    'generatedAt', NOW()
  );
END;
$$;

-- 5. Admin Feedback Ticket Inbox RPCs
CREATE OR REPLACE FUNCTION public.admin_list_tickets()
RETURNS SETOF public.support_tickets
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Forbidden: platform admin only';
  END IF;

  RETURN QUERY
    SELECT *
    FROM public.support_tickets
    ORDER BY created_at DESC
    LIMIT 200;
END;
$$;

CREATE OR REPLACE FUNCTION public.admin_update_ticket(
  p_ticket_id UUID,
  p_status TEXT,
  p_admin_note TEXT DEFAULT ''
)
RETURNS public.support_tickets
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  v_row public.support_tickets;
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Forbidden: platform admin only';
  END IF;

  IF p_status NOT IN ('open', 'in_progress', 'resolved', 'closed') THEN
    RAISE EXCEPTION 'Invalid ticket status';
  END IF;

  UPDATE public.support_tickets
  SET status = p_status,
      admin_note = COALESCE(p_admin_note, admin_note),
      resolved_at = CASE WHEN p_status IN ('resolved', 'closed') THEN COALESCE(resolved_at, NOW()) ELSE NULL END,
      updated_at = NOW()
  WHERE id = p_ticket_id
  RETURNING * INTO v_row;

  RETURN v_row;
END;
$$;

GRANT EXECUTE ON FUNCTION public.is_platform_admin() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_get_overview() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_list_tickets() TO authenticated;
GRANT EXECUTE ON FUNCTION public.admin_update_ticket(UUID, TEXT, TEXT) TO authenticated;
