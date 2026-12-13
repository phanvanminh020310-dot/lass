CREATE TABLE IF NOT EXISTS payment_ledger_entry (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  party_type text NOT NULL CHECK (party_type IN ('Customer', 'Supplier')),
  party_id uuid NOT NULL,
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  voucher_type text NOT NULL,
  voucher_id uuid NOT NULL,
  against_voucher_type text NOT NULL,
  against_voucher_id uuid NOT NULL,
  amount numeric(18, 4) NOT NULL,
  currency text NOT NULL DEFAULT 'VND',
  due_date date,
  posting_date date NOT NULL,
  reverses_entry_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS ple_against_idx
  ON payment_ledger_entry (tenant_id, against_voucher_id);
CREATE INDEX IF NOT EXISTS ple_party_idx
  ON payment_ledger_entry (tenant_id, company_id, party_type, party_id);

CREATE OR REPLACE FUNCTION prevent_ple_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'payment_ledger_entry là sổ cái append-only, cấm UPDATE hoặc DELETE (AGENTS.md P2, §4.8).';
END;
$$;

DROP TRIGGER IF EXISTS trg_ple_immutable ON payment_ledger_entry;
CREATE TRIGGER trg_ple_immutable
  BEFORE UPDATE OR DELETE ON payment_ledger_entry
  FOR EACH ROW
  EXECUTE FUNCTION prevent_ple_mutation();

CREATE TABLE IF NOT EXISTS payment_entries (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  name text NOT NULL,
  docstatus smallint NOT NULL DEFAULT 0 CHECK (docstatus IN (0, 1, 2)),
  version integer NOT NULL DEFAULT 1,
  owner_id uuid NOT NULL,
  payment_type text NOT NULL CHECK (payment_type IN ('RECEIVE', 'PAY', 'TRANSFER')),
  party_type text,
  party_id uuid,
  party_name text NOT NULL DEFAULT '',
  paid_from_account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  paid_to_account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  posting_date date NOT NULL,
  currency text NOT NULL DEFAULT 'VND',
  exchange_rate numeric(18, 6) NOT NULL DEFAULT 1,
  paid_amount numeric(18, 4) NOT NULL CHECK (paid_amount > 0),
  allocated_amount numeric(18, 4) NOT NULL DEFAULT 0,
  unallocated_amount numeric(18, 4) NOT NULL DEFAULT 0,
  reference_no text,
  remarks text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT payment_entries_unique UNIQUE (tenant_id, name)
);

CREATE TABLE IF NOT EXISTS bank_accounts (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  bank_name text NOT NULL,
  account_number text NOT NULL,
  currency text NOT NULL DEFAULT 'VND',
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT bank_accounts_unique UNIQUE (tenant_id, company_id, account_number)
);

CREATE TABLE IF NOT EXISTS bank_transactions (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  bank_account_id uuid NOT NULL REFERENCES bank_accounts(id) ON DELETE CASCADE,
  transaction_date date NOT NULL,
  amount numeric(18, 4) NOT NULL,
  reference text NOT NULL DEFAULT '',
  description text NOT NULL DEFAULT '',
  matched_payment_id uuid REFERENCES payment_entries(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['payment_ledger_entry','payment_entries','bank_accounts','bank_transactions']
  LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', tbl);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', tbl);
    EXECUTE format('DROP POLICY IF EXISTS %I_isolation ON %I', tbl, tbl);
    EXECUTE format(
      'CREATE POLICY %I_isolation ON %I USING (tenant_id = app_current_tenant_id()) WITH CHECK (tenant_id = app_current_tenant_id())',
      tbl, tbl
    );
  END LOOP;
END $$;
