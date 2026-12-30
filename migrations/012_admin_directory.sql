BEGIN;
CREATE TABLE IF NOT EXISTS public.operator_notes(
 store_id uuid PRIMARY KEY REFERENCES public.stores ON DELETE CASCADE,
 body text NOT NULL CHECK(length(body)<=2000), revision int NOT NULL DEFAULT 1,
 editor uuid NOT NULL, edited timestamptz NOT NULL DEFAULT now());
CREATE TABLE IF NOT EXISTS public.daily_visits(
 day date NOT NULL, device uuid NOT NULL, hits integer NOT NULL DEFAULT 1,
 PRIMARY KEY(day,device));
ALTER TABLE public.operator_notes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.daily_visits ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.operator_notes,public.daily_visits FROM PUBLIC,anon,authenticated;

CREATE OR REPLACE FUNCTION public.visit_web(p_device uuid) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
DECLARE d date:=(now() AT TIME ZONE 'Asia/Bangkok')::date;
BEGIN
 INSERT INTO public.daily_visits(day,device) VALUES(d,p_device)
 ON CONFLICT(day,device) DO UPDATE SET hits=public.daily_visits.hits+1;
 DELETE FROM public.daily_visits WHERE day<d-29;
END $$;
REVOKE ALL ON FUNCTION public.visit_web(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION public.visit_web(uuid) TO anon,authenticated;

CREATE OR REPLACE FUNCTION public.admin_note_store(p_store uuid,p_body text,p_rev int) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path='' AS $$
BEGIN
 IF NOT public.is_platform_admin() OR auth.jwt()->>'aal' IS DISTINCT FROM 'aal2' THEN RAISE insufficient_privilege; END IF;
 IF p_rev=0 THEN
 INSERT INTO public.operator_notes(store_id,body,editor) VALUES(p_store,p_body,auth.uid()) ON CONFLICT DO NOTHING;
 ELSE
 UPDATE public.operator_notes SET body=p_body,revision=revision+1,edited=now(),editor=auth.uid()
 WHERE store_id=p_store AND revision=p_rev;
 END IF;
 IF NOT FOUND THEN RAISE no_data_found; END IF;
 RETURN jsonb_build_object('revision',p_rev+1);
END $$;

CREATE OR REPLACE FUNCTION public.admin_directory(p_search text DEFAULT '',p_page int DEFAULT 0) RETURNS jsonb
LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' AS $$
DECLARE d date:=(now() AT TIME ZONE 'Asia/Bangkok')::date;
BEGIN
 IF NOT public.is_platform_admin() OR auth.jwt()->>'aal' IS DISTINCT FROM 'aal2' THEN RAISE insufficient_privilege; END IF;
 RETURN (WITH accounts AS (
 SELECT u.id,u.email,u.email_confirmed_at IS NOT NULL confirmed,p.full_name,p.created_at,
 (SELECT count(*) FROM public.stores s WHERE s.owner_id=u.id) shops
 FROM auth.users u LEFT JOIN public.profiles p ON p.id=u.id
 WHERE strpos(lower(concat_ws(' ',u.email,p.full_name,u.id)),lower(trim(p_search)))>0 OR EXISTS(
 SELECT FROM public.stores s WHERE s.owner_id=u.id AND strpos(lower(concat_ws(' ',s.name,s.slug,s.id)),lower(trim(p_search)))>0)
 ), page AS (SELECT * FROM accounts ORDER BY created_at DESC NULLS LAST,id LIMIT 15 OFFSET greatest(p_page,0)*15)
 SELECT jsonb_build_object(
 'registered',(SELECT count(*) FROM auth.users),
 'confirmed',(SELECT count(*) FROM auth.users WHERE email_confirmed_at IS NOT NULL),
 'owners',(SELECT count(distinct owner_id) FROM public.stores),
 'stores',(SELECT count(*) FROM public.stores),
 'matches',(SELECT count(*) FROM accounts),
 'traffic',(SELECT jsonb_agg(t ORDER BY t.day DESC) FROM (
 SELECT day,count(*) visitors,sum(hits) views FROM public.daily_visits WHERE day BETWEEN d-29 AND d GROUP BY day)t),
 'today',d,
 'accounts',coalesce((SELECT jsonb_agg(to_jsonb(a)||jsonb_build_object('stores',
 (SELECT jsonb_agg(jsonb_build_object(
 'id',s.id,'name',s.name,'slug',s.slug,'type',s.store_type,'opened',s.created_at,
 'note',n.body,'revision',coalesce(n.revision,0),'edited',n.edited,
 'products',(SELECT count(*) FROM public.store_products WHERE store_id=s.id),
 'members',(SELECT count(*) FROM public.customers WHERE store_id=s.id),
 'sales',(SELECT jsonb_build_object('count',count(*),'gross',sum(total_satang),'last',max(created_at)) FROM public.sales WHERE store_id=s.id),
 'refunds',(SELECT sum(refund_amount_satang) FROM public.refunds WHERE store_id=s.id),
 'expenses',(SELECT sum(amount_satang) FROM public.expenses WHERE store_id=s.id),
 'tickets',(SELECT count(*) FROM public.support_tickets WHERE store_id=s.id),
 'orders',(SELECT count(*) FROM public.online_orders WHERE store_id=s.id),
 'activeShifts',(SELECT count(*) FROM public.shifts WHERE store_id=s.id AND closed_at IS NULL),
 'movements',(SELECT count(*) FROM public.inventory_movements WHERE store_id=s.id)
 ) ORDER BY s.name,s.id) FROM public.stores s LEFT JOIN public.operator_notes n ON n.store_id=s.id WHERE s.owner_id=a.id))
 ORDER BY a.created_at DESC NULLS LAST,a.id) FROM page a),'[]'::jsonb)));
END $$;
REVOKE ALL ON FUNCTION public.admin_directory(text,int),public.admin_note_store(uuid,text,int) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.admin_directory(text,int),public.admin_note_store(uuid,text,int) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;
