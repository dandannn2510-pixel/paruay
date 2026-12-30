-- Respect explicit negative stock opt-in after acquiring the row lock.
CREATE OR REPLACE FUNCTION public.record_sale_beta(
  p_store_id UUID, p_idempotency_key TEXT, p_bill_number TEXT, p_discount_satang BIGINT,
  p_payment_method TEXT, p_cash_received_satang BIGINT, p_change_satang BIGINT,
  p_cashier_name TEXT, p_items JSONB, p_track_stock BOOLEAN, p_payments JSONB, p_sold_at TIMESTAMPTZ
) RETURNS JSONB LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  bill_id UUID;
  subtotal BIGINT := 0;
  cogs BIGINT := 0;
  total BIGINT;
  incomplete BOOLEAN := false;
  item JSONB;
  prod_id UUID;
  qty NUMERIC(15,4);
  base_qty NUMERIC(15,4);
  cost BIGINT;
BEGIN
  IF NOT public.has_store_role(p_store_id, ARRAY['store_owner','store_manager','cashier']) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;
  IF coalesce(trim(p_idempotency_key),'') = '' OR jsonb_typeof(p_items) IS DISTINCT FROM 'array'
     OR jsonb_array_length(p_items) NOT BETWEEN 1 AND 1000 THEN
    RAISE EXCEPTION 'Invalid bill';
  END IF;
  PERFORM pg_advisory_xact_lock(hashtextextended(p_store_id::text || p_idempotency_key, 0));
  SELECT id INTO bill_id FROM public.sales
    WHERE store_id = p_store_id AND idempotency_key = p_idempotency_key;
  IF FOUND THEN RETURN jsonb_build_object('sale_id',bill_id,'duplicate',true); END IF;
  FOR item IN SELECT * FROM jsonb_array_elements(p_items) LOOP
    IF coalesce((item->>'line_total_satang')::bigint,-1)<0 THEN RAISE EXCEPTION 'Invalid line total'; END IF;
    subtotal := subtotal + (item->>'line_total_satang')::bigint;
  END LOOP;
  IF p_discount_satang NOT BETWEEN 0 AND subtotal THEN RAISE EXCEPTION 'Invalid discount'; END IF;
  total := subtotal - coalesce(p_discount_satang,0);
  IF jsonb_typeof(p_payments) IS DISTINCT FROM 'array' OR
    (jsonb_array_length(p_payments) > 0 AND (
      EXISTS (SELECT 1 FROM jsonb_array_elements(p_payments) p WHERE
        coalesce(p->>'method','') NOT IN ('cash','promptpay','credit','transfer') OR
        coalesce((p->>'amountSatang')::bigint,-1) < 0)
      OR (SELECT sum((p->>'amountSatang')::bigint) FROM jsonb_array_elements(p_payments) p) <> total))
    THEN RAISE EXCEPTION 'Invalid payment breakdown'; END IF;
  INSERT INTO public.sales(store_id,idempotency_key,bill_number,subtotal_satang,discount_satang,
    total_satang,payment_method,cash_received_satang,change_satang,cashier_id,cashier_name,
    track_stock,payment_parts,created_at)
  VALUES(p_store_id,p_idempotency_key,p_bill_number,subtotal,coalesce(p_discount_satang,0),total,
    p_payment_method,p_cash_received_satang,p_change_satang,auth.uid(),p_cashier_name,
    p_track_stock,p_payments,coalesce(p_sold_at,now())) RETURNING id INTO bill_id;

  FOR item IN SELECT value FROM jsonb_array_elements(p_items) ORDER BY value->>'store_product_id' LOOP
    prod_id := nullif(item->>'store_product_id','')::uuid;
    qty := coalesce((item->>'qty_sold')::numeric,0);
    base_qty := qty * coalesce((item->>'conversion_rate')::numeric,1);
    IF qty <= 0 OR base_qty <= 0 THEN RAISE EXCEPTION 'Invalid quantity'; END IF;
    cost := greatest(0,(item->>'unit_cost_satang')::bigint);
    IF prod_id IS NOT NULL THEN
      PERFORM 1 FROM public.store_products WHERE id=prod_id AND store_id=p_store_id FOR UPDATE;
      IF NOT FOUND THEN RAISE EXCEPTION 'Unknown store product'; END IF;
      IF p_track_stock THEN
        UPDATE public.store_products SET stock_quantity=stock_quantity-base_qty,updated_at=now()
          WHERE id=prod_id AND store_id=p_store_id
            AND (coalesce((item->>'allow_negative_stock')::boolean,false) OR stock_quantity>=base_qty);
        IF NOT FOUND THEN RAISE EXCEPTION 'Stock conflict'; END IF;
        INSERT INTO public.inventory_movements(store_id,store_product_id,movement_type,qty_base_delta,
          unit_cost_satang,reference_id,reason,performed_by)
          VALUES(p_store_id,prod_id,'sale',-base_qty,cost,p_bill_number,'ขายหน้าร้าน',auth.uid());
      END IF;
    END IF;
    incomplete := incomplete OR cost=0;
    cogs := cogs + round(cost * base_qty);
    INSERT INTO public.sale_items(sale_id,store_id,store_product_id,product_name_snapshot,
      unit_name,conversion_rate,qty_sold,qty_base_deducted,unit_cost_satang_snapshot,
      unit_price_satang_snapshot,item_discount_satang,line_total_satang,is_weighted)
    VALUES(bill_id,p_store_id,prod_id,coalesce(item->>'product_name','สินค้า'),coalesce(item->>'unit_name','ชิ้น'),
      coalesce((item->>'conversion_rate')::numeric,1),qty,base_qty,cost,
      coalesce((item->>'unit_price_satang')::bigint,0),coalesce((item->>'item_discount_satang')::bigint,0),
      (item->>'line_total_satang')::bigint,coalesce((item->>'is_weighted')::boolean,false));
  END LOOP;
  UPDATE public.sales SET cogs_satang=cogs,has_incomplete_cost=incomplete WHERE id=bill_id;
  RETURN jsonb_build_object('sale_id',bill_id,'duplicate',false,'total_satang',total);
END $$;
