-- Apply after 006. Keep tenth-gram precision across checkout, stock and refunds.
BEGIN;
ALTER TABLE public.store_products ALTER COLUMN stock_quantity TYPE NUMERIC(15,4);
ALTER TABLE public.inventory_movements ALTER COLUMN qty_base_delta TYPE NUMERIC(15,4);
ALTER TABLE public.sale_items ALTER COLUMN qty_sold TYPE NUMERIC(15,4),
  ALTER COLUMN qty_base_deducted TYPE NUMERIC(15,4);
ALTER TABLE public.sales ADD COLUMN IF NOT EXISTS track_stock BOOLEAN NOT NULL DEFAULT true,
  ADD COLUMN IF NOT EXISTS payment_parts JSONB NOT NULL DEFAULT '[]',
  ADD COLUMN IF NOT EXISTS reversed_at TIMESTAMPTZ;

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
          WHERE id=prod_id AND store_id=p_store_id;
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

-- Keep legacy clients on the same transaction and stock precision.
CREATE OR REPLACE FUNCTION public.record_sale_atomic(
  p_store_id UUID, p_idempotency_key TEXT, p_bill_number TEXT, p_discount_satang BIGINT,
  p_payment_method TEXT, p_cash_received_satang BIGINT, p_change_satang BIGINT,
  p_cashier_name TEXT, p_items JSONB
) RETURNS JSONB LANGUAGE sql SECURITY INVOKER SET search_path = '' AS $$
  SELECT public.record_sale_beta($1,$2,$3,$4,$5,$6,$7,$8,$9,true,'[]'::jsonb,now())
$$;

CREATE OR REPLACE FUNCTION public.reverse_sale_beta(
  p_store_id UUID, p_sale_key TEXT, p_mode TEXT, p_reason TEXT, p_restock BOOLEAN
) RETURNS VOID LANGUAGE plpgsql SECURITY DEFINER SET search_path = '' AS $$
DECLARE
  bill public.sales%ROWTYPE;
  item RECORD;
BEGIN
  IF NOT public.has_store_role(p_store_id, ARRAY['store_owner','store_manager']) THEN
    RAISE EXCEPTION 'Forbidden' USING ERRCODE = '42501';
  END IF;
  IF p_mode NOT IN ('refunded','voided') OR coalesce(trim(p_reason),'') = '' THEN
    RAISE EXCEPTION 'Invalid reversal';
  END IF;
  SELECT * INTO STRICT bill FROM public.sales WHERE store_id=p_store_id AND idempotency_key=p_sale_key FOR UPDATE;
  IF bill.status = p_mode THEN RETURN; END IF;
  IF bill.status <> 'completed' THEN RAISE EXCEPTION 'Reversal conflict'; END IF;
  UPDATE public.sales SET status=p_mode,reversed_at=now(),void_reason=p_reason WHERE id=bill.id;
  INSERT INTO public.refunds(sale_id,store_id,refund_amount_satang,restock_items,reason,performed_by)
    VALUES(bill.id,p_store_id,bill.total_satang,p_restock AND bill.track_stock,p_reason,auth.uid());
  IF p_restock AND bill.track_stock THEN
    FOR item IN SELECT * FROM public.sale_items WHERE sale_id=bill.id AND store_id=p_store_id
        AND store_product_id IS NOT NULL ORDER BY store_product_id LOOP
      UPDATE public.store_products SET stock_quantity=stock_quantity+item.qty_base_deducted,updated_at=now()
        WHERE store_id=p_store_id AND id=item.store_product_id;
      IF NOT FOUND THEN RAISE EXCEPTION 'Unknown store product'; END IF;
      INSERT INTO public.inventory_movements(store_id,store_product_id,movement_type,qty_base_delta,
        unit_cost_satang,reference_id,reason,performed_by)
        VALUES(p_store_id,item.store_product_id,'refund',item.qty_base_deducted,
          item.unit_cost_satang_snapshot,bill.bill_number,p_reason,auth.uid());
    END LOOP;
  END IF;
END $$;

REVOKE EXECUTE ON FUNCTION public.record_sale_beta(UUID,TEXT,TEXT,BIGINT,TEXT,BIGINT,BIGINT,TEXT,JSONB,BOOLEAN,JSONB,TIMESTAMPTZ),
 public.reverse_sale_beta(UUID,TEXT,TEXT,TEXT,BOOLEAN) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.record_sale_beta(UUID,TEXT,TEXT,BIGINT,TEXT,BIGINT,BIGINT,TEXT,JSONB,BOOLEAN,JSONB,TIMESTAMPTZ),
 public.reverse_sale_beta(UUID,TEXT,TEXT,TEXT,BOOLEAN) TO authenticated;
COMMIT;
