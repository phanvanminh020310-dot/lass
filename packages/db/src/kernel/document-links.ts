import { and, eq } from "drizzle-orm";
import { DOCSTATUS, DomainError, type LinkedDocumentRef } from "@lass/core";
import type { LassTransaction } from "../client.js";
import { documentLink, documents } from "../schema/kernel.js";

export interface CreateDocumentLinkParams {
  readonly tenantId: string;
  readonly fromDoctype: string;
  readonly fromId: string;
  readonly fromLineId?: string | null;
  readonly toDoctype: string;
  readonly toId: string;
  readonly toLineId?: string | null;
  readonly qty?: string;
  readonly amount?: string;
}

export async function createDocumentLink(
  tx: LassTransaction,
  params: CreateDocumentLinkParams,
): Promise<{ id: string }> {
  const [inserted] = await tx
    .insert(documentLink)
    .values({
      tenantId: params.tenantId,
      fromDoctype: params.fromDoctype,
      fromId: params.fromId,
      fromLineId: params.fromLineId ?? null,
      toDoctype: params.toDoctype,
      toId: params.toId,
      toLineId: params.toLineId ?? null,
      qty: params.qty ?? "0",
      amount: params.amount ?? "0",
    })
    .returning({ id: documentLink.id });

  if (!inserted) {
    throw new Error("Không thể tạo liên kết chứng từ (document_link).");
  }
  return inserted;
}

export async function findActiveLinkedDocuments(
  tx: LassTransaction,
  fromDoctype: string,
  fromId: string,
): Promise<readonly LinkedDocumentRef[]> {
  const rows = await tx
    .select({
      doctype: documentLink.toDoctype,
      id: documents.id,
      name: documents.name,
    })
    .from(documentLink)
    .innerJoin(documents, eq(documentLink.toId, documents.id))
    .where(
      and(
        eq(documentLink.fromDoctype, fromDoctype),
        eq(documentLink.fromId, fromId),
        eq(documents.docstatus, DOCSTATUS.SUBMITTED),
      ),
    );

  return rows;
}

export async function assertNoActiveLinkedDocuments(
  tx: LassTransaction,
  fromDoctype: string,
  fromId: string,
): Promise<void> {
  const linked = await findActiveLinkedDocuments(tx, fromDoctype, fromId);
  if (linked.length > 0) {
    const summary = linked.map((l) => `${l.doctype} (${l.name})`).join(", ");
    throw new DomainError(
      "LINKED_DOCUMENTS",
      `Không thể hủy/xóa chứng từ do đang được chứng từ đã ghi sổ tham chiếu: ${summary}.`,
      { details: linked },
    );
  }
}
