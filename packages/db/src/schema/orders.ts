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
import { items } from "./invoicing.js";
import { companies, tenants } from "./tenant.js";

export const commercialOrders = pgTable(
  "commercial_orders",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    companyId: uuid("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "restrict" }),
    orderType: text("order_type").notNull(),
    name: text("name").notNull(),
    docstatus: smallint("docstatus").notNull().default(1),
    workflowState: text("workflow_state").notNull().default("Đã duyệt"),
    ownerId: uuid("owner_id").notNull(),
    partyId: uuid("party_id").notNull(),
    partyName: text("party_name").notNull(),
    transactionDate: date("transaction_date").notNull(),
    currency: text("currency").notNull().default("VND"),
    grandTotal: numeric("grand_total", { precision: 18, scale: 4 }).notNull().default("0"),
    perDelivered: numeric("per_delivered", { precision: 6, scale: 2 }).notNull().default("0"),
    perReceived: numeric("per_received", { precision: 6, scale: 2 }).notNull().default("0"),
    perBilled: numeric("per_billed", { precision: 6, scale: 2 }).notNull().default("0"),
    sourceOrderId: uuid("source_order_id"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [unique("commercial_orders_unique").on(t.tenantId, t.name)],
);

export const commercialOrderLines = pgTable("commercial_order_lines", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "restrict" }),
  orderId: uuid("order_id")
    .notNull()
    .references(() => commercialOrders.id, { onDelete: "cascade" }),
  idx: integer("idx").notNull(),
  itemId: uuid("item_id").references(() => items.id, { onDelete: "set null" }),
  itemCode: text("item_code").notNull(),
  qty: numeric("qty", { precision: 18, scale: 4 }).notNull(),
  deliveredQty: numeric("delivered_qty", { precision: 18, scale: 4 }).notNull().default("0"),
  receivedQty: numeric("received_qty", { precision: 18, scale: 4 }).notNull().default("0"),
  billedQty: numeric("billed_qty", { precision: 18, scale: 4 }).notNull().default("0"),
  rate: numeric("rate", { precision: 18, scale: 4 }).notNull(),
  amount: numeric("amount", { precision: 18, scale: 4 }).notNull(),
  sourceLineId: uuid("source_line_id"),
});
