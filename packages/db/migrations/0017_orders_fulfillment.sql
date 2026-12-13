CREATE TABLE IF NOT EXISTS commercial_orders (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  order_type text NOT NULL CHECK (order_type IN ('QUOTATION', 'SALES_ORDER', 'RFQ', 'PURCHASE_ORDER')),
  name text NOT NULL,
  docstatus smallint NOT NULL DEFAULT 1 CHECK (docstatus IN (0, 1, 2)),
  workflow_state text NOT NULL DEFAULT 'Đã duyệt',
  owner_id uuid NOT NULL,
  party_id uuid NOT NULL,
  party_name text NOT NULL,
  transaction_date date NOT NULL,
  currency text NOT NULL DEFAULT 'VND',
  grand_total numeric(18, 4) NOT NULL DEFAULT 0,
  per_delivered numeric(6, 2) NOT NULL DEFAULT 0,
  per_received numeric(6, 2) NOT NULL DEFAULT 0,
  per_billed numeric(6, 2) NOT NULL DEFAULT 0,
  source_order_id uuid REFERENCES commercial_orders(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT commercial_orders_unique UNIQUE (tenant_id, name)
);

CREATE TABLE IF NOT EXISTS commercial_order_lines (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  order_id uuid NOT NULL REFERENCES commercial_orders(id) ON DELETE CASCADE,
  idx integer NOT NULL,
  item_id uuid REFERENCES items(id) ON DELETE SET NULL,
  item_code text NOT NULL,
  qty numeric(18, 4) NOT NULL CHECK (qty > 0),
  delivered_qty numeric(18, 4) NOT NULL DEFAULT 0,
  received_qty numeric(18, 4) NOT NULL DEFAULT 0,
  billed_qty numeric(18, 4) NOT NULL DEFAULT 0,
  rate numeric(18, 4) NOT NULL,
  amount numeric(18, 4) NOT NULL,
  source_line_id uuid
);

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY['commercial_orders','commercial_order_lines']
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
