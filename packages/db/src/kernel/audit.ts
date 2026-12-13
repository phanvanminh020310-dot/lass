import { computeFieldDiff, type FieldDiffMap } from "@lass/core";
import type { LassTransaction } from "../client.js";
import { auditLog } from "../schema/kernel.js";

export interface RecordAuditParams {
  readonly tenantId: string;
  readonly doctype: string;
  readonly documentId: string;
  readonly actorId: string;
  readonly ip?: string | null;
  readonly action: string;
  readonly before: Readonly<Record<string, unknown>>;
  readonly after: Readonly<Record<string, unknown>>;
}

export async function recordAuditLog(
  tx: LassTransaction,
  params: RecordAuditParams,
): Promise<{ id: string; diff: FieldDiffMap } | null> {
  const diff = computeFieldDiff(params.before, params.after);
  if (Object.keys(diff).length === 0 && params.action === "update") {
    return null;
  }

  const [inserted] = await tx
    .insert(auditLog)
    .values({
      tenantId: params.tenantId,
      doctype: params.doctype,
      documentId: params.documentId,
      actorId: params.actorId,
      ip: params.ip ?? null,
      action: params.action,
      diff,
    })
    .returning({ id: auditLog.id });

  if (!inserted) {
    throw new Error("Không thể ghi nhật ký kiểm toán (audit_log).");
  }
  return { id: inserted.id, diff };
}
