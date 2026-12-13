import {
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
import { companies, tenants } from "./tenant.js";

const ltree = customType<{ data: string }>({
  dataType() {
    return "ltree";
  },
});

export const currencies = pgTable(
  "currencies",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    code: text("code").notNull(),
    name: text("name").notNull(),
    symbol: text("symbol").notNull(),
    precision: smallint("precision").notNull().default(2),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [primaryKey({ columns: [table.tenantId, table.code] })],
);

export const exchangeRates = pgTable(
  "exchange_rates",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    fromCurrency: text("from_currency").notNull(),
    toCurrency: text("to_currency").notNull(),
    effectiveDate: date("effective_date").notNull(),
    rate: numeric("rate", { precision: 18, scale: 6 }).notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("exchange_rates_unique").on(
      table.tenantId,
      table.fromCurrency,
      table.toCurrency,
      table.effectiveDate,
    ),
  ],
);

export const fiscalYears = pgTable(
  "fiscal_years",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    name: text("name").notNull(),
    startDate: date("start_date").notNull(),
    endDate: date("end_date").notNull(),
    isClosed: boolean("is_closed").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("fiscal_years_tenant_company_name_unique").on(
      table.tenantId,
      table.companyId,
      table.name,
    ),
  ],
);

export const accounts = pgTable(
  "accounts",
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
    rootType: text("root_type").notNull(),
    accountType: text("account_type"),
    isGroup: boolean("is_group").notNull().default(false),
    parentId: uuid("parent_id"),
    path: ltree("path").notNull(),
    accountCurrency: text("account_currency").notNull().default("VND"),
    isActive: boolean("is_active").notNull().default(true),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("accounts_tenant_company_code_unique").on(table.tenantId, table.companyId, table.code),
  ],
);

export const companyDefaultAccounts = pgTable(
  "company_default_accounts",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    roundOffAccountId: uuid("round_off_account_id"),
    receivableAccountId: uuid("receivable_account_id"),
    payableAccountId: uuid("payable_account_id"),
    incomeAccountId: uuid("income_account_id"),
    expenseAccountId: uuid("expense_account_id"),
    stockInHandAccountId: uuid("stock_in_hand_account_id"),
    cogsAccountId: uuid("cogs_account_id"),
    srbnbAccountId: uuid("srbnb_account_id"),
    exchangeGainLossAccountId: uuid("exchange_gain_loss_account_id"),
    depreciationExpenseAccountId: uuid("depreciation_expense_account_id"),
    accumulatedDepreciationAccountId: uuid("accumulated_depreciation_account_id"),
    disposalGainLossAccountId: uuid("disposal_gain_loss_account_id"),
  },
  (table) => [primaryKey({ columns: [table.tenantId, table.companyId] })],
);

export const costCenters = pgTable(
  "cost_centers",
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
  (table) => [unique("cost_centers_unique").on(table.tenantId, table.companyId, table.code)],
);

export const accountingDimensions = pgTable(
  "accounting_dimensions",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    fieldname: text("fieldname").notNull(),
    label: text("label").notNull(),
    sourceDoctype: text("source_doctype").notNull(),
    isMandatory: boolean("is_mandatory").notNull().default(false),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [unique("accounting_dimensions_unique").on(table.tenantId, table.fieldname)],
);

export const periodLocks = pgTable("period_locks", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "restrict" }),
  companyId: uuid("company_id")
    .notNull()
    .references(() => companies.id, { onDelete: "restrict" }),
  lockDate: date("lock_date").notNull(),
  remarks: text("remarks"),
  createdBy: uuid("created_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const glEntry = pgTable(
  "gl_entry",
  {
    id: uuid("id").defaultRandom().notNull(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    postingDate: date("posting_date").notNull(),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "restrict" }),
    partyType: text("party_type"),
    partyId: uuid("party_id"),
    costCenterId: uuid("cost_center_id"),
    dimensions: jsonb("dimensions").$type<Record<string, string>>().notNull().default({}),
    debit: numeric("debit", { precision: 18, scale: 4 }).notNull().default("0"),
    credit: numeric("credit", { precision: 18, scale: 4 }).notNull().default("0"),
    debitInAccountCurrency: numeric("debit_in_account_currency", {
      precision: 18,
      scale: 4,
    })
      .notNull()
      .default("0"),
    creditInAccountCurrency: numeric("credit_in_account_currency", {
      precision: 18,
      scale: 4,
    })
      .notNull()
      .default("0"),
    accountCurrency: text("account_currency").notNull().default("VND"),
    voucherType: text("voucher_type").notNull(),
    voucherId: uuid("voucher_id").notNull(),
    voucherLineId: uuid("voucher_line_id"),
    against: text("against"),
    remarks: text("remarks"),
    reversesEntryId: uuid("reverses_entry_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [primaryKey({ columns: [table.id, table.postingDate] })],
);

export const glEntryStatus = pgTable(
  "gl_entry_status",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    glEntryId: uuid("gl_entry_id").notNull(),
    isCancelled: boolean("is_cancelled").notNull().default(true),
    cancelledAt: timestamp("cancelled_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [primaryKey({ columns: [table.tenantId, table.glEntryId] })],
);

export const accountBalance = pgTable(
  "account_balance",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "restrict" }),
    period: text("period").notNull(),
    debit: numeric("debit", { precision: 18, scale: 4 }).notNull().default("0"),
    credit: numeric("credit", { precision: 18, scale: 4 }).notNull().default("0"),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    primaryKey({ columns: [table.tenantId, table.companyId, table.accountId, table.period] }),
  ],
);
