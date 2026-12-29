                     -- ============================================================================
-- PARUAY POS SaaS — Migration 003: Fix Schema/Table/Function GRANTs & get_my_stores RPC
-- Fixes PostgreSQL error 42501 ("permission denied for table stores / system_health")
-- on Supabase projects created with Publishable keys where SQL-created tables do not
-- automatically grant privileges to `authenticated` and `anon` roles.
--
-- SECURITY NOTE:
--   All tenant tables have Row Level Security (RLS) ENABLED (from Migration 001 & 002),
--   so granting table privileges to `authenticated` ONLY permits rows allowed by RLS policies.
-- Safe to run multiple times (idempotent).
-- ============================================================================

-- 1. Schema usage for API roles
GRANT USAGE ON SCHEMA public TO anon, authenticated;

-- 2. Public read-only tables (health check for /api/keepalive + verified global catalog + online storefront)
GRANT SELECT ON public.system_health TO anon, authenticated;
GRANT SELECT ON public.global_products TO anon, authenticated;
GRANT SELECT ON public.stores TO anon;
GRANT SELECT ON public.store_products TO anon;

-- 3. Authenticated role table & sequence privileges (strictly enforced by RLS policies!)
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO authenticated;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO authenticated;
GRANT EXECUTE ON ALL FUNCTIONS IN SCHEMA public TO authenticated;

-- 4. Ensure future tables/functions also inherit proper grants
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT USAGE, SELECT ON SEQUENCES TO authenticated;
ALTER DEFAULT PRIVILEGES IN SCHEMA public
  GRANT EXECUTE ON FUNCTIONS TO authenticated;

-- 5. Enable RLS on system_health with safe public read policy (for /api/keepalive)
ALTER TABLE public.system_health ENABLE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS "system_health_public_read" ON public.system_health;
CREATE POLICY "system_health_public_read" ON public.system_health
  FOR SELECT
  USING (TRUE);

-- 6. Reliable cross-device store loader RPC (returns every store owned by or assigned to auth.uid())
CREATE OR REPLACE FUNCTION public.get_my_stores()
RETURNS TABLE (
  id UUID,
  owner_id UUID,
  name TEXT,
  slug TEXT,
  store_type TEXT,
  tagline TEXT,
  phone TEXT,
  address TEXT,
  line_id TEXT,
  open_hours TEXT,
  online_store_enabled BOOLEAN,
  role_code TEXT,
  created_at TIMESTAMPTZ
)
LANGUAGE SQL
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT DISTINCT ON (s.id)
    s.id,
    s.owner_id,
    s.name,
    s.slug,
    s.store_type,
    s.tagline,
    s.phone,
    s.address,
    s.line_id,
    s.open_hours,
    s.online_store_enabled,
    COALESCE(sm.role_code, CASE WHEN s.owner_id = auth.uid() THEN 'store_owner' ELSE 'cashier' END) AS role_code,
    s.created_at
  FROM public.stores s
  LEFT JOIN public.store_members sm
    ON sm.store_id = s.id AND sm.user_id = auth.uid() AND sm.active = TRUE
  WHERE s.owner_id = auth.uid() OR sm.user_id = auth.uid()
  ORDER BY s.id, s.created_at ASC;
$$;

GRANT EXECUTE ON FUNCTION public.get_my_stores() TO authenticated;
GRANT EXECUTE ON FUNCTION public.create_store_with_owner(TEXT, TEXT, TEXT, TEXT, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.record_sale_atomic(UUID, TEXT, TEXT, BIGINT, TEXT, BIGINT, BIGINT, TEXT, JSONB) TO authenticated;
