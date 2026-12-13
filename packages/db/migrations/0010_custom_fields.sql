CREATE OR REPLACE FUNCTION jsonb_custom_text(doc jsonb, key text)
RETURNS text
LANGUAGE plpgsql
IMMUTABLE
PARALLEL SAFE
LEAKPROOF
AS $$
BEGIN
  RETURN doc ->> key;
END;
$$;

CREATE TABLE IF NOT EXISTS custom_field_defs (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  doctype text NOT NULL,
  fieldname text NOT NULL,
  label text NOT NULL,
  fieldtype text NOT NULL,
  searchable boolean NOT NULL DEFAULT false,
  index_name text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT custom_field_defs_unique UNIQUE (tenant_id, doctype, fieldname)
);

ALTER TABLE custom_field_defs ENABLE ROW LEVEL SECURITY;
ALTER TABLE custom_field_defs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS custom_field_defs_isolation ON custom_field_defs;
CREATE POLICY custom_field_defs_isolation ON custom_field_defs
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());
