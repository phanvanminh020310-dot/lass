import { and, asc, eq, sql } from "drizzle-orm";
import {
  canTransition,
  DOCSTATUS,
  DomainError,
  type DocStatus,
  type GlEntryInput,
} from "@lass/core";
import type { LassTransaction } from "../client.js";
import { recordAuditLog } from "../kernel/audit.js";
import { syncChildRows } from "../kernel/child-table.js";
import { assertNoActiveLinkedDocuments } from "../kernel/document-links.js";
import { allocateSeriesName } from "../kernel/naming.js";
import { documentChildRows, documents } from "../schema/kernel.js";
import { postGL, reverseGL } from "./gl-service.js";

export interface JournalEntryLineInput {
  readonly accountId: string;
  readonly debit?: string;
  readonly credit?: string;
  readonly costCenterId?: string | null;
  readonly dimensions?: Record<string, string>;
  readonly remarks?: string | null;
}

export async function createJournalEntry(
  tx: LassTransaction,
  params: {
    readonly tenantId: string;
    readonly companyId: string;
    readonly ownerId: string;
    readonly postingDate: string;
    readonly title: string;
    readonly remarks?: string;
    readonly lines: readonly JournalEntryLineInput[];
  },
): Promise<typeof documents.$inferSelect> {
  const name = await allocateSeriesName(tx, params.tenantId, "JE-{YYYY}-{#####}", {
    date: new Date(`${params.postingDate}T00:00:00Z`),
  });

  const [doc] = await tx
    .insert(documents)
    .values({
      tenantId: params.tenantId,
      doctype: "Journal Entry",
      name,
      docstatus: DOCSTATUS.DRAFT,
      ownerId: params.ownerId,
      companyId: params.companyId,
      title: params.title,
      data: {
        company: params.companyId,
        posting_date: params.postingDate,
        remarks: params.remarks ?? "",
      },
    })
    .returning();

  if (!doc) throw new Error("Không thể tạo bút toán tổng hợp (Journal Entry).");

  await syncChildRows(tx, {
    tenantId: params.tenantId,
    parentId: doc.id,
    parentField: "accounts",
    rows: params.lines.map((line) => ({
      data: {
        accountId: line.accountId,
        debit: line.debit ?? "0",
        credit: line.credit ?? "0",
        costCenterId: line.costCenterId ?? null,
        dimensions: line.dimensions ?? {},
        remarks: line.remarks ?? "",
      },
    })),
  });

  await recordAuditLog(tx, {
    tenantId: params.tenantId,
    doctype: "Journal Entry",
    documentId: doc.id,
    actorId: params.ownerId,
    action: "create",
    before: {},
    after: { name: doc.name, title: doc.title, posting_date: params.postingDate },
  });

  return doc;
}

export async function submitJournalEntry(
  tx: LassTransaction,
  params: { readonly tenantId: string; readonly journalEntryId: string; readonly actorId: string },
): Promise<typeof documents.$inferSelect> {
  const [doc] = await tx
    .select()
    .from(documents)
    .where(and(eq(documents.id, params.journalEntryId), eq(documents.doctype, "Journal Entry")))
    .limit(1);
  if (!doc || !doc.companyId) {
    throw new DomainError("NOT_FOUND", "Không tìm thấy Journal Entry.");
  }

  const check = canTransition(doc.docstatus as DocStatus, "submit", true);
  if (!check.allowed || check.nextDocstatus === null) {
    throw new DomainError("DOCSTATUS_INVALID", check.reason ?? "Không thể ghi sổ Journal Entry.");
  }

  const rows = await tx
    .select()
    .from(documentChildRows)
    .where(
      and(eq(documentChildRows.parentId, doc.id), eq(documentChildRows.parentField, "accounts")),
    )
    .orderBy(asc(documentChildRows.idx));

  const entries: GlEntryInput[] = rows.map((row) => ({
    accountId: String(row.data.accountId ?? ""),
    debit: String(row.data.debit ?? "0"),
    credit: String(row.data.credit ?? "0"),
    costCenterId: typeof row.data.costCenterId === "string" ? row.data.costCenterId : null,
    dimensions:
      typeof row.data.dimensions === "object" && row.data.dimensions !== null
        ? (row.data.dimensions as Record<string, string>)
        : {},
    voucherLineId: row.id,
    remarks: typeof row.data.remarks === "string" ? row.data.remarks : null,
  }));

  const postingDate = String(doc.data.posting_date ?? new Date().toISOString().slice(0, 10));

  await postGL(tx, {
    tenantId: params.tenantId,
    companyId: doc.companyId,
    postingDate,
    voucherType: "Journal Entry",
    voucherId: doc.id,
    entries,
  });

  const [updated] = await tx
    .update(documents)
    .set({
      docstatus: check.nextDocstatus,
      version: sql`${documents.version} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(documents.id, doc.id))
    .returning();
  if (!updated) throw new Error("Không thể cập nhật trạng thái Journal Entry.");

  await recordAuditLog(tx, {
    tenantId: params.tenantId,
    doctype: "Journal Entry",
    documentId: doc.id,
    actorId: params.actorId,
    action: "submit",
    before: { docstatus: doc.docstatus },
    after: { docstatus: updated.docstatus },
  });

  return updated;
}

export async function cancelJournalEntry(
  tx: LassTransaction,
  params: {
    readonly tenantId: string;
    readonly journalEntryId: string;
    readonly actorId: string;
    readonly reversalDate?: string;
  },
): Promise<typeof documents.$inferSelect> {
  const [doc] = await tx
    .select()
    .from(documents)
    .where(and(eq(documents.id, params.journalEntryId), eq(documents.doctype, "Journal Entry")))
    .limit(1);
  if (!doc) throw new DomainError("NOT_FOUND", "Không tìm thấy Journal Entry.");

  const check = canTransition(doc.docstatus as DocStatus, "cancel", true);
  if (!check.allowed || check.nextDocstatus === null) {
    throw new DomainError("DOCSTATUS_INVALID", check.reason ?? "Không thể hủy Journal Entry.");
  }

  await assertNoActiveLinkedDocuments(tx, "Journal Entry", doc.id);

  await reverseGL(tx, {
    tenantId: params.tenantId,
    voucherType: "Journal Entry",
    voucherId: doc.id,
    reversalDate: params.reversalDate,
  });

  const [updated] = await tx
    .update(documents)
    .set({
      docstatus: check.nextDocstatus,
      version: sql`${documents.version} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(documents.id, doc.id))
    .returning();
  if (!updated) throw new Error("Không thể hủy Journal Entry.");

  await recordAuditLog(tx, {
    tenantId: params.tenantId,
    doctype: "Journal Entry",
    documentId: doc.id,
    actorId: params.actorId,
    action: "cancel",
    before: { docstatus: doc.docstatus },
    after: { docstatus: updated.docstatus },
  });

  return updated;
}
