import { and, eq, sql } from "drizzle-orm";
import type { Pool } from "pg";
import { DomainError } from "@lass/core";
import type { LassTransaction } from "../client.js";
import { customFieldDefs, documents } from "../schema/kernel.js";

const SAFE_FIELDNAME_REGEX = /^[a-z][a-z0-9_]{0,48}$/;

export function assertSafeCustomFieldname(fieldname: string): void {
  if (!SAFE_FIELDNAME_REGEX.test(fieldname)) {
    throw new DomainError(
      "VALIDATION",
      `Tên custom field không hợp lệ (chỉ gồm a-z, 0-9, _ và bắt đầu bằng chữ cái): "${fieldname}".`,
    );
  }
}

export function customFieldIndexName(fieldname: string): string {
  assertSafeCustomFieldname(fieldname);
  return `idx_docs_custom_${fieldname}`;
}

export interface RegisterCustomFieldParams {
  readonly tenantId: string;
  readonly doctype: string;
  readonly fieldname: string;
  readonly label: string;
  readonly fieldtype: string;
  readonly searchable?: boolean;
}

export async function registerCustomField(
  tx: LassTransaction,
  adminPool: Pool,
  params: RegisterCustomFieldParams,
): Promise<{ id: string; indexName: string | null }> {
  assertSafeCustomFieldname(params.fieldname);
  const searchable = params.searchable === true;
  const idxName = searchable ? customFieldIndexName(params.fieldname) : null;

  const [inserted] = await tx
    .insert(customFieldDefs)
    .values({
      tenantId: params.tenantId,
      doctype: params.doctype,
      fieldname: params.fieldname,
      label: params.label,
      fieldtype: params.fieldtype,
      searchable,
      indexName: idxName,
    })
    .onConflictDoUpdate({
      target: [customFieldDefs.tenantId, customFieldDefs.doctype, customFieldDefs.fieldname],
      set: {
        label: params.label,
        fieldtype: params.fieldtype,
        searchable,
        indexName: idxName,
      },
    })
    .returning({ id: customFieldDefs.id });

  if (!inserted) {
    throw new Error("Không thể đăng ký custom field.");
  }

  if (idxName) {
    await adminPool.query(
      `CREATE INDEX IF NOT EXISTS "${idxName}" ON documents (tenant_id, doctype, jsonb_custom_text(custom, '${params.fieldname}'))`,
    );
  }

  return { id: inserted.id, indexName: idxName };
}

export async function queryByCustomField(
  tx: LassTransaction,
  doctype: string,
  fieldname: string,
  value: string,
): Promise<ReadonlyArray<typeof documents.$inferSelect>> {
  assertSafeCustomFieldname(fieldname);
  const fieldKey = sql.raw(`'${fieldname}'`);
  return tx
    .select()
    .from(documents)
    .where(
      and(
        eq(documents.doctype, doctype),
        sql`jsonb_custom_text(${documents.custom}, ${fieldKey}) = ${value}`,
      ),
    )
    .limit(50);
}
