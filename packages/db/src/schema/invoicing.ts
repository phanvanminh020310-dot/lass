import {
  boolean,
  customType,
  date,
  integer,
  jsonb,
  numeric,
  pgTable,
  primaryKey,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { accounts } from "./accounting.js";
import { companies, tenants } from "./tenant.js";

const ltree = customType<{ data: string }>({
  dataType() {
    return "ltree";
  },
});

export const taxTemplates = pgTable(
  "tax_templates",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    isSales: boolean("is_sales").notNull().default(true),
    rules: jsonb("rules").$type<Array<Record<string, unknown>>>().notNull().default([]),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [unique("tax_templates_unique").on(t.tenantId, t.companyId, t.name)],
);

export const uoms = pgTable(
  "uoms",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.code] })],
);

export const uomConversions = pgTable(
  "uom_conversions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    fromUom: text("from_uom").notNull(),
    toUom: text("to_uom").notNull(),
    factor: numeric("factor", { precision: 18, scale: 6 }).notNull(),
  },
  (t) => [unique("uom_conversions_unique").on(t.tenantId, t.fromUom, t.toUom)],
);

export const itemGroups = pgTable(
  "item_groups",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    parentId: uuid("parent_id"),
    path: ltree("path").notNull(),
  },
  (t) => [unique("item_groups_unique").on(t.tenantId, t.code)],
);

export const items = pgTable(
  "items",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    itemCode: text("item_code").notNull(),
    itemName: text("item_name").notNull(),
    itemGroupId: uuid("item_group_id"),
    stockUom: text("stock_uom").notNull().default("PCS"),
    valuationMethod: text("valuation_method").notNull().default("MOVING_AVERAGE"),
    isStockItem: boolean("is_stock_item").notNull().default(true),
    standardRate: numeric("standard_rate", { precision: 18, scale: 4 }).notNull().default("0"),
    reorderLevel: numeric("reorder_level", { precision: 18, scale: 4 }).notNull().default("0"),
    reorderQty: numeric("reorder_qty", { precision: 18, scale: 4 }).notNull().default("0"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [unique("items_tenant_code_unique").on(t.tenantId, t.itemCode)],
);

export const priceLists = pgTable(
  "price_lists",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    currency: text("currency").notNull().default("VND"),
    isSelling: boolean("is_selling").notNull().default(true),
    isBuying: boolean("is_buying").notNull().default(false),
  },
  (t) => [unique("price_lists_unique").on(t.tenantId, t.name)],
);

export const itemPrices = pgTable("item_prices", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "restrict" }),
  priceListId: uuid("price_list_id")
    .notNull()
    .references(() => priceLists.id, { onDelete: "cascade" }),
  itemId: uuid("item_id")
    .notNull()
    .references(() => items.id, { onDelete: "cascade" }),
  rate: numeric("rate", { precision: 18, scale: 4 }).notNull(),
  validFrom: date("valid_from").notNull(),
  validTo: date("valid_to"),
});

export const customers = pgTable(
  "customers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    customerGroup: text("customer_group").notNull().default("Standard"),
    taxId: text("tax_id"),
    creditLimit: numeric("credit_limit", { precision: 18, scale: 4 }).notNull().default("0"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [unique("customers_unique").on(t.tenantId, t.code)],
);

export const suppliers = pgTable(
  "suppliers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    supplierGroup: text("supplier_group").notNull().default("Standard"),
    taxId: text("tax_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [unique("suppliers_unique").on(t.tenantId, t.code)],
);

export const invoices = pgTable(
  "invoices",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    invoiceType: text("invoice_type").notNull(),
    name: text("name").notNull(),
    docstatus: smallint("docstatus").notNull().default(0),
    version: integer("version").notNull().default(1),
    ownerId: uuid("owner_id").notNull(),
    partyId: uuid("party_id").notNull(),
    partyName: text("party_name").notNull(),
    postingDate: date("posting_date").notNull(),
    dueDate: date("due_date").notNull(),
    currency: text("currency").notNull().default("VND"),
    exchangeRate: numeric("exchange_rate", { precision: 18, scale: 6 }).notNull().default("1"),
    isReturn: boolean("is_return").notNull().default(false),
    returnAgainstId: uuid("return_against_id"),
    netTotal: numeric("net_total", { precision: 18, scale: 4 }).notNull().default("0"),
    totalTaxes: numeric("total_taxes", { precision: 18, scale: 4 }).notNull().default("0"),
    grandTotal: numeric("grand_total", { precision: 18, scale: 4 }).notNull().default("0"),
    outstandingAmount: numeric("outstanding_amount", { precision: 18, scale: 4 })
      .notNull()
      .default("0"),
    remarks: text("remarks"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [unique("invoices_tenant_name_unique").on(t.tenantId, t.name)],
);

export const invoiceItems = pgTable("invoice_items", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "restrict" }),
  invoiceId: uuid("invoice_id")
    .notNull()
    .references(() => invoices.id, { onDelete: "cascade" }),
  idx: integer("idx").notNull(),
  itemId: uuid("item_id"),
  itemCode: text("item_code").notNull(),
  description: text("description").notNull().default(""),
  qty: numeric("qty", { precision: 18, scale: 4 }).notNull(),
  rate: numeric("rate", { precision: 18, scale: 4 }).notNull(),
  amount: numeric("amount", { precision: 18, scale: 4 }).notNull(),
  netAmount: numeric("net_amount", { precision: 18, scale: 4 }).notNull(),
});

export const invoiceTaxes = pgTable("invoice_taxes", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "restrict" }),
  invoiceId: uuid("invoice_id")
    .notNull()
    .references(() => invoices.id, { onDelete: "cascade" }),
  idx: integer("idx").notNull(),
  accountId: uuid("account_id")
    .notNull()
    .references(() => accounts.id, { onDelete: "restrict" }),
  chargeType: text("charge_type").notNull(),
  rate: numeric("rate", { precision: 18, scale: 4 }).notNull().default("0"),
  taxAmount: numeric("tax_amount", { precision: 18, scale: 4 }).notNull(),
  cumulativeTotal: numeric("cumulative_total", { precision: 18, scale: 4 }).notNull(),
  addDeduct: text("add_deduct").notNull().default("ADD"),
  includedInPrintRate: boolean("included_in_print_rate").notNull().default(false),
});
