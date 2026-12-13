CREATE TABLE IF NOT EXISTS document_child_rows (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  parent_id uuid NOT NULL REFERENCES documents(id) ON DELETE CASCADE,
  parent_field text NOT NULL,
  idx integer NOT NULL CHECK (idx >= 1),
  data jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS document_child_rows_parent_idx
  ON document_child_rows (tenant_id, parent_id, parent_field, idx);

ALTER TABLE document_child_rows ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_child_rows FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS document_child_rows_isolation ON document_child_rows;
CREATE POLICY document_child_rows_isolation ON document_child_rows
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());
