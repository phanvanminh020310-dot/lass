CREATE TABLE IF NOT EXISTS warehouses (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  code text NOT NULL,
  name text NOT NULL,
  is_group boolean NOT NULL DEFAULT false,
  parent_id uuid REFERENCES warehouses(id) ON DELETE RESTRICT,
  path ltree NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT warehouses_unique UNIQUE (tenant_id, company_id, code)
);
CREATE INDEX IF NOT EXISTS warehouses_path_gist_idx ON warehouses USING gist (path);

CREATE TABLE IF NOT EXISTS bins (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  item_id uuid NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
  warehouse_id uuid NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
  actual_qty numeric(18, 4) NOT NULL DEFAULT 0,
  stock_value numeric(18, 4) NOT NULL DEFAULT 0,
  valuation_rate numeric(18, 4) NOT NULL DEFAULT 0,
  ordered_qty numeric(18, 4) NOT NULL DEFAULT 0,
  reserved_qty numeric(18, 4) NOT NULL DEFAULT 0,
  projected_qty numeric(18, 4) NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, item_id, warehouse_id)
);

CREATE TABLE IF NOT EXISTS stock_ledger_entry (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  item_id uuid NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
  warehouse_id uuid NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
  posting_datetime timestamptz NOT NULL,
  creation_seq bigserial NOT NULL,
  actual_qty numeric(18, 4) NOT NULL,
  incoming_rate numeric(18, 4) NOT NULL DEFAULT 0,
  valuation_rate numeric(18, 4) NOT NULL DEFAULT 0,
  qty_after_transaction numeric(18, 4) NOT NULL DEFAULT 0,
  stock_value numeric(18, 4) NOT NULL DEFAULT 0,
  stock_value_difference numeric(18, 4) NOT NULL DEFAULT 0,
  voucher_type text NOT NULL,
  voucher_id uuid NOT NULL,
  batch_id uuid,
  serial_ids jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS sle_item_wh_time_idx
  ON stock_ledger_entry (tenant_id, item_id, warehouse_id, posting_datetime ASC, creation_seq ASC);

CREATE OR REPLACE FUNCTION prevent_sle_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'stock_ledger_entry là sổ cái kho append-only, cấm UPDATE hoặc DELETE (AGENTS.md P2, §4.7).';
END;
$$;

DROP TRIGGER IF EXISTS trg_sle_immutable ON stock_ledger_entry;
CREATE TRIGGER trg_sle_immutable
  BEFORE UPDATE OR DELETE ON stock_ledger_entry
  FOR EACH ROW
  EXECUTE FUNCTION prevent_sle_mutation();

CREATE TABLE IF NOT EXISTS stock_ledger_repost (
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  sle_id uuid NOT NULL REFERENCES stock_ledger_entry(id) ON DELETE RESTRICT,
  valuation_rate numeric(18, 4) NOT NULL,
  qty_after_transaction numeric(18, 4) NOT NULL,
  stock_value numeric(18, 4) NOT NULL,
  outgoing_cost numeric(18, 4) NOT NULL DEFAULT 0,
  updated_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY (tenant_id, sle_id)
);

CREATE TABLE IF NOT EXISTS stock_layers (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  item_id uuid NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
  warehouse_id uuid NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
  receipt_ledger_id uuid NOT NULL REFERENCES stock_ledger_entry(id) ON DELETE RESTRICT,
  remaining_qty numeric(18, 4) NOT NULL CHECK (remaining_qty > 0),
  rate numeric(18, 4) NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS batches (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  item_id uuid NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
  warehouse_id uuid NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
  batch_no text NOT NULL,
  expiry_date date,
  qty numeric(18, 4) NOT NULL DEFAULT 0 CHECK (qty >= 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT batches_unique UNIQUE (tenant_id, item_id, warehouse_id, batch_no)
);

CREATE TABLE IF NOT EXISTS serial_numbers (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  item_id uuid NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
  warehouse_id uuid REFERENCES warehouses(id) ON DELETE SET NULL,
  serial_no text NOT NULL,
  status text NOT NULL DEFAULT 'IN_STOCK' CHECK (status IN ('IN_STOCK', 'DELIVERED')),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT serial_numbers_unique UNIQUE (tenant_id, serial_no)
);

CREATE TABLE IF NOT EXISTS stock_entries (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  name text NOT NULL,
  entry_type text NOT NULL CHECK (
    entry_type IN ('RECEIPT', 'ISSUE', 'TRANSFER', 'MANUFACTURE', 'RECONCILIATION', 'PURCHASE_RECEIPT', 'DELIVERY_NOTE')
  ),
  docstatus smallint NOT NULL DEFAULT 1 CHECK (docstatus IN (0, 1, 2)),
  posting_datetime timestamptz NOT NULL,
  repost_status text NOT NULL DEFAULT 'completed' CHECK (repost_status IN ('completed', 'reposting')),
  total_value numeric(18, 4) NOT NULL DEFAULT 0,
  remarks text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT stock_entries_unique UNIQUE (tenant_id, name)
);

CREATE TABLE IF NOT EXISTS material_requests (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  item_id uuid NOT NULL REFERENCES items(id) ON DELETE RESTRICT,
  warehouse_id uuid NOT NULL REFERENCES warehouses(id) ON DELETE RESTRICT,
  requested_qty numeric(18, 4) NOT NULL CHECK (requested_qty > 0),
  status text NOT NULL DEFAULT 'open' CHECK (status IN ('open', 'ordered', 'cancelled')),
  reorder_key text NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT material_requests_reorder_key_unique UNIQUE (tenant_id, reorder_key)
);

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'warehouses','bins','stock_ledger_entry','stock_ledger_repost',
    'stock_layers','batches','serial_numbers','stock_entries','material_requests'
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
