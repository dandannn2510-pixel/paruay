BEGIN;
CREATE TABLE IF NOT EXISTS public.admin_access_events (
 id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 actor uuid NOT NULL, section text NOT NULL, target uuid, opened timestamptz NOT NULL DEFAULT clock_timestamp()
);
ALTER TABLE public.admin_access_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.admin_access_events FROM PUBLIC, anon, authenticated;
CREATE INDEX IF NOT EXISTS admin_access_recent ON public.admin_access_events(opened DESC);
-- Only log RPC scope, never queries, notes, names or contact details.
CREATE OR REPLACE FUNCTION public.log_admin_access(section_name text, ref uuid DEFAULT NULL)
RETURNS void LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF public.is_platform_admin() IS NOT TRUE OR auth.jwt()->>'aal' IS DISTINCT FROM 'aal2' THEN RAISE insufficient_privilege; END IF;
 INSERT INTO public.admin_access_events(actor,section,target) VALUES(auth.uid(),section_name,ref);
 DELETE FROM public.admin_access_events WHERE opened < now()-interval '90 days';
END $$;
REVOKE ALL ON FUNCTION public.log_admin_access(text,uuid) FROM PUBLIC,anon,authenticated;
-- Keep the existing RPC signatures and ACLs. Protect against duplicate instrumentation.
DO $install$
DECLARE r regprocedure; src text; label text; entry text;
BEGIN
 FOREACH r IN ARRAY ARRAY[
 'public.admin_beta_overview()'::regprocedure,
 'public.admin_beta_inbox(text,text,text,text,integer)'::regprocedure,
 'public.admin_directory(text,integer)'::regprocedure,
 'public.admin_note_store(uuid,text,integer)'::regprocedure,
 'public.admin_save_ticket(uuid,text,text,timestamptz)'::regprocedure,
 'public.beta_ai_usage_today()'::regprocedure] LOOP
 SELECT proname,pg_get_functiondef(oid) INTO STRICT label,src FROM pg_proc WHERE oid=r;
 IF strpos(src,'PERFORM public.log_admin_access(')>0 THEN CONTINUE; END IF;
 entry:=format('PERFORM public.log_admin_access(%L,%s);',label,
 CASE label WHEN 'admin_note_store' THEN 'p_store' WHEN 'admin_save_ticket' THEN 'p_ticket_id' ELSE 'NULL' END);
 IF strpos(src,'BEGIN')=0 THEN RAISE EXCEPTION 'Unknown routine %',label; END IF;
 EXECUTE regexp_replace(replace(src,'STABLE','VOLATILE'),'BEGIN','BEGIN '||entry);
 END LOOP;
END $install$;
CREATE OR REPLACE FUNCTION public.admin_access_recent()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 PERFORM public.log_admin_access('admin_access_recent');
 RETURN (SELECT coalesce(jsonb_agg(t),'[]'::jsonb) FROM
 (SELECT id,actor,section,target,opened FROM public.admin_access_events ORDER BY opened DESC LIMIT 100)t);
END $$;
REVOKE ALL ON FUNCTION public.admin_access_recent() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.admin_access_recent() TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
