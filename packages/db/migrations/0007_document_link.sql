CREATE TABLE IF NOT EXISTS document_link (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  from_doctype text NOT NULL,
  from_id uuid NOT NULL,
  from_line_id uuid,
  to_doctype text NOT NULL,
  to_id uuid NOT NULL,
  to_line_id uuid,
  qty numeric(18, 4) NOT NULL DEFAULT 0,
  amount numeric(18, 4) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS document_link_from_idx
  ON document_link (tenant_id, from_doctype, from_id);
CREATE INDEX IF NOT EXISTS document_link_to_idx
  ON document_link (tenant_id, to_doctype, to_id);

ALTER TABLE document_link ENABLE ROW LEVEL SECURITY;
ALTER TABLE document_link FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS document_link_isolation ON document_link;
CREATE POLICY document_link_isolation ON document_link
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());
