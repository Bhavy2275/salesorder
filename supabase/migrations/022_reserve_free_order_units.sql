-- Free units are part of the physical order quantity even though they do not
-- increase the bill subtotal. Reserve, sell, and release them with paid units.
ALTER TABLE public.order_items
  DROP CONSTRAINT IF EXISTS order_items_quantity_check;
ALTER TABLE public.order_items
  DROP CONSTRAINT IF EXISTS order_items_paid_or_free_quantity_check;
ALTER TABLE public.order_items
  ADD CONSTRAINT order_items_paid_or_free_quantity_check
  CHECK (quantity >= 0 AND (quantity > 0 OR free_qty > 0));

CREATE OR REPLACE FUNCTION public.create_order_with_items(
  p_salesperson_id UUID,
  p_client_id UUID,
  p_manager_id UUID,
  p_delivery_address JSONB,
  p_delivery_date DATE,
  p_payment_terms payment_terms,
  p_notes TEXT,
  p_local_draft_id TEXT,
  p_created_offline BOOLEAN,
  p_subtotal NUMERIC,
  p_total_gst NUMERIC,
  p_discount_amount NUMERIC,
  p_grand_total NUMERIC,
  p_items JSONB
)
RETURNS orders AS $$
DECLARE
  v_order orders;
  v_item JSONB;
  v_product products;
  v_paid_qty INTEGER;
  v_free_qty INTEGER;
  v_reserved_qty INTEGER;
BEGIN
  INSERT INTO orders (
    salesperson_id, client_id, manager_id, status,
    delivery_address, delivery_date, payment_terms,
    notes, local_draft_id, created_offline,
    subtotal, total_gst, discount_amount, grand_total, placed_at
  ) VALUES (
    p_salesperson_id, p_client_id, p_manager_id, 'placed',
    p_delivery_address, p_delivery_date, p_payment_terms,
    p_notes, p_local_draft_id, p_created_offline,
    p_subtotal, p_total_gst, p_discount_amount, p_grand_total, NOW()
  ) RETURNING * INTO v_order;

  FOR v_item IN SELECT * FROM jsonb_array_elements(p_items)
  LOOP
    v_paid_qty := (v_item->>'quantity')::INTEGER;
    v_free_qty := COALESCE(NULLIF(v_item->>'free_qty', '')::INTEGER, 0);
    v_reserved_qty := v_paid_qty + v_free_qty;

    SELECT * INTO v_product
    FROM products
    WHERE id = (v_item->>'product_id')::UUID
    FOR UPDATE;

    IF NOT FOUND THEN
      RAISE EXCEPTION 'Product % not found', v_item->>'product_id';
    END IF;

    IF NOT v_product.allow_backorder
       AND (v_product.stock_qty - v_product.reserved_qty) < v_reserved_qty THEN
      RAISE EXCEPTION 'Insufficient stock for product % (%). Available: %, Requested: % including free units',
        v_product.name, v_product.id,
        (v_product.stock_qty - v_product.reserved_qty), v_reserved_qty;
    END IF;

    UPDATE products
    SET reserved_qty = reserved_qty + v_reserved_qty
    WHERE id = (v_item->>'product_id')::UUID;

    INSERT INTO order_items (
      order_id, product_id, product_name, sku_code,
      quantity, unit, unit_price, gst_percent, gst_amount,
      discount_amount, line_total, scheme_id, scheme_name, free_qty
    ) VALUES (
      v_order.id,
      (v_item->>'product_id')::UUID,
      v_item->>'product_name',
      v_item->>'sku_code',
      v_paid_qty,
      v_item->>'unit',
      (v_item->>'unit_price')::NUMERIC,
      (v_item->>'gst_percent')::NUMERIC,
      (v_item->>'gst_amount')::NUMERIC,
      (v_item->>'discount_amount')::NUMERIC,
      (v_item->>'line_total')::NUMERIC,
      CASE WHEN v_item->>'scheme_id' IS NOT NULL AND v_item->>'scheme_id' != 'null'
        THEN (v_item->>'scheme_id')::UUID ELSE NULL END,
      v_item->>'scheme_name',
      v_free_qty
    );
  END LOOP;

  RETURN v_order;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.create_order_with_items(UUID, UUID, UUID, JSONB, DATE, payment_terms, TEXT, TEXT, BOOLEAN, NUMERIC, NUMERIC, NUMERIC, NUMERIC, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_order_with_items(UUID, UUID, UUID, JSONB, DATE, payment_terms, TEXT, TEXT, BOOLEAN, NUMERIC, NUMERIC, NUMERIC, NUMERIC, JSONB) TO service_role;

-- Separate RPC name makes the backend fail clearly if this migration has not
-- been deployed, rather than silently using an older stock-reservation body.
CREATE OR REPLACE FUNCTION public.create_order_with_free_units(
  p_salesperson_id UUID,
  p_client_id UUID,
  p_manager_id UUID,
  p_delivery_address JSONB,
  p_delivery_date DATE,
  p_payment_terms payment_terms,
  p_notes TEXT,
  p_local_draft_id TEXT,
  p_created_offline BOOLEAN,
  p_subtotal NUMERIC,
  p_total_gst NUMERIC,
  p_discount_amount NUMERIC,
  p_grand_total NUMERIC,
  p_items JSONB
)
RETURNS orders AS $$
BEGIN
  RETURN public.create_order_with_items(
    p_salesperson_id, p_client_id, p_manager_id,
    p_delivery_address, p_delivery_date, p_payment_terms,
    p_notes, p_local_draft_id, p_created_offline,
    p_subtotal, p_total_gst, p_discount_amount, p_grand_total, p_items
  );
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.create_order_with_free_units(UUID, UUID, UUID, JSONB, DATE, payment_terms, TEXT, TEXT, BOOLEAN, NUMERIC, NUMERIC, NUMERIC, NUMERIC, JSONB) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.create_order_with_free_units(UUID, UUID, UUID, JSONB, DATE, payment_terms, TEXT, TEXT, BOOLEAN, NUMERIC, NUMERIC, NUMERIC, NUMERIC, JSONB) TO service_role;

CREATE OR REPLACE FUNCTION public.cancel_order_and_release_stock(
  p_order_id UUID,
  p_reason TEXT,
  p_cancelled_by UUID
)
RETURNS VOID AS $$
DECLARE
  v_item order_items;
BEGIN
  UPDATE orders
  SET status = 'cancelled',
      cancelled_at = NOW(),
      cancel_reason = p_reason,
      cancelled_by = p_cancelled_by
  WHERE id = p_order_id
    AND status NOT IN ('cancelled', 'delivered');

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Order % cannot be cancelled in its current state.', p_order_id;
  END IF;

  FOR v_item IN SELECT * FROM order_items WHERE order_id = p_order_id
  LOOP
    UPDATE products
    SET reserved_qty = GREATEST(0, reserved_qty - v_item.quantity - v_item.free_qty)
    WHERE id = v_item.product_id;
  END LOOP;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.cancel_order_and_release_stock(UUID, TEXT, UUID) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.cancel_order_and_release_stock(UUID, TEXT, UUID) TO service_role;

NOTIFY pgrst, 'reload schema';
