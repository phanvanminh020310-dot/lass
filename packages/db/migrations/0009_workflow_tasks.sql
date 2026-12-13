CREATE TABLE IF NOT EXISTS workflow_tasks (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  doctype text NOT NULL,
  document_id uuid NOT NULL,
  document_name text NOT NULL,
  workflow_state text NOT NULL,
  assigned_role text NOT NULL,
  assigned_user_id uuid,
  document_owner_id uuid NOT NULL,
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'completed', 'cancelled')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS workflow_tasks_inbox_idx
  ON workflow_tasks (tenant_id, status, assigned_role, created_at DESC);

ALTER TABLE workflow_tasks ENABLE ROW LEVEL SECURITY;
ALTER TABLE workflow_tasks FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS workflow_tasks_isolation ON workflow_tasks;
CREATE POLICY workflow_tasks_isolation ON workflow_tasks
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());
