CREATE EXTENSION IF NOT EXISTS btree_gist;

CREATE TABLE IF NOT EXISTS currencies (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  code text NOT NULL,
  name text NOT NULL,
  symbol text NOT NULL,
  precision smallint NOT NULL DEFAULT 2 CHECK (precision >= 0 AND precision <= 6),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, code)
);

ALTER TABLE currencies ENABLE ROW LEVEL SECURITY;
ALTER TABLE currencies FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS currencies_isolation ON currencies;
CREATE POLICY currencies_isolation ON currencies
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());

CREATE TABLE IF NOT EXISTS exchange_rates (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  from_currency text NOT NULL,
  to_currency text NOT NULL,
  effective_date date NOT NULL,
  rate numeric(18, 6) NOT NULL CHECK (rate > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT exchange_rates_unique UNIQUE (tenant_id, from_currency, to_currency, effective_date)
);

ALTER TABLE exchange_rates ENABLE ROW LEVEL SECURITY;
ALTER TABLE exchange_rates FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS exchange_rates_isolation ON exchange_rates;
CREATE POLICY exchange_rates_isolation ON exchange_rates
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());

CREATE TABLE IF NOT EXISTS fiscal_years (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  name text NOT NULL,
  start_date date NOT NULL,
  end_date date NOT NULL,
  is_closed boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT fiscal_years_valid_range CHECK (start_date <= end_date),
  CONSTRAINT fiscal_years_tenant_company_name_unique UNIQUE (tenant_id, company_id, name),
  CONSTRAINT fiscal_years_no_overlap EXCLUDE USING gist (
    tenant_id WITH =,
    company_id WITH =,
    daterange(start_date, end_date, '[]') WITH &&
  )
);

ALTER TABLE fiscal_years ENABLE ROW LEVEL SECURITY;
ALTER TABLE fiscal_years FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS fiscal_years_isolation ON fiscal_years;
CREATE POLICY fiscal_years_isolation ON fiscal_years
  USING (tenant_id = app_current_tenant_id())
  WITH CHECK (tenant_id = app_current_tenant_id());
