CREATE TABLE IF NOT EXISTS naming_counter (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  series_key text NOT NULL,
  current integer NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, series_key)
);

ALTER TABLE naming_counter ENABLE ROW LEVEL SECURITY;
ALTER TABLE naming_counter FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS naming_counter_isolation ON naming_counter;
CREATE POLICY naming_counter_isolation ON naming_counter
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());
