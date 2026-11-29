-- Preserve browser-only demo orders during the one-time Supabase import.
-- Archived records are excluded from warehouse and inventory workflows.
CREATE TABLE IF NOT EXISTS public.legacy_order_archives (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES public.users(id) ON DELETE CASCADE,
  legacy_order_id TEXT NOT NULL,
  order_number TEXT,
  order_data JSONB NOT NULL,
  archived_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, legacy_order_id)
);

ALTER TABLE public.legacy_order_archives ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE public.legacy_order_archives IS
  'Read-only archives of orders imported from browser local storage; excluded from fulfillment and inventory.';
