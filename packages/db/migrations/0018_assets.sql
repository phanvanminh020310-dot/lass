CREATE TABLE IF NOT EXISTS asset_categories (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  name text NOT NULL,
  depreciation_method text NOT NULL DEFAULT 'STRAIGHT_LINE' CHECK (depreciation_method IN ('STRAIGHT_LINE', 'DECLINING_BALANCE')),
  useful_life_months integer NOT NULL DEFAULT 36 CHECK (useful_life_months > 0),
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT asset_categories_unique UNIQUE (tenant_id, name)
);

CREATE TABLE IF NOT EXISTS assets (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  site_id uuid REFERENCES sites(id) ON DELETE SET NULL,
  category_id uuid REFERENCES asset_categories(id) ON DELETE SET NULL,
  name text NOT NULL,
  asset_name text NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'submitted', 'in_use', 'disposed')),
  docstatus smallint NOT NULL DEFAULT 0 CHECK (docstatus IN (0, 1, 2)),
  owner_id uuid NOT NULL,
  custodian text NOT NULL DEFAULT '',
  gross_purchase_amount numeric(18, 4) NOT NULL CHECK (gross_purchase_amount > 0),
  salvage_value numeric(18, 4) NOT NULL DEFAULT 0 CHECK (salvage_value >= 0),
  accumulated_depreciation numeric(18, 4) NOT NULL DEFAULT 0,
  net_book_value numeric(18, 4) NOT NULL DEFAULT 0,
  useful_life_months integer NOT NULL DEFAULT 36 CHECK (useful_life_months > 0),
  depreciation_method text NOT NULL DEFAULT 'STRAIGHT_LINE' CHECK (depreciation_method IN ('STRAIGHT_LINE', 'DECLINING_BALANCE')),
  available_for_use_date date NOT NULL,
  disposal_date date,
  sale_amount numeric(18, 4),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT assets_unique UNIQUE (tenant_id, name)
);

CREATE TABLE IF NOT EXISTS asset_depreciation_schedules (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  asset_id uuid NOT NULL REFERENCES assets(id) ON DELETE CASCADE,
  period_idx integer NOT NULL CHECK (period_idx > 0),
  schedule_date date NOT NULL,
  depreciation_amount numeric(18, 4) NOT NULL CHECK (depreciation_amount >= 0),
  accumulated_depreciation numeric(18, 4) NOT NULL,
  net_book_value numeric(18, 4) NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'posted', 'cancelled')),
  posted_at timestamptz,
  CONSTRAINT asset_dep_schedule_unique UNIQUE (tenant_id, asset_id, period_idx)
);

CREATE TABLE IF NOT EXISTS asset_movements (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  asset_id uuid NOT NULL REFERENCES assets(id) ON DELETE RESTRICT,
  from_site_id uuid REFERENCES sites(id) ON DELETE SET NULL,
  to_site_id uuid REFERENCES sites(id) ON DELETE SET NULL,
  from_custodian text NOT NULL DEFAULT '',
  to_custodian text NOT NULL DEFAULT '',
  movement_date date NOT NULL,
  handover_id uuid,
  remarks text,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE OR REPLACE FUNCTION prevent_asset_movement_mutation()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
  RAISE EXCEPTION 'asset_movements là sổ cái sự kiện điều chuyển bất biến, cấm UPDATE hoặc DELETE.';
END;
$$;

DROP TRIGGER IF EXISTS trg_asset_movements_immutable ON asset_movements;
CREATE TRIGGER trg_asset_movements_immutable
  BEFORE UPDATE OR DELETE ON asset_movements
  FOR EACH ROW
  EXECUTE FUNCTION prevent_asset_movement_mutation();

CREATE TABLE IF NOT EXISTS asset_repairs (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  asset_id uuid NOT NULL REFERENCES assets(id) ON DELETE RESTRICT,
  repair_date date NOT NULL,
  repair_cost numeric(18, 4) NOT NULL CHECK (repair_cost >= 0),
  capitalize boolean NOT NULL DEFAULT false,
  description text NOT NULL DEFAULT '',
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS asset_handovers (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  company_id uuid NOT NULL REFERENCES companies(id) ON DELETE RESTRICT,
  name text NOT NULL,
  docstatus smallint NOT NULL DEFAULT 0 CHECK (docstatus IN (0, 1, 2)),
  handover_date date NOT NULL,
  from_custodian text NOT NULL DEFAULT '',
  to_custodian text NOT NULL,
  to_site_id uuid REFERENCES sites(id) ON DELETE SET NULL,
  signed_by text,
  created_at timestamptz NOT NULL DEFAULT now(),
  CONSTRAINT asset_handovers_unique UNIQUE (tenant_id, name)
);

CREATE TABLE IF NOT EXISTS asset_handover_items (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  handover_id uuid NOT NULL REFERENCES asset_handovers(id) ON DELETE CASCADE,
  idx integer NOT NULL,
  asset_id uuid NOT NULL REFERENCES assets(id) ON DELETE RESTRICT,
  condition_note text NOT NULL DEFAULT ''
);

CREATE TABLE IF NOT EXISTS asset_stocktakes (
  id uuid PRIMARY KEY DEFAULT uuid_generate_v4(),
  tenant_id uuid NOT NULL REFERENCES tenants(id) ON DELETE RESTRICT,
  asset_id uuid NOT NULL REFERENCES assets(id) ON DELETE RESTRICT,
  site_id uuid REFERENCES sites(id) ON DELETE SET NULL,
  counted_status text NOT NULL CHECK (counted_status IN ('FOUND', 'MISSING', 'DAMAGED')),
  counted_by uuid NOT NULL,
  counted_at timestamptz NOT NULL DEFAULT now(),
  remarks text
);

DO $$
DECLARE
  tbl text;
BEGIN
  FOREACH tbl IN ARRAY ARRAY[
    'asset_categories','assets','asset_depreciation_schedules','asset_movements',
    'asset_repairs','asset_handovers','asset_handover_items','asset_stocktakes'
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
