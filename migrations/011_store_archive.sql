-- Same-store recovery. Never import credentials, grants, membership, billing or admin data.
BEGIN;
CREATE OR REPLACE FUNCTION public.archive_tables_v3() RETURNS text[]
LANGUAGE sql IMMUTABLE SET search_path='' AS $$
 SELECT ARRAY['store_products','product_units','inventory','inventory_lots','inventory_movements',
 'suppliers','purchase_orders','purchase_items','cash_registers','shifts','customers','sales',
 'sale_items','payments','refunds','expenses','loyalty_transactions','promotions','online_orders','online_order_items']
$$;
REVOKE ALL ON FUNCTION public.archive_tables_v3() FROM PUBLIC,anon,authenticated;

-- STABLE uses one snapshot across all reads. One scalar prevents REST row caps.
CREATE OR REPLACE FUNCTION public.export_shop_v3(p_store uuid)
RETURNS jsonb LANGUAGE plpgsql STABLE SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $$
DECLARE t text; part jsonb; data jsonb:='{}'; body text;
BEGIN
 IF NOT EXISTS(SELECT FROM public.stores WHERE id=p_store AND owner_id=auth.uid()) THEN
   RAISE EXCEPTION 'Owner required' USING ERRCODE='42501';
 END IF;
 FOREACH t IN ARRAY public.archive_tables_v3() LOOP
   IF t='purchase_items' THEN
     SELECT jsonb_agg(to_jsonb(i) ORDER BY i.id) INTO part FROM public.purchase_items i
     JOIN public.purchase_orders o ON o.id=i.purchase_order_id WHERE o.store_id=p_store;
   ELSIF t='online_order_items' THEN
     SELECT jsonb_agg(to_jsonb(i) ORDER BY i.id) INTO part FROM public.online_order_items i
     JOIN public.online_orders o ON o.id=i.online_order_id WHERE o.store_id=p_store;
   ELSE
     EXECUTE format('SELECT jsonb_agg(to_jsonb(r) ORDER BY r.id) FROM public.%I r WHERE r.store_id=$1',t)
       INTO part USING p_store;
   END IF;
   data:=data||jsonb_build_object(t,coalesce(part,'[]'::jsonb));
 END LOOP;
 body:=jsonb_build_object('store',p_store,'tables',data)::text;
 RETURN jsonb_build_object('body',body,'checksum',encode(sha256(convert_to(body,'UTF8')),'hex'));
END $$;

CREATE OR REPLACE FUNCTION public.restore_shop_v3(p_store uuid,p_archive jsonb)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path='' SET timezone='UTC' AS $$
DECLARE t text; data jsonb; part jsonb; existing jsonb; body text; fk record; invalid boolean;
BEGIN
 PERFORM 1 FROM public.stores WHERE id=p_store AND owner_id=auth.uid() FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'Owner required' USING ERRCODE='42501'; END IF;
 body:=p_archive->>'body';
 IF body IS NULL OR p_archive->>'checksum' IS DISTINCT FROM encode(sha256(convert_to(body,'UTF8')),'hex')
    OR body::jsonb->>'store' IS DISTINCT FROM p_store::text THEN
   RAISE EXCEPTION 'Invalid archive';
 END IF;
 data:=body::jsonb->'tables';
 existing:=(public.export_shop_v3(p_store)->>'body')::jsonb->'tables';
 IF existing IS DISTINCT FROM data THEN
   IF EXISTS(SELECT FROM jsonb_each(existing) e WHERE jsonb_array_length(e.value)>0) THEN
     RAISE EXCEPTION 'Destination not empty' USING ERRCODE='P0002';
   END IF;
   FOREACH t IN ARRAY public.archive_tables_v3() LOOP
     part:=data->t;
     IF jsonb_typeof(part) IS DISTINCT FROM 'array' THEN RAISE EXCEPTION 'Missing table'; END IF;
     IF jsonb_array_length(part)=0 THEN CONTINUE; END IF;
     IF t NOT IN ('purchase_items','online_order_items') AND EXISTS(
       SELECT FROM jsonb_array_elements(part) e WHERE e->>'store_id' IS DISTINCT FROM p_store::text
     ) THEN RAISE EXCEPTION 'Wrong store'; END IF;
     -- Check tenant of each foreign key, including detail tables without store_id.
     FOR fk IN SELECT a.attname col,ref.relname parent FROM pg_constraint c
       JOIN pg_class ref ON ref.oid=c.confrelid
       JOIN pg_attribute a ON a.attrelid=c.conrelid AND a.attnum=c.conkey[1]
       WHERE c.contype='f' AND c.conrelid=to_regclass('public.'||t)
         AND (ref.relname=ANY(public.archive_tables_v3()) OR ref.relname IN ('branches','profiles'))
     LOOP
       IF fk.parent='profiles' THEN
         SELECT EXISTS(SELECT FROM jsonb_array_elements(part) e WHERE e->>fk.col IS NOT NULL
           AND e->>fk.col<>auth.uid()::text AND NOT EXISTS(SELECT FROM public.store_members m
             WHERE m.store_id=p_store AND m.user_id=(e->>fk.col)::uuid)) INTO invalid;
       ELSE
         EXECUTE format('SELECT EXISTS(SELECT FROM jsonb_array_elements($1) e WHERE e->>%L IS NOT NULL
           AND NOT EXISTS(SELECT FROM public.%I p WHERE p.id=(e->>%L)::uuid AND p.store_id=$2))',
           fk.col,fk.parent,fk.col) INTO invalid USING part,p_store;
       END IF;
       IF invalid THEN RAISE EXCEPTION 'Invalid reference'; END IF;
     END LOOP;
     EXECUTE format('INSERT INTO public.%I SELECT * FROM jsonb_populate_recordset(NULL::public.%I,$1)',t,t) USING part;
   END LOOP;
   IF (public.export_shop_v3(p_store)->>'body')::jsonb->'tables' IS DISTINCT FROM data THEN
     RAISE EXCEPTION 'Restore verification failed';
   END IF;
 END IF;
 RETURN jsonb_build_object('verified',true,'products',jsonb_array_length(data->'store_products'),
    'sales',jsonb_array_length(data->'sales'));
END $$;
REVOKE ALL ON FUNCTION public.export_shop_v3(uuid), public.restore_shop_v3(uuid,jsonb) FROM PUBLIC,anon;
GRANT EXECUTE ON FUNCTION public.export_shop_v3(uuid), public.restore_shop_v3(uuid,jsonb) TO authenticated;
NOTIFY pgrst,'reload schema';
COMMIT;