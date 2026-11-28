-- Temporary test account and product HSN support.
-- Remove/replace the test accounts before real business use.

ALTER TABLE products
  ADD COLUMN IF NOT EXISTS hsn_code VARCHAR(30),
  ADD COLUMN IF NOT EXISTS icon_emoji VARCHAR(10) NOT NULL DEFAULT '📦';

INSERT INTO categories (name, slug, sort_order) VALUES
  ('Confectionery', 'confectionery', 1),
  ('Biscuits', 'biscuits-ui', 2),
  ('Instant Food', 'instant-food', 3),
  ('Dairy', 'dairy', 4),
  ('Staples', 'staples', 5),
  ('Household', 'household', 6),
  ('Beverages', 'beverages-ui', 7),
  ('Personal Care', 'personal-care-ui', 8),
  ('Other', 'other-ui', 9)
ON CONFLICT (slug) DO NOTHING;

-- Test credentials: test.admin@salesorder.in / Password@123
-- This bcrypt hash matches the development seed hash used in 009_seed_data.sql.
INSERT INTO users (id, name, mobile, email, password_hash, role, employee_code)
VALUES (
  'b1500000-0000-0000-0000-000000000001',
  'Test Admin',
  '9999000099',
  'test.admin@salesorder.in',
  '$2a$10$ThjM5WCOys5J/z72Lfmioetq.jvMkX0Of9ZA5kOBhIYx/AYyLXV6S',
  'admin',
  'TEST-ADMIN-001'
)
ON CONFLICT (email) DO NOTHING;
