CREATE TABLE IF NOT EXISTS accounts (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  code text NOT NULL,
  name text NOT NULL,
  root_type text NOT NULL CHECK (root_type IN ('Asset', 'Liability', 'Equity', 'Income', 'Expense')),
  account_type text,
  is_group boolean NOT NULL DEFAULT false,
  parent_id uuid REFERENCES accounts(id) ON DELETE RESTRICT,
  path ltree NOT NULL,
  account_currency text NOT NULL DEFAULT 'VND',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT accounts_tenant_company_code_unique UNIQUE (tenant_id, company_id, code)
);

CREATE INDEX IF NOT EXISTS accounts_path_gist_idx ON accounts USING gist (path);
CREATE INDEX IF NOT EXISTS accounts_company_idx ON accounts (tenant_id, company_id);

ALTER TABLE accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounts FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS accounts_isolation ON accounts;
CREATE POLICY accounts_isolation ON accounts
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());

CREATE TABLE IF NOT EXISTS company_default_accounts (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  round_off_account_id uuid REFERENCES accounts(id) ON DELETE RESTRICT,
  receivable_account_id uuid REFERENCES accounts(id) ON DELETE RESTRICT,
  payable_account_id uuid REFERENCES accounts(id) ON DELETE RESTRICT,
  income_account_id uuid REFERENCES accounts(id) ON DELETE RESTRICT,
  expense_account_id uuid REFERENCES accounts(id) ON DELETE RESTRICT,
  stock_in_hand_account_id uuid REFERENCES accounts(id) ON DELETE RESTRICT,
  cogs_account_id uuid REFERENCES accounts(id) ON DELETE RESTRICT,
  srbnb_account_id uuid REFERENCES accounts(id) ON DELETE RESTRICT,
  exchange_gain_loss_account_id uuid REFERENCES accounts(id) ON DELETE RESTRICT,
  depreciation_expense_account_id uuid REFERENCES accounts(id) ON DELETE RESTRICT,
  accumulated_depreciation_account_id uuid REFERENCES accounts(id) ON DELETE RESTRICT,
  disposal_gain_loss_account_id uuid REFERENCES accounts(id) ON DELETE RESTRICT,
  PRIMARY KEY (tenant_id, company_id)
);

ALTER TABLE company_default_accounts ENABLE ROW LEVEL SECURITY;
ALTER TABLE company_default_accounts FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS company_default_accounts_isolation ON company_default_accounts;
CREATE POLICY company_default_accounts_isolation ON company_default_accounts
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());

CREATE TABLE IF NOT EXISTS cost_centers (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  code text NOT NULL,
  name text NOT NULL,
  is_group boolean NOT NULL DEFAULT false,
  parent_id uuid REFERENCES cost_centers(id) ON DELETE RESTRICT,
  path ltree NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT cost_centers_unique UNIQUE (tenant_id, company_id, code)
);

CREATE INDEX IF NOT EXISTS cost_centers_path_gist_idx ON cost_centers USING gist (path);

ALTER TABLE cost_centers ENABLE ROW LEVEL SECURITY;
ALTER TABLE cost_centers FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS cost_centers_isolation ON cost_centers;
CREATE POLICY cost_centers_isolation ON cost_centers
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());

CREATE TABLE IF NOT EXISTS accounting_dimensions (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  fieldname text NOT NULL,
  label text NOT NULL,
  source_doctype text NOT NULL,
  is_mandatory boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT accounting_dimensions_unique UNIQUE (tenant_id, fieldname)
);

ALTER TABLE accounting_dimensions ENABLE ROW LEVEL SECURITY;
ALTER TABLE accounting_dimensions FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS accounting_dimensions_isolation ON accounting_dimensions;
CREATE POLICY accounting_dimensions_isolation ON accounting_dimensions
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());

CREATE TABLE IF NOT EXISTS period_locks (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  lock_date date NOT NULL,
  remarks text,
  created_by uuid NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS period_locks_company_date_idx
  ON period_locks (tenant_id, company_id, lock_date DESC);

ALTER TABLE period_locks ENABLE ROW LEVEL SECURITY;
ALTER TABLE period_locks FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS period_locks_isolation ON period_locks;
CREATE POLICY period_locks_isolation ON period_locks
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());

CREATE TABLE IF NOT EXISTS gl_entry (
  id uuid NOT NULL DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  posting_date date NOT NULL,
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  party_type text,
  party_id uuid,
  cost_center_id uuid REFERENCES cost_centers(id) ON DELETE RESTRICT,
  dimensions jsonb NOT NULL DEFAULT '{}'::jsonb,
  debit numeric(18, 4) NOT NULL DEFAULT 0,
  credit numeric(18, 4) NOT NULL DEFAULT 0,
  debit_in_account_currency numeric(18, 4) NOT NULL DEFAULT 0,
  credit_in_account_currency numeric(18, 4) NOT NULL DEFAULT 0,
  account_currency text NOT NULL DEFAULT 'VND',
  voucher_type text NOT NULL,
  voucher_id uuid NOT NULL,
  voucher_line_id uuid,
  against text,
  remarks text,
  reverses_entry_id uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (id, posting_date),
  CONSTRAINT gl_entry_debit_xor_credit CHECK (
    debit >= 0 AND credit >= 0 AND ((debit > 0 AND credit = 0) OR (credit > 0 AND debit = 0))
  )
) PARTITION BY RANGE (posting_date);

CREATE TABLE IF NOT EXISTS gl_entry_2025 PARTITION OF gl_entry
  FOR VALUES FROM ('2025-01-01') TO ('2026-01-01');
CREATE TABLE IF NOT EXISTS gl_entry_2026 PARTITION OF gl_entry
  FOR VALUES FROM ('2026-01-01') TO ('2027-01-01');
CREATE TABLE IF NOT EXISTS gl_entry_2027 PARTITION OF gl_entry
  FOR VALUES FROM ('2027-01-01') TO ('2028-01-01');
CREATE TABLE IF NOT EXISTS gl_entry_2028 PARTITION OF gl_entry
  FOR VALUES FROM ('2028-01-01') TO ('2029-01-01');
CREATE TABLE IF NOT EXISTS gl_entry_default PARTITION OF gl_entry DEFAULT;

CREATE INDEX IF NOT EXISTS gl_entry_voucher_idx
  ON gl_entry (tenant_id, voucher_type, voucher_id);
CREATE INDEX IF NOT EXISTS gl_entry_account_date_idx
  ON gl_entry (tenant_id, company_id, account_id, posting_date);
CREATE INDEX IF NOT EXISTS gl_entry_cost_center_idx
  ON gl_entry (tenant_id, company_id, cost_center_id);

CREATE OR REPLACE FUNCTION prevent_gl_entry_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'gl_entry là sổ cái append-only, cấm UPDATE hoặc DELETE (AGENTS.md P2, §4.5).';
END;
$$;

DROP TRIGGER IF EXISTS trg_gl_entry_immutable ON gl_entry;
CREATE TRIGGER trg_gl_entry_immutable
  BEFORE UPDATE OR DELETE ON gl_entry
  FOR EACH ROW
  EXECUTE FUNCTION prevent_gl_entry_mutation();

CREATE OR REPLACE FUNCTION check_gl_voucher_balanced()
RETURNS trigger
LANGUAGE plpgsql
AS $$
DECLARE
  v_diff numeric(18, 4);
BEGIN
  SELECT COALESCE(SUM(debit), 0) - COALESCE(SUM(credit), 0)
  INTO v_diff
  FROM gl_entry
  WHERE tenant_id = NEW.tenant_id
    AND voucher_type = NEW.voucher_type
    AND voucher_id = NEW.voucher_id;

  IF v_diff <> 0 THEN
    RAISE EXCEPTION 'UNBALANCED: Chứng từ % (%) mất cân đối Nợ/Có (chênh lệch = %).',
      NEW.voucher_type, NEW.voucher_id, v_diff;
  END IF;
  RETURN NULL;
END;
$$;

DROP TRIGGER IF EXISTS trg_gl_entry_balanced ON gl_entry;
CREATE CONSTRAINT TRIGGER trg_gl_entry_balanced
  AFTER INSERT ON gl_entry
  DEFERRABLE INITIALLY DEFERRED
  FOR EACH ROW
  EXECUTE FUNCTION check_gl_voucher_balanced();

ALTER TABLE gl_entry ENABLE ROW LEVEL SECURITY;
ALTER TABLE gl_entry FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS gl_entry_isolation ON gl_entry;
CREATE POLICY gl_entry_isolation ON gl_entry
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());

CREATE TABLE IF NOT EXISTS gl_entry_status (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  gl_entry_id uuid NOT NULL,
  is_cancelled boolean NOT NULL DEFAULT true,
  cancelled_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, gl_entry_id)
);

ALTER TABLE gl_entry_status ENABLE ROW LEVEL SECURITY;
ALTER TABLE gl_entry_status FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS gl_entry_status_isolation ON gl_entry_status;
CREATE POLICY gl_entry_status_isolation ON gl_entry_status
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());

CREATE TABLE IF NOT EXISTS account_balance (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  period text NOT NULL,
  debit numeric(18, 4) NOT NULL DEFAULT 0,
  credit numeric(18, 4) NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, company_id, account_id, period)
);

ALTER TABLE account_balance ENABLE ROW LEVEL SECURITY;
ALTER TABLE account_balance FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS account_balance_isolation ON account_balance;
CREATE POLICY account_balance_isolation ON account_balance
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());
