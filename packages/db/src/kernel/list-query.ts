import {
  and,
  asc,
  desc,
  eq,
  ilike,
  inArray,
  ne,
  or,
  sql,
  type AnyColumn,
  type SQL,
} from "drizzle-orm";
import type { UserPermissionConstraint } from "@lass/core";
import type { LassTransaction } from "../client.js";
import { documents } from "../schema/kernel.js";
import { compileUserPermissionSql } from "./user-permissions.js";

export type ListFilterField = "docstatus" | "siteId" | "companyId" | "name" | "title";
export type ListFilterOperator = "eq" | "neq" | "in" | "ilike";

export interface ListFilterLeaf {
  readonly field: ListFilterField;
  readonly operator: ListFilterOperator;
  readonly value: string | number | readonly (string | number)[];
}

export interface ListFilterGroup {
  readonly op: "and" | "or";
  readonly conditions: readonly ListFilterNode[];
}

export type ListFilterNode = ListFilterLeaf | ListFilterGroup;

export interface ListDocumentsQuery {
  readonly doctype: string;
  readonly filter?: ListFilterNode;
  readonly search?: string;
  readonly sortDir?: "asc" | "desc";
  readonly limit?: number;
  readonly cursor?: string;
  readonly userPermissions?: readonly UserPermissionConstraint[];
}

export interface ListDocumentsPage {
  readonly items: ReadonlyArray<typeof documents.$inferSelect>;
  readonly nextCursor: string | null;
  readonly hasMore: boolean;
}

const FILTER_COLUMNS: Record<ListFilterField, AnyColumn> = {
  docstatus: documents.docstatus,
  siteId: documents.siteId,
  companyId: documents.companyId,
  name: documents.name,
  title: documents.title,
};

interface CursorPayload {
  readonly ts: string;
  readonly id: string;
}

function encodeCursor(payload: CursorPayload): string {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}

function decodeCursor(cursor: string): CursorPayload {
  const parsed = JSON.parse(
    Buffer.from(cursor, "base64url").toString("utf8"),
  ) as Partial<CursorPayload>;
  if (typeof parsed.ts !== "string" || typeof parsed.id !== "string") {
    throw new Error("Cursor phân trang không hợp lệ.");
  }
  return { ts: parsed.ts, id: parsed.id };
}

function compileFilterNode(node: ListFilterNode): SQL | undefined {
  if ("op" in node) {
    const compiled = node.conditions
      .map((c) => compileFilterNode(c))
      .filter((c): c is SQL => c !== undefined);
    if (compiled.length === 0) return undefined;
    return node.op === "and" ? and(...compiled) : or(...compiled);
  }

  const col = FILTER_COLUMNS[node.field];
  switch (node.operator) {
    case "eq":
      return eq(col, node.value);
    case "neq":
      return ne(col, node.value);
    case "in":
      if (!Array.isArray(node.value) || node.value.length === 0) {
        return sql`false`;
      }
      return inArray(col, [...node.value]);
    case "ilike":
      return ilike(col, `%${String(node.value)}%`);
  }
}

export async function queryDocumentsList(
  tx: LassTransaction,
  query: ListDocumentsQuery,
): Promise<ListDocumentsPage> {
  const pageSize = Math.min(Math.max(query.limit ?? 25, 1), 100);
  const sortDir = query.sortDir ?? "desc";

  const clauses: SQL[] = [eq(documents.doctype, query.doctype)];

  if (query.filter) {
    const filterSql = compileFilterNode(query.filter);
    if (filterSql) clauses.push(filterSql);
  }

  if (query.search && query.search.trim().length > 0) {
    clauses.push(ilike(documents.title, `%${query.search.trim()}%`));
  }

  if (query.userPermissions && query.userPermissions.length > 0) {
    const permSql = compileUserPermissionSql(query.userPermissions, {
      Company: documents.companyId,
      Site: documents.siteId,
    });
    if (permSql) clauses.push(permSql);
  }

  if (query.cursor) {
    const { ts, id } = decodeCursor(query.cursor);
    if (sortDir === "desc") {
      clauses.push(
        sql`(${documents.createdAt}, ${documents.id}) < (${ts}::timestamptz, ${id}::uuid)`,
      );
    } else {
      clauses.push(
        sql`(${documents.createdAt}, ${documents.id}) > (${ts}::timestamptz, ${id}::uuid)`,
      );
    }
  }

  const orderByClauses =
    sortDir === "desc"
      ? [desc(documents.createdAt), desc(documents.id)]
      : [asc(documents.createdAt), asc(documents.id)];

  const rows = await tx
    .select({
      doc: documents,
      cursorTs: sql<string>`to_char(${documents.createdAt} AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"')`,
    })
    .from(documents)
    .where(and(...clauses))
    .orderBy(...orderByClauses)
    .limit(pageSize + 1);

  const hasMore = rows.length > pageSize;
  const sliced = hasMore ? rows.slice(0, pageSize) : rows;
  const items = sliced.map((r) => r.doc);
  const last = sliced[sliced.length - 1];
  const nextCursor = hasMore && last ? encodeCursor({ ts: last.cursorTs, id: last.doc.id }) : null;

  return { items, nextCursor, hasMore };
}
