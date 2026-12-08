-- Keep final deal edits atomic with client revenue totals.
CREATE OR REPLACE FUNCTION public.update_order_final_amount(
  p_order_id UUID,
  p_final_amount NUMERIC
)
RETURNS orders AS $$
DECLARE
  v_order orders;
  v_maximum NUMERIC(12, 2);
  v_previous_total NUMERIC(12, 2);
BEGIN
  SELECT * INTO v_order
  FROM orders
  WHERE id = p_order_id
  FOR UPDATE;

  IF NOT FOUND OR v_order.status <> 'placed' THEN
    RETURN NULL;
  END IF;

  v_maximum := ROUND(v_order.subtotal + v_order.total_gst, 2);
  IF p_final_amount < 0 OR p_final_amount > v_maximum THEN
    RAISE EXCEPTION 'Final amount is outside the allowed range';
  END IF;

  v_previous_total := v_order.grand_total;
  UPDATE orders
  SET grand_total = ROUND(p_final_amount, 2),
      discount_amount = v_maximum - ROUND(p_final_amount, 2)
  WHERE id = p_order_id
  RETURNING * INTO v_order;

  UPDATE clients
  SET total_revenue = GREATEST(0, total_revenue + (v_order.grand_total - v_previous_total))
  WHERE id = v_order.client_id;

  RETURN v_order;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp;

REVOKE ALL ON FUNCTION public.update_order_final_amount(UUID, NUMERIC) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.update_order_final_amount(UUID, NUMERIC) TO service_role;

NOTIFY pgrst, 'reload schema';
