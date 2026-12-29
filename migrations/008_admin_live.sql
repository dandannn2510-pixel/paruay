-- Apply after 007. Only the change counter is published. Ticket and merchant rows
-- remain behind the existing, verified-admin RPCs.
BEGIN;
SET LOCAL lock_timeout = '3s';
CREATE TABLE IF NOT EXISTS public.admin_live_signal (
  topic text PRIMARY KEY CHECK (topic IN ('feedback','overview','quota')),
  revision bigint NOT NULL DEFAULT 0
);
ALTER TABLE public.admin_live_signal ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_live_signal FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.admin_live_signal TO authenticated;
DROP POLICY IF EXISTS admin_signal_read ON public.admin_live_signal;
CREATE POLICY admin_signal_read ON public.admin_live_signal FOR SELECT TO authenticated
  USING ((SELECT public.is_platform_admin()));
INSERT INTO public.admin_live_signal(topic) VALUES ('feedback'),('overview'),('quota') ON CONFLICT DO NOTHING;

CREATE OR REPLACE FUNCTION public.notify_admin_change()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
BEGIN
  -- Never queue checkouts behind the dashboard. The next refresh also reconciles
  -- missed signals. A notification failure must not roll back a sale.
  UPDATE public.admin_live_signal SET revision = revision + 1
    WHERE topic = (SELECT topic FROM public.admin_live_signal WHERE topic = TG_ARGV[0] FOR UPDATE SKIP LOCKED);
  RETURN NULL;
EXCEPTION WHEN OTHERS THEN
  RAISE WARNING 'Unable to notify admin (%)', SQLSTATE;
  RETURN NULL;
END $$;
REVOKE ALL ON FUNCTION public.notify_admin_change() FROM PUBLIC, anon, authenticated;
DO $setup$
DECLARE t text; channel text;
BEGIN
  FOREACH t IN ARRAY ARRAY['support_tickets','sales','profiles','stores','store_products','beta_ai_counters'] LOOP
    channel := CASE t WHEN 'support_tickets' THEN 'feedback' WHEN 'beta_ai_counters' THEN 'quota' ELSE 'overview' END;
    EXECUTE format('CREATE OR REPLACE TRIGGER paruay_signal_admin AFTER INSERT OR UPDATE OR DELETE ON public.%I FOR EACH STATEMENT EXECUTE FUNCTION public.notify_admin_change(%L)', t, channel);
  END LOOP;
  IF EXISTS (SELECT FROM pg_publication WHERE pubname = 'supabase_realtime') AND
     NOT EXISTS (SELECT FROM pg_publication_tables WHERE pubname = 'supabase_realtime'
        AND schemaname = 'public' AND tablename = 'admin_live_signal') THEN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.admin_live_signal;
  END IF;
END $setup$;
NOTIFY pgrst, 'reload schema';
COMMIT;
SELECT count(*) AS signals, (SELECT count(*) FROM pg_trigger WHERE tgname='paruay_signal_admin') AS triggers,
  EXISTS (SELECT FROM pg_publication_tables WHERE pubname='supabase_realtime' AND schemaname='public' AND tablename='admin_live_signal') AS published,
  has_table_privilege('anon','public.admin_live_signal','SELECT') AS public_read,
  has_table_privilege('authenticated','public.admin_live_signal','UPDATE') AS client_write
FROM public.admin_live_signal;
