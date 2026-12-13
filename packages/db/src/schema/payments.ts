import {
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
import { accounts } from "./accounting.js";
import { companies, tenants } from "./tenant.js";

export const paymentLedgerEntry = pgTable("payment_ledger_entry", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "restrict" }),
  companyId: uuid("company_id")
    .notNull()
    .references(() => companies.id, { onDelete: "restrict" }),
  partyType: text("party_type").notNull(),
  partyId: uuid("party_id").notNull(),
  accountId: uuid("account_id")
    .notNull()
    .references(() => accounts.id, { onDelete: "restrict" }),
  voucherType: text("voucher_type").notNull(),
  voucherId: uuid("voucher_id").notNull(),
  againstVoucherType: text("against_voucher_type").notNull(),
  againstVoucherId: uuid("against_voucher_id").notNull(),
  amount: numeric("amount", { precision: 18, scale: 4 }).notNull(),
  currency: text("currency").notNull().default("VND"),
  dueDate: date("due_date"),
  postingDate: date("posting_date").notNull(),
  reversesEntryId: uuid("reverses_entry_id"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const paymentEntries = pgTable(
  "payment_entries",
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
    version: integer("version").notNull().default(1),
    ownerId: uuid("owner_id").notNull(),
    paymentType: text("payment_type").notNull(),
    partyType: text("party_type"),
    partyId: uuid("party_id"),
    partyName: text("party_name").notNull().default(""),
    paidFromAccountId: uuid("paid_from_account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "restrict" }),
    paidToAccountId: uuid("paid_to_account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "restrict" }),
    postingDate: date("posting_date").notNull(),
    currency: text("currency").notNull().default("VND"),
    exchangeRate: numeric("exchange_rate", { precision: 18, scale: 6 }).notNull().default("1"),
    paidAmount: numeric("paid_amount", { precision: 18, scale: 4 }).notNull(),
    allocatedAmount: numeric("allocated_amount", { precision: 18, scale: 4 })
      .notNull()
      .default("0"),
    unallocatedAmount: numeric("unallocated_amount", { precision: 18, scale: 4 })
      .notNull()
      .default("0"),
    referenceNo: text("reference_no"),
    remarks: text("remarks"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [unique("payment_entries_unique").on(t.tenantId, t.name)],
);

export const bankAccounts = pgTable(
  "bank_accounts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    accountId: uuid("account_id")
      .notNull()
      .references(() => accounts.id, { onDelete: "restrict" }),
    bankName: text("bank_name").notNull(),
    accountNumber: text("account_number").notNull(),
    currency: text("currency").notNull().default("VND"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [unique("bank_accounts_unique").on(t.tenantId, t.companyId, t.accountNumber)],
);

export const bankTransactions = pgTable("bank_transactions", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "restrict" }),
  bankAccountId: uuid("bank_account_id")
    .notNull()
    .references(() => bankAccounts.id, { onDelete: "cascade" }),
  transactionDate: date("transaction_date").notNull(),
  amount: numeric("amount", { precision: 18, scale: 4 }).notNull(),
  reference: text("reference").notNull().default(""),
  description: text("description").notNull().default(""),
  matchedPaymentId: uuid("matched_payment_id").references(() => paymentEntries.id, {
    onDelete: "set null",
  }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
