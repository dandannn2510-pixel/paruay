-- Apply after 001–004. Promote a trusted, verified user by the UUID from
-- Supabase Authentication, NEVER by an address entered in public.profiles.
-- UPDATE public.profiles p SET is_platform_admin = true FROM auth.users u
-- WHERE u.id = p.id AND u.email_confirmed_at IS NOT NULL AND u.id = '<verified-UUID>';
BEGIN;

-- A client may upsert its own profile, but never set administrative privileges.
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.profiles FROM PUBLIC, anon, authenticated;
GRANT INSERT (id, email, full_name, phone, updated_at),
      UPDATE (id, email, full_name, phone, updated_at) ON public.profiles TO authenticated;
DROP POLICY IF EXISTS profiles_self_update ON public.profiles;
CREATE POLICY profiles_self_update ON public.profiles FOR UPDATE TO authenticated
  USING (id = auth.uid()) WITH CHECK (id = auth.uid());

CREATE OR REPLACE FUNCTION public.is_platform_admin()
RETURNS BOOLEAN LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT EXISTS (
    SELECT 1 FROM public.profiles p JOIN auth.users u ON u.id = p.id
    WHERE p.id = auth.uid() AND p.is_platform_admin AND u.email_confirmed_at IS NOT NULL
  )
$$;

-- 003 grants table privileges broadly. Unused private tables in 001 had no
-- row-level policies. Keep them inaccessible to clients until explicitly used.
ALTER TABLE public.purchase_orders ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.purchase_items ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.cash_registers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sync_operations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.product_reviews ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.purchase_orders, public.purchase_items, public.cash_registers,
  public.sync_operations, public.notifications, public.product_submissions,
  public.product_reviews FROM PUBLIC, anon, authenticated;
REVOKE INSERT, UPDATE, DELETE, TRUNCATE ON public.roles, public.permissions,
  public.subscription_plans, public.product_categories, public.product_sources,
  public.product_barcodes FROM PUBLIC, anon, authenticated;

-- Expose only the public shop fields. Even for published stores, a SELECT *
-- against the base table must not disclose internal IDs, PINs or payment details.
DROP POLICY IF EXISTS stores_member_select ON public.stores;
CREATE POLICY stores_member_select ON public.stores FOR SELECT TO authenticated
  USING (owner_id = auth.uid() OR public.is_store_member(id));
REVOKE SELECT ON public.stores, public.store_products FROM PUBLIC, anon;

CREATE OR REPLACE FUNCTION public.public_store_by_slug(p_slug TEXT)
RETURNS TABLE (id UUID, name TEXT, slug TEXT, tagline TEXT, open_hours TEXT, phone TEXT, line_id TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT s.id, s.name, s.slug, s.tagline, s.open_hours, s.phone, s.line_id
  FROM public.stores s WHERE s.online_store_enabled AND s.slug = p_slug
$$;
CREATE OR REPLACE FUNCTION public.public_store_catalog(p_store_id UUID)
RETURNS TABLE (id UUID, custom_name TEXT, category_id TEXT, selling_price_satang BIGINT,
  selling_unit TEXT, base_unit TEXT, is_weighted BOOLEAN, in_stock BOOLEAN, custom_image_url TEXT)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path = ''
AS $$
  SELECT p.id, p.custom_name, p.category_id, p.selling_price_satang, p.selling_unit,
    p.base_unit, p.is_weighted, p.stock_quantity > 0, p.custom_image_url
  FROM public.store_products p JOIN public.stores s ON s.id = p.store_id
  WHERE p.store_id = p_store_id AND s.online_store_enabled AND p.active_status AND p.publish_online
  ORDER BY p.custom_name, p.id
$$;
GRANT EXECUTE ON FUNCTION public.public_store_by_slug(TEXT), public.public_store_catalog(UUID)
  TO anon, authenticated;

-- Submissions are anonymous. Clients supply the same random id when retrying.
-- No direct read/update access, including internal notes, even for the reporter.
REVOKE ALL ON public.support_tickets FROM PUBLIC, anon, authenticated;
GRANT INSERT (id, ticket_type, severity, subject, message, reporter_name, contact_info,
              page_path, app_version, device_info) ON public.support_tickets TO anon, authenticated;
DROP POLICY IF EXISTS support_tickets_admin_select ON public.support_tickets;
DROP POLICY IF EXISTS support_tickets_admin_update ON public.support_tickets;
DROP POLICY IF EXISTS support_tickets_public_insert ON public.support_tickets;
CREATE POLICY support_tickets_public_insert ON public.support_tickets FOR INSERT TO anon, authenticated
  WITH CHECK (
    status = 'open' AND COALESCE(admin_note,'') = '' AND user_id IS NULL AND store_id IS NULL
    AND ticket_type IN ('bug','usability','feature','comment')
    AND severity IN ('low','normal','high')
    AND length(btrim(subject)) > 0 AND length(subject) <= 200
    AND length(btrim(message)) > 0 AND length(message) <= 5000
    AND length(coalesce(reporter_name,'')) <= 200 AND length(coalesce(contact_info,'')) <= 320
    AND length(coalesce(page_path,'')) <= 512 AND length(coalesce(app_version,'')) <= 64
    AND jsonb_typeof(device_info) = 'object' AND octet_length(device_info::text) <= 4096
  );

-- Keep 004 helpers behind the admin RPCs below.
REVOKE EXECUTE ON FUNCTION public.is_platform_admin(), public.admin_get_overview(),
  public.admin_list_tickets(), public.admin_update_ticket(UUID,TEXT,TEXT) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.is_platform_admin() TO authenticated;

CREATE INDEX IF NOT EXISTS idx_beta_ticket_created ON public.support_tickets(created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS idx_ticket_activity ON public.audit_logs(created_at DESC)
  WHERE entity_type = 'support_ticket';

CREATE OR REPLACE FUNCTION public.admin_beta_overview()
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Platform admin required' USING ERRCODE = '42501';
  END IF;
  RETURN public.admin_get_overview() || jsonb_build_object(
    'received7d', (SELECT count(*) FROM public.support_tickets WHERE created_at >= now() - interval '7 days'),
    'blockers7d', (SELECT count(*) FROM public.support_tickets
      WHERE severity = 'high' AND created_at >= now() - interval '7 days'),
    'issuesByPage', (SELECT coalesce(jsonb_agg(u), '[]'::jsonb) FROM (
      SELECT page_path AS page, count(*) AS count FROM public.support_tickets
      WHERE status IN ('open','in_progress') AND page_path ~ '^[a-zA-Z_]{1,40}$'
      GROUP BY page_path ORDER BY count(*) DESC, page_path LIMIT 8
    ) u),
    'urgent', (SELECT count(*) FROM public.support_tickets
      WHERE status IN ('open','in_progress') AND severity = 'high'),
    'waiting', (SELECT count(*) FROM public.support_tickets
      WHERE status IN ('open','in_progress') AND created_at < now() - interval '48 hours'),
    'unresolvedByType', (SELECT coalesce(jsonb_object_agg(t.ticket_type, t.n), '{}'::jsonb)
      FROM (SELECT ticket_type, count(*) AS n FROM public.support_tickets
            WHERE status IN ('open','in_progress') GROUP BY ticket_type) t),
    'activity', (SELECT coalesce(jsonb_agg(a), '[]'::jsonb) FROM (
      SELECT l.id, l.created_at, l.entity_id, p.full_name, l.metadata->>'status' AS status
      FROM public.audit_logs l LEFT JOIN public.profiles p ON p.id = l.actor_id
      WHERE l.entity_type = 'support_ticket' AND l.action = 'ticket_updated'
      ORDER BY l.created_at DESC LIMIT 20
    ) a)
  );
END
$$;

-- Search on the server so old, unresolved problems never fall off a recent-200 list.
CREATE OR REPLACE FUNCTION public.admin_beta_inbox(
  p_search TEXT DEFAULT '', p_status TEXT DEFAULT '', p_type TEXT DEFAULT '',
  p_priority TEXT DEFAULT '', p_page INTEGER DEFAULT 1
)
RETURNS JSONB LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_search TEXT := lower(left(trim(coalesce(p_search,'')), 160));
  v_page INTEGER := greatest(1, least(p_page, 1000000));
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Platform admin required' USING ERRCODE = '42501';
  END IF;
  RETURN (
    WITH matches AS (
      SELECT t.id, t.created_at FROM public.support_tickets t
      WHERE (p_status = '' OR t.status = p_status OR
             (p_status = 'pending' AND t.status IN ('open','in_progress')))
        AND (p_type = '' OR t.ticket_type = p_type)
        AND (p_priority = '' OR t.severity = p_priority OR
             (p_priority = 'waiting' AND t.created_at < now() - interval '48 hours'))
        AND (v_search = '' OR strpos(lower(concat_ws(' ',t.id,t.subject,t.message,t.reporter_name,
             t.contact_info,t.reporter_email,t.page_path,t.device_info->>'view',t.admin_note)), v_search) > 0)
    ), batch AS (
      SELECT id FROM matches ORDER BY created_at DESC, id DESC LIMIT 20 OFFSET ((v_page - 1) * 20)
    )
    SELECT jsonb_build_object('total', (SELECT count(*) FROM matches),
      'tickets', coalesce(jsonb_agg(t ORDER BY t.created_at DESC, t.id DESC), '[]'::jsonb))
    FROM public.support_tickets t JOIN batch b ON b.id = t.id
  );
END
$$;

-- A stale editor cannot erase another operator's changes. Audit only the
-- reference and new status, never private notes, messages or contact details.
CREATE OR REPLACE FUNCTION public.admin_save_ticket(
  p_ticket_id UUID, p_status TEXT, p_admin_note TEXT, p_expected_updated_at TIMESTAMPTZ
)
RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = ''
AS $$
DECLARE
  v_ticket public.support_tickets;
BEGIN
  IF NOT public.is_platform_admin() THEN
    RAISE EXCEPTION 'Platform admin required' USING ERRCODE = '42501';
  END IF;
  IF p_status IS NULL OR length(p_admin_note) > 2000 THEN
    RAISE EXCEPTION 'Invalid ticket fields' USING ERRCODE = '22023';
  END IF;
  PERFORM 1 FROM public.support_tickets
    WHERE id = p_ticket_id AND updated_at = p_expected_updated_at FOR UPDATE;
  IF NOT FOUND THEN
    RAISE EXCEPTION 'Ticket changed' USING ERRCODE = 'P0002';
  END IF;
  v_ticket := public.admin_update_ticket(p_ticket_id, p_status, p_admin_note);
  INSERT INTO public.audit_logs(actor_id, action, entity_type, entity_id, metadata)
    VALUES (auth.uid(), 'ticket_updated', 'support_ticket', p_ticket_id::text, jsonb_build_object('status', p_status));
  RETURN to_jsonb(v_ticket);
END
$$;

REVOKE EXECUTE ON FUNCTION public.admin_beta_overview(),
  public.admin_beta_inbox(TEXT,TEXT,TEXT,TEXT,INTEGER), public.admin_save_ticket(UUID,TEXT,TEXT,TIMESTAMPTZ)
  FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_beta_overview(),
  public.admin_beta_inbox(TEXT,TEXT,TEXT,TEXT,INTEGER), public.admin_save_ticket(UUID,TEXT,TEXT,TIMESTAMPTZ)
  TO authenticated;

COMMIT;
