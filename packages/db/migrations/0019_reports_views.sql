CREATE TABLE IF NOT EXISTS saved_report_views (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  owner_id uuid NOT NULL,
  name text NOT NULL,
  doctype text NOT NULL,
  columns jsonb NOT NULL DEFAULT '[]'::jsonb,
  filters jsonb NOT NULL DEFAULT '{}'::jsonb,
  group_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT saved_report_views_unique UNIQUE (tenant_id, owner_id, name)
);

ALTER TABLE saved_report_views ENABLE ROW LEVEL SECURITY;
ALTER TABLE saved_report_views FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS saved_report_views_isolation ON saved_report_views;
CREATE POLICY saved_report_views_isolation ON saved_report_views
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());
