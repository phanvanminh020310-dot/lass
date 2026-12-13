import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { DOCSTATUS } from "@lass/core";
import {
  and,
  asc,
  documentChildRows,
  documents,
  eq,
  inTenantTransaction,
  loadUserPermissions,
  recordAuditLog,
  sql,
  syncChildRows,
  type LassDatabase,
} from "@lass/db";
import { AppError, ok } from "../errors.js";
import {
  computeChildGridTotals,
  computeDocPermissionsForAuth,
  getDocTypeMeta,
} from "./doc-helpers.js";

const childRowSchema = z.object({
  id: z.string().uuid().optional(),
  data: z.record(z.string(), z.unknown()),
});

const patchDocBodySchema = z.object({
  title: z.string().optional(),
  companyId: z.string().uuid().nullable().optional(),
  siteId: z.string().uuid().nullable().optional(),
  data: z.record(z.string(), z.unknown()).optional(),
  custom: z.record(z.string(), z.unknown()).optional(),
  items: z.array(childRowSchema).optional(),
});

export function parseIfMatchVersion(header: string | undefined): number {
  if (!header) {
    throw new AppError(
      "VALIDATION",
      "Thiếu header If-Match để kiểm tra phiên bản (optimistic lock).",
    );
  }
  const cleaned = header.trim().replace(/^W\//, "").replace(/^"|"$/g, "");
  if (!/^\d+$/.test(cleaned)) {
    throw new AppError("VALIDATION", `Header If-Match không hợp lệ: "${header}".`);
  }
  return Number.parseInt(cleaned, 10);
}

export function registerKernelDocPatchRoute(
  app: FastifyInstance,
  db: LassDatabase,
  requireAuth: (request: FastifyRequest) => Promise<void>,
): void {
  app.patch<{ Params: { doctype: string; id: string } }>(
    "/api/v1/docs/:doctype/:id",
    { preHandler: requireAuth },
    async (request, reply) => {
      const auth = request.auth;
      if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

      const expectedVersion = parseIfMatchVersion(
        typeof request.headers["if-match"] === "string" ? request.headers["if-match"] : undefined,
      );
      const patch = patchDocBodySchema.parse(request.body ?? {});
      const { doctype, id } = request.params;
      const meta = getDocTypeMeta(doctype);

      const updated = await inTenantTransaction(db, auth.tenantId, async (tx) => {
        const [beforeDoc] = await tx
          .select()
          .from(documents)
          .where(and(eq(documents.id, id), eq(documents.doctype, doctype)))
          .limit(1);
        if (!beforeDoc) throw new AppError("NOT_FOUND", "Không tìm thấy chứng từ yêu cầu.");

        if (beforeDoc.docstatus === DOCSTATUS.CANCELLED) {
          throw new AppError("DOCSTATUS_INVALID", "Không thể chỉnh sửa chứng từ đã hủy.");
        }

        if (beforeDoc.docstatus === DOCSTATUS.SUBMITTED && meta) {
          const allowOnSubmitSet = new Set(
            meta.fields.filter((f) => f.allowOnSubmit === true).map((f) => f.fieldname),
          );
          if (patch.data) {
            const disallowed = Object.keys(patch.data).filter(
              (k) =>
                JSON.stringify(patch.data?.[k]) !== JSON.stringify(beforeDoc.data[k]) &&
                !allowOnSubmitSet.has(k),
            );
            if (disallowed.length > 0) {
              throw new AppError(
                "DOCSTATUS_INVALID",
                `Không thể sửa trường sau khi đã ghi sổ: ${disallowed.join(", ")}.`,
              );
            }
          }
          if (patch.items !== undefined) {
            throw new AppError("DOCSTATUS_INVALID", "Không thể sửa bảng con sau khi đã ghi sổ.");
          }
        }

        const rows = await tx
          .update(documents)
          .set({
            ...(patch.title !== undefined ? { title: patch.title } : {}),
            ...(patch.companyId !== undefined ? { companyId: patch.companyId } : {}),
            ...(patch.siteId !== undefined ? { siteId: patch.siteId } : {}),
            ...(patch.data !== undefined ? { data: patch.data } : {}),
            ...(patch.custom !== undefined ? { custom: patch.custom } : {}),
            version: sql`${documents.version} + 1`,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(documents.id, id),
              eq(documents.doctype, doctype),
              eq(documents.version, expectedVersion),
            ),
          )
          .returning();

        const saved = rows[0];
        if (!saved) {
          throw new AppError(
            "CONFLICT",
            "Bản ghi đã bị thay đổi bởi phiên khác. Vui lòng tải lại trước khi lưu.",
          );
        }

        const persistedItems =
          patch.items !== undefined
            ? await syncChildRows(tx, {
                tenantId: auth.tenantId,
                parentId: saved.id,
                parentField: "items",
                rows: patch.items,
              })
            : await tx
                .select()
                .from(documentChildRows)
                .where(
                  and(
                    eq(documentChildRows.parentId, id),
                    eq(documentChildRows.parentField, "items"),
                  ),
                )
                .orderBy(asc(documentChildRows.idx));

        await recordAuditLog(tx, {
          tenantId: auth.tenantId,
          doctype,
          documentId: saved.id,
          actorId: auth.userId,
          ip: request.ip,
          action: "update",
          before: { title: beforeDoc.title, data: beforeDoc.data, custom: beforeDoc.custom },
          after: { title: saved.title, data: saved.data, custom: saved.custom },
        });

        const userPerms = await loadUserPermissions(tx, auth.userId);
        return {
          ...saved,
          items: persistedItems,
          serverTotals: computeChildGridTotals(persistedItems),
          permissions: computeDocPermissionsForAuth(auth, doctype, userPerms, saved),
        };
      });

      return reply.status(200).header("ETag", `"${updated.version}"`).send(ok(updated));
    },
  );
}
