-- Preserve each product's HSN on the order line so receipts can show it
-- even if the catalogue product is edited or removed later.
ALTER TABLE public.order_items
  ADD COLUMN IF NOT EXISTS hsn_code VARCHAR(30);

-- Backfill existing order lines from their current catalogue product.
UPDATE public.order_items AS oi
SET hsn_code = p.hsn_code
FROM public.products AS p
WHERE oi.product_id = p.id
  AND oi.hsn_code IS NULL
  AND p.hsn_code IS NOT NULL;

CREATE OR REPLACE FUNCTION public.snapshot_order_item_hsn()
RETURNS TRIGGER AS $$
BEGIN
  IF NEW.hsn_code IS NULL THEN
    SELECT hsn_code INTO NEW.hsn_code
    FROM public.products
    WHERE id = NEW.product_id;
  END IF;
  RETURN NEW;
END;
$$ LANGUAGE plpgsql;

DROP TRIGGER IF EXISTS order_items_snapshot_hsn ON public.order_items;
CREATE TRIGGER order_items_snapshot_hsn
  BEFORE INSERT OR UPDATE OF product_id ON public.order_items
  FOR EACH ROW
  EXECUTE FUNCTION public.snapshot_order_item_hsn();
