import {
  boolean,
  date,
  integer,
  numeric,
  pgTable,
  smallint,
  text,
  timestamp,
  unique,
  uuid,
} from "drizzle-orm/pg-core";
import { companies, sites, tenants } from "./tenant.js";

export const assetCategories = pgTable(
  "asset_categories",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    depreciationMethod: text("depreciation_method").notNull().default("STRAIGHT_LINE"),
    usefulLifeMonths: integer("useful_life_months").notNull().default(36),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [unique("asset_categories_unique").on(t.tenantId, t.name)],
);

export const assets = pgTable(
  "assets",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    siteId: uuid("site_id").references(() => sites.id, { onDelete: "set null" }),
    categoryId: uuid("category_id").references(() => assetCategories.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    assetName: text("asset_name").notNull(),
    status: text("status").notNull().default("draft"),
    docstatus: smallint("docstatus").notNull().default(0),
    ownerId: uuid("owner_id").notNull(),
    custodian: text("custodian").notNull().default(""),
    grossPurchaseAmount: numeric("gross_purchase_amount", { precision: 18, scale: 4 }).notNull(),
    salvageValue: numeric("salvage_value", { precision: 18, scale: 4 }).notNull().default("0"),
    accumulatedDepreciation: numeric("accumulated_depreciation", { precision: 18, scale: 4 })
      .notNull()
      .default("0"),
    netBookValue: numeric("net_book_value", { precision: 18, scale: 4 }).notNull().default("0"),
    usefulLifeMonths: integer("useful_life_months").notNull().default(36),
    depreciationMethod: text("depreciation_method").notNull().default("STRAIGHT_LINE"),
    availableForUseDate: date("available_for_use_date").notNull(),
    disposalDate: date("disposal_date"),
    saleAmount: numeric("sale_amount", { precision: 18, scale: 4 }),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [unique("assets_unique").on(t.tenantId, t.name)],
);

export const assetDepreciationSchedules = pgTable(
  "asset_depreciation_schedules",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    assetId: uuid("asset_id")
      .notNull()
      .references(() => assets.id, { onDelete: "cascade" }),
    periodIdx: integer("period_idx").notNull(),
    scheduleDate: date("schedule_date").notNull(),
    depreciationAmount: numeric("depreciation_amount", { precision: 18, scale: 4 }).notNull(),
    accumulatedDepreciation: numeric("accumulated_depreciation", {
      precision: 18,
      scale: 4,
    }).notNull(),
    netBookValue: numeric("net_book_value", { precision: 18, scale: 4 }).notNull(),
    status: text("status").notNull().default("pending"),
    postedAt: timestamp("posted_at", { withTimezone: true }),
  },
  (t) => [unique("asset_dep_schedule_unique").on(t.tenantId, t.assetId, t.periodIdx)],
);

export const assetMovements = pgTable("asset_movements", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "restrict" }),
  assetId: uuid("asset_id")
    .notNull()
    .references(() => assets.id, { onDelete: "restrict" }),
  fromSiteId: uuid("from_site_id"),
  toSiteId: uuid("to_site_id"),
  fromCustodian: text("from_custodian").notNull().default(""),
  toCustodian: text("to_custodian").notNull().default(""),
  movementDate: date("movement_date").notNull(),
  handoverId: uuid("handover_id"),
  remarks: text("remarks"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const assetRepairs = pgTable("asset_repairs", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "restrict" }),
  assetId: uuid("asset_id")
    .notNull()
    .references(() => assets.id, { onDelete: "restrict" }),
  repairDate: date("repair_date").notNull(),
  repairCost: numeric("repair_cost", { precision: 18, scale: 4 }).notNull(),
  capitalize: boolean("capitalize").notNull().default(false),
  description: text("description").notNull().default(""),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const assetHandovers = pgTable(
  "asset_handovers",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    docstatus: smallint("docstatus").notNull().default(0),
    handoverDate: date("handover_date").notNull(),
    fromCustodian: text("from_custodian").notNull().default(""),
    toCustodian: text("to_custodian").notNull(),
    toSiteId: uuid("to_site_id"),
    signedBy: text("signed_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [unique("asset_handovers_unique").on(t.tenantId, t.name)],
);

export const assetHandoverItems = pgTable("asset_handover_items", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "restrict" }),
  handoverId: uuid("handover_id")
    .notNull()
    .references(() => assetHandovers.id, { onDelete: "cascade" }),
  idx: integer("idx").notNull(),
  assetId: uuid("asset_id")
    .notNull()
    .references(() => assets.id, { onDelete: "restrict" }),
  conditionNote: text("condition_note").notNull().default(""),
});

export const assetStocktakes = pgTable("asset_stocktakes", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "restrict" }),
  assetId: uuid("asset_id")
    .notNull()
    .references(() => assets.id, { onDelete: "restrict" }),
  siteId: uuid("site_id"),
  countedStatus: text("counted_status").notNull(),
  countedBy: uuid("counted_by").notNull(),
  countedAt: timestamp("counted_at", { withTimezone: true }).defaultNow().notNull(),
  remarks: text("remarks"),
});
