-- Keep order OTP sessions in Supabase when Redis is disabled.
CREATE TABLE IF NOT EXISTS order_otp_sessions (
  order_id UUID PRIMARY KEY REFERENCES orders(id) ON DELETE CASCADE,
  otp_hash TEXT NOT NULL,
  mobile_sent_to VARCHAR(15) NOT NULL,
  attempt_count SMALLINT NOT NULL DEFAULT 0 CHECK (attempt_count BETWEEN 0 AND 3),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);

ALTER TABLE order_otp_sessions ENABLE ROW LEVEL SECURITY;

COMMENT ON TABLE order_otp_sessions IS 'Short-lived hashed OTP state for order confirmation when Redis is not configured.';
