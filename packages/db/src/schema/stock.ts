import {
  bigint,
  boolean,
  customType,
  date,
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
import { items } from "./invoicing.js";
import { companies, tenants } from "./tenant.js";

const ltree = customType<{ data: string }>({
  dataType() {
    return "ltree";
  },
});

export const warehouses = pgTable(
  "warehouses",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    isGroup: boolean("is_group").notNull().default(false),
    parentId: uuid("parent_id"),
    path: ltree("path").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [unique("warehouses_unique").on(t.tenantId, t.companyId, t.code)],
);

export const bins = pgTable(
  "bins",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "restrict" }),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "restrict" }),
    actualQty: numeric("actual_qty", { precision: 18, scale: 4 }).notNull().default("0"),
    stockValue: numeric("stock_value", { precision: 18, scale: 4 }).notNull().default("0"),
    valuationRate: numeric("valuation_rate", { precision: 18, scale: 4 }).notNull().default("0"),
    orderedQty: numeric("ordered_qty", { precision: 18, scale: 4 }).notNull().default("0"),
    reservedQty: numeric("reserved_qty", { precision: 18, scale: 4 }).notNull().default("0"),
    projectedQty: numeric("projected_qty", { precision: 18, scale: 4 }).notNull().default("0"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.itemId, t.warehouseId] })],
);

export const stockLedgerEntry = pgTable("stock_ledger_entry", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "restrict" }),
  companyId: uuid("company_id")
    .notNull()
    .references(() => companies.id, { onDelete: "restrict" }),
  itemId: uuid("item_id")
    .notNull()
    .references(() => items.id, { onDelete: "restrict" }),
  warehouseId: uuid("warehouse_id")
    .notNull()
    .references(() => warehouses.id, { onDelete: "restrict" }),
  postingDatetime: timestamp("posting_datetime", { withTimezone: true }).notNull(),
  creationSeq: bigint("creation_seq", { mode: "number" }).notNull().default(0),
  actualQty: numeric("actual_qty", { precision: 18, scale: 4 }).notNull(),
  incomingRate: numeric("incoming_rate", { precision: 18, scale: 4 }).notNull().default("0"),
  valuationRate: numeric("valuation_rate", { precision: 18, scale: 4 }).notNull().default("0"),
  qtyAfterTransaction: numeric("qty_after_transaction", { precision: 18, scale: 4 })
    .notNull()
    .default("0"),
  stockValue: numeric("stock_value", { precision: 18, scale: 4 }).notNull().default("0"),
  stockValueDifference: numeric("stock_value_difference", { precision: 18, scale: 4 })
    .notNull()
    .default("0"),
  voucherType: text("voucher_type").notNull(),
  voucherId: uuid("voucher_id").notNull(),
  batchId: uuid("batch_id"),
  serialIds: jsonb("serial_ids").$type<string[]>().notNull().default([]),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const stockLedgerRepost = pgTable(
  "stock_ledger_repost",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    sleId: uuid("sle_id")
      .notNull()
      .references(() => stockLedgerEntry.id, { onDelete: "restrict" }),
    valuationRate: numeric("valuation_rate", { precision: 18, scale: 4 }).notNull(),
    qtyAfterTransaction: numeric("qty_after_transaction", { precision: 18, scale: 4 }).notNull(),
    stockValue: numeric("stock_value", { precision: 18, scale: 4 }).notNull(),
    outgoingCost: numeric("outgoing_cost", { precision: 18, scale: 4 }).notNull().default("0"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [primaryKey({ columns: [t.tenantId, t.sleId] })],
);

export const stockLayers = pgTable("stock_layers", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "restrict" }),
  itemId: uuid("item_id")
    .notNull()
    .references(() => items.id, { onDelete: "restrict" }),
  warehouseId: uuid("warehouse_id")
    .notNull()
    .references(() => warehouses.id, { onDelete: "restrict" }),
  receiptLedgerId: uuid("receipt_ledger_id")
    .notNull()
    .references(() => stockLedgerEntry.id, { onDelete: "restrict" }),
  remainingQty: numeric("remaining_qty", { precision: 18, scale: 4 }).notNull(),
  rate: numeric("rate", { precision: 18, scale: 4 }).notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const batches = pgTable(
  "batches",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "restrict" }),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "restrict" }),
    batchNo: text("batch_no").notNull(),
    expiryDate: date("expiry_date"),
    qty: numeric("qty", { precision: 18, scale: 4 }).notNull().default("0"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [unique("batches_unique").on(t.tenantId, t.itemId, t.warehouseId, t.batchNo)],
);

export const serialNumbers = pgTable(
  "serial_numbers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "restrict" }),
    warehouseId: uuid("warehouse_id"),
    serialNo: text("serial_no").notNull(),
    status: text("status").notNull().default("IN_STOCK"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [unique("serial_numbers_unique").on(t.tenantId, t.serialNo)],
);

export const stockEntries = pgTable(
  "stock_entries",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    entryType: text("entry_type").notNull(),
    docstatus: smallint("docstatus").notNull().default(1),
    postingDatetime: timestamp("posting_datetime", { withTimezone: true }).notNull(),
    repostStatus: text("repost_status").notNull().default("completed"),
    totalValue: numeric("total_value", { precision: 18, scale: 4 }).notNull().default("0"),
    remarks: text("remarks"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [unique("stock_entries_unique").on(t.tenantId, t.name)],
);

export const materialRequests = pgTable(
  "material_requests",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    itemId: uuid("item_id")
      .notNull()
      .references(() => items.id, { onDelete: "restrict" }),
    warehouseId: uuid("warehouse_id")
      .notNull()
      .references(() => warehouses.id, { onDelete: "restrict" }),
    requestedQty: numeric("requested_qty", { precision: 18, scale: 4 }).notNull(),
    status: text("status").notNull().default("open"),
    reorderKey: text("reorder_key").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [unique("material_requests_reorder_key_unique").on(t.tenantId, t.reorderKey)],
);
