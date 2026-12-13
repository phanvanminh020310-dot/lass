CREATE TABLE IF NOT EXISTS tax_templates (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  name text NOT NULL,
  is_sales boolean NOT NULL DEFAULT true,
  rules jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT tax_templates_unique UNIQUE (tenant_id, company_id, name)
);

CREATE TABLE IF NOT EXISTS uoms (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  code text NOT NULL,
  name text NOT NULL,
  PRIMARY KEY (tenant_id, code)
);

CREATE TABLE IF NOT EXISTS uom_conversions (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  from_uom text NOT NULL,
  to_uom text NOT NULL,
  factor numeric(18, 6) NOT NULL CHECK (factor > 0),
  CONSTRAINT uom_conversions_unique UNIQUE (tenant_id, from_uom, to_uom)
);

CREATE TABLE IF NOT EXISTS item_groups (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  code text NOT NULL,
  name text NOT NULL,
  parent_id uuid REFERENCES item_groups(id) ON DELETE RESTRICT,
  path ltree NOT NULL,
  CONSTRAINT item_groups_unique UNIQUE (tenant_id, code)
);
CREATE INDEX IF NOT EXISTS item_groups_path_gist_idx ON item_groups USING gist (path);

CREATE TABLE IF NOT EXISTS items (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  item_code text NOT NULL,
  item_name text NOT NULL,
  item_group_id uuid REFERENCES item_groups(id) ON DELETE SET NULL,
  stock_uom text NOT NULL DEFAULT 'PCS',
  valuation_method text NOT NULL DEFAULT 'MOVING_AVERAGE' CHECK (valuation_method IN ('MOVING_AVERAGE', 'FIFO')),
  is_stock_item boolean NOT NULL DEFAULT true,
  standard_rate numeric(18, 4) NOT NULL DEFAULT 0,
  reorder_level numeric(18, 4) NOT NULL DEFAULT 0,
  reorder_qty numeric(18, 4) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT items_tenant_code_unique UNIQUE (tenant_id, item_code)
);

CREATE TABLE IF NOT EXISTS price_lists (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  name text NOT NULL,
  currency text NOT NULL DEFAULT 'VND',
  is_selling boolean NOT NULL DEFAULT true,
  is_buying boolean NOT NULL DEFAULT false,
  CONSTRAINT price_lists_unique UNIQUE (tenant_id, name)
);

CREATE TABLE IF NOT EXISTS item_prices (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  price_list_id uuid NOT NULL REFERENCES price_lists(id) ON DELETE CASCADE,
  item_id uuid NOT NULL REFERENCES items(id) ON DELETE CASCADE,
  rate numeric(18, 4) NOT NULL CHECK (rate >= 0),
  valid_from date NOT NULL,
  valid_to date
);

CREATE TABLE IF NOT EXISTS customers (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  code text NOT NULL,
  name text NOT NULL,
  customer_group text NOT NULL DEFAULT 'Standard',
  tax_id text,
  credit_limit numeric(18, 4) NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT customers_unique UNIQUE (tenant_id, code)
);

CREATE TABLE IF NOT EXISTS suppliers (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  code text NOT NULL,
  name text NOT NULL,
  supplier_group text NOT NULL DEFAULT 'Standard',
  tax_id text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT suppliers_unique UNIQUE (tenant_id, code)
);

CREATE TABLE IF NOT EXISTS addresses (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  party_type text NOT NULL CHECK (party_type IN ('Customer', 'Supplier')),
  party_id uuid NOT NULL,
  line1 text NOT NULL,
  city text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS contacts (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  party_type text NOT NULL CHECK (party_type IN ('Customer', 'Supplier')),
  party_id uuid NOT NULL,
  full_name text NOT NULL,
  email text,
  phone text
);

CREATE TABLE IF NOT EXISTS invoices (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  invoice_type text NOT NULL CHECK (invoice_type IN ('SALES', 'PURCHASE')),
  name text NOT NULL,
  docstatus smallint NOT NULL DEFAULT 0 CHECK (docstatus IN (0, 1, 2)),
  version integer NOT NULL DEFAULT 1,
  owner_id uuid NOT NULL,
  party_id uuid NOT NULL,
  party_name text NOT NULL,
  posting_date date NOT NULL,
  due_date date NOT NULL,
  currency text NOT NULL DEFAULT 'VND',
  exchange_rate numeric(18, 6) NOT NULL DEFAULT 1,
  is_return boolean NOT NULL DEFAULT false,
  return_against_id uuid REFERENCES invoices(id) ON DELETE RESTRICT,
  net_total numeric(18, 4) NOT NULL DEFAULT 0,
  total_taxes numeric(18, 4) NOT NULL DEFAULT 0,
  grand_total numeric(18, 4) NOT NULL DEFAULT 0,
  outstanding_amount numeric(18, 4) NOT NULL DEFAULT 0,
  remarks text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT invoices_tenant_name_unique UNIQUE (tenant_id, name)
);

CREATE TABLE IF NOT EXISTS invoice_items (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  invoice_id uuid NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  idx integer NOT NULL,
  item_id uuid REFERENCES items(id) ON DELETE SET NULL,
  item_code text NOT NULL,
  description text NOT NULL DEFAULT '',
  qty numeric(18, 4) NOT NULL,
  rate numeric(18, 4) NOT NULL,
  amount numeric(18, 4) NOT NULL,
  net_amount numeric(18, 4) NOT NULL
);

CREATE TABLE IF NOT EXISTS invoice_taxes (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  invoice_id uuid NOT NULL REFERENCES invoices(id) ON DELETE CASCADE,
  idx integer NOT NULL,
  account_id uuid NOT NULL REFERENCES accounts(id) ON DELETE RESTRICT,
  charge_type text NOT NULL,
  rate numeric(18, 4) NOT NULL DEFAULT 0,
  tax_amount numeric(18, 4) NOT NULL,
  cumulative_total numeric(18, 4) NOT NULL,
  add_deduct text NOT NULL DEFAULT 'ADD',
  included_in_print_rate boolean NOT NULL DEFAULT false
);

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'tax_templates','uoms','uom_conversions','item_groups','items',
    'price_lists','item_prices','customers','suppliers','addresses',
    'contacts','invoices','invoice_items','invoice_taxes'
  ]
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
