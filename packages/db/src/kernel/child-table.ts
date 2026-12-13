import { and, asc, eq, inArray } from "drizzle-orm";
import { DomainError } from "@lass/core";
import type { LassTransaction } from "../client.js";
import { documentChildRows } from "../schema/kernel.js";

export interface IncomingChildRow {
  readonly id?: string;
  readonly data: Record<string, unknown>;
}

export interface PersistedChildRow {
  readonly id: string;
  readonly parentId: string;
  readonly parentField: string;
  readonly idx: number;
  readonly data: Record<string, unknown>;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export async function syncChildRows(
  tx: LassTransaction,
  params: {
    readonly tenantId: string;
    readonly parentId: string;
    readonly parentField: string;
    readonly rows: readonly IncomingChildRow[];
  },
): Promise<readonly PersistedChildRow[]> {
  const existing = await tx
    .select({ id: documentChildRows.id })
    .from(documentChildRows)
    .where(
      and(
        eq(documentChildRows.parentId, params.parentId),
        eq(documentChildRows.parentField, params.parentField),
      ),
    );

  const existingIds = new Set(existing.map((r) => r.id));
  const incomingIds = new Set<string>();

  for (const row of params.rows) {
    if (row.id !== undefined) {
      if (!existingIds.has(row.id)) {
        throw new DomainError(
          "VALIDATION",
          `Dòng con không tồn tại hoặc không thuộc chứng từ này (${row.id}).`,
        );
      }
      incomingIds.add(row.id);
    }
  }

  const toDelete = [...existingIds].filter((id) => !incomingIds.has(id));
  if (toDelete.length > 0) {
    await tx
      .delete(documentChildRows)
      .where(
        and(
          eq(documentChildRows.parentId, params.parentId),
          eq(documentChildRows.parentField, params.parentField),
          inArray(documentChildRows.id, toDelete),
        ),
      );
  }

  for (let i = 0; i < params.rows.length; i++) {
    const row = params.rows[i];
    if (!row) continue;
    const idx = i + 1;

    if (row.id !== undefined) {
      await tx
        .update(documentChildRows)
        .set({ idx, data: row.data, updatedAt: new Date() })
        .where(
          and(
            eq(documentChildRows.id, row.id),
            eq(documentChildRows.parentId, params.parentId),
            eq(documentChildRows.parentField, params.parentField),
          ),
        );
    } else {
      await tx.insert(documentChildRows).values({
        tenantId: params.tenantId,
        parentId: params.parentId,
        parentField: params.parentField,
        idx,
        data: row.data,
      });
    }
  }

  return tx
    .select({
      id: documentChildRows.id,
      parentId: documentChildRows.parentId,
      parentField: documentChildRows.parentField,
      idx: documentChildRows.idx,
      data: documentChildRows.data,
      createdAt: documentChildRows.createdAt,
      updatedAt: documentChildRows.updatedAt,
    })
    .from(documentChildRows)
    .where(
      and(
        eq(documentChildRows.parentId, params.parentId),
        eq(documentChildRows.parentField, params.parentField),
      ),
    )
    .orderBy(asc(documentChildRows.idx));
}
