import { jsonb, pgTable, text, timestamp, unique, uuid } from "drizzle-orm/pg-core";
import { tenants } from "./tenant.js";

export const savedReportViews = pgTable(
  "saved_report_views",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    ownerId: uuid("owner_id").notNull(),
    name: text("name").notNull(),
    doctype: text("doctype").notNull(),
    columns: jsonb("columns").$type<string[]>().notNull().default([]),
    filters: jsonb("filters").$type<Record<string, unknown>>().notNull().default({}),
    groupBy: text("group_by"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (t) => [unique("saved_report_views_unique").on(t.tenantId, t.ownerId, t.name)],
);
