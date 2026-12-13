import {
  boolean,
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
import { companies, sites, tenants } from "./tenant.js";

export const namingCounter = pgTable(
  "naming_counter",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    seriesKey: text("series_key").notNull(),
    current: integer("current").notNull().default(0),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [primaryKey({ columns: [table.tenantId, table.seriesKey] })],
);

export const idempotencyKeys = pgTable(
  "idempotency_keys",
  {
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    idempotencyKey: text("idempotency_key").notNull(),
    method: text("method").notNull(),
    route: text("route").notNull(),
    statusCode: integer("status_code").notNull(),
    responseBody: jsonb("response_body").notNull(),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    expiresAt: timestamp("expires_at", { withTimezone: true }).notNull(),
  },
  (table) => [primaryKey({ columns: [table.tenantId, table.idempotencyKey] })],
);

export const documents = pgTable(
  "documents",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    doctype: text("doctype").notNull(),
    name: text("name").notNull(),
    docstatus: smallint("docstatus").notNull().default(0),
    version: integer("version").notNull().default(1),
    ownerId: uuid("owner_id").notNull(),
    companyId: uuid("company_id").references(() => companies.id, { onDelete: "set null" }),
    siteId: uuid("site_id").references(() => sites.id, { onDelete: "set null" }),
    amendedFrom: text("amended_from"),
    title: text("title").notNull().default(""),
    data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
    custom: jsonb("custom").$type<Record<string, unknown>>().notNull().default({}),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
    updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("documents_tenant_doctype_name_unique").on(table.tenantId, table.doctype, table.name),
  ],
);

export const documentChildRows = pgTable("document_child_rows", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "restrict" }),
  parentId: uuid("parent_id")
    .notNull()
    .references(() => documents.id, { onDelete: "cascade" }),
  parentField: text("parent_field").notNull(),
  idx: integer("idx").notNull(),
  data: jsonb("data").$type<Record<string, unknown>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const userPermissions = pgTable("user_permissions", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "restrict" }),
  userId: uuid("user_id").notNull(),
  allowDoctype: text("allow_doctype").notNull(),
  allowedValue: text("allowed_value").notNull(),
  applyToEmpty: boolean("apply_to_empty").notNull().default(true),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const auditLog = pgTable("audit_log", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "restrict" }),
  doctype: text("doctype").notNull(),
  documentId: uuid("document_id").notNull(),
  actorId: uuid("actor_id").notNull(),
  ip: text("ip"),
  action: text("action").notNull(),
  diff: jsonb("diff").$type<Record<string, { old: unknown; new: unknown }>>().notNull().default({}),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const documentLink = pgTable("document_link", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "restrict" }),
  fromDoctype: text("from_doctype").notNull(),
  fromId: uuid("from_id").notNull(),
  fromLineId: uuid("from_line_id"),
  toDoctype: text("to_doctype").notNull(),
  toId: uuid("to_id").notNull(),
  toLineId: uuid("to_line_id"),
  qty: numeric("qty", { precision: 18, scale: 4 }).notNull().default("0"),
  amount: numeric("amount", { precision: 18, scale: 4 }).notNull().default("0"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const outbox = pgTable("outbox", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "restrict" }),
  eventType: text("event_type").notNull(),
  aggregateType: text("aggregate_type").notNull(),
  aggregateId: uuid("aggregate_id").notNull(),
  payload: jsonb("payload").$type<Record<string, unknown>>().notNull().default({}),
  status: text("status").notNull().default("pending"),
  attempts: integer("attempts").notNull().default(0),
  publishedAt: timestamp("published_at", { withTimezone: true }),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const workflowTasks = pgTable("workflow_tasks", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "restrict" }),
  doctype: text("doctype").notNull(),
  documentId: uuid("document_id").notNull(),
  documentName: text("document_name").notNull(),
  workflowState: text("workflow_state").notNull(),
  assignedRole: text("assigned_role").notNull(),
  assignedUserId: uuid("assigned_user_id"),
  documentOwnerId: uuid("document_owner_id").notNull(),
  status: text("status").notNull().default("open"),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  updatedAt: timestamp("updated_at", { withTimezone: true }).defaultNow().notNull(),
});

export const customFieldDefs = pgTable(
  "custom_field_defs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tenantId: uuid("tenant_id")
      .notNull()
      .references(() => tenants.id, { onDelete: "restrict" }),
    doctype: text("doctype").notNull(),
    fieldname: text("fieldname").notNull(),
    label: text("label").notNull(),
    fieldtype: text("fieldtype").notNull(),
    searchable: boolean("searchable").notNull().default(false),
    indexName: text("index_name"),
    createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
  },
  (table) => [
    unique("custom_field_defs_unique").on(table.tenantId, table.doctype, table.fieldname),
  ],
);

export const documentComments = pgTable("document_comments", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "restrict" }),
  doctype: text("doctype").notNull(),
  documentId: uuid("document_id").notNull(),
  authorId: uuid("author_id").notNull(),
  authorName: text("author_name").notNull(),
  body: text("body").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});

export const documentAttachments = pgTable("document_attachments", {
  id: uuid("id").defaultRandom().primaryKey(),
  tenantId: uuid("tenant_id")
    .notNull()
    .references(() => tenants.id, { onDelete: "restrict" }),
  doctype: text("doctype").notNull(),
  documentId: uuid("document_id").notNull(),
  fileName: text("file_name").notNull(),
  mimeType: text("mime_type").notNull(),
  sizeBytes: integer("size_bytes").notNull(),
  uploadedBy: uuid("uploaded_by").notNull(),
  createdAt: timestamp("created_at", { withTimezone: true }).defaultNow().notNull(),
});
