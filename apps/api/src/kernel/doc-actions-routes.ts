import type { FastifyInstance, FastifyRequest } from "fastify";
import { buildAmendmentName, canTransition, DOCSTATUS, type DocStatus } from "@lass/core";
import {
  and,
  assertNoActiveLinkedDocuments,
  documents,
  eq,
  inTenantTransaction,
  loadUserPermissions,
  recordAuditLog,
  sql,
  type LassDatabase,
} from "@lass/db";
import { AppError, ok } from "../errors.js";
import { computeDocPermissionsForAuth, getDocTypeMeta } from "./doc-helpers.js";

export function registerDocActionRoutes(
  app: FastifyInstance,
  db: LassDatabase,
  requireAuth: (request: FastifyRequest) => Promise<void>,
): void {
  app.post<{ Params: { doctype: string; id: string } }>(
    "/api/v1/docs/:doctype/:id/submit",
    { preHandler: requireAuth },
    async (request) => {
      const auth = request.auth;
      if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

      const { doctype, id } = request.params;
      const meta = getDocTypeMeta(doctype);

      const updated = await inTenantTransaction(db, auth.tenantId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(documents)
          .where(and(eq(documents.id, id), eq(documents.doctype, doctype)))
          .limit(1);
        if (!existing) throw new AppError("NOT_FOUND", "Không tìm thấy chứng từ.");

        const userPerms = await loadUserPermissions(tx, auth.userId);
        const perms = computeDocPermissionsForAuth(auth, doctype, userPerms, existing);
        if (!perms.can_submit) {
          throw new AppError("FORBIDDEN", "Bạn không có quyền ghi sổ chứng từ này.");
        }

        const check = canTransition(
          existing.docstatus as DocStatus,
          "submit",
          meta?.isSubmittable ?? true,
        );
        if (!check.allowed || check.nextDocstatus === null) {
          throw new AppError("DOCSTATUS_INVALID", check.reason ?? "Không thể ghi sổ chứng từ.");
        }

        const [saved] = await tx
          .update(documents)
          .set({
            docstatus: check.nextDocstatus,
            version: sql`${documents.version} + 1`,
            updatedAt: new Date(),
          })
          .where(and(eq(documents.id, id), eq(documents.doctype, doctype)))
          .returning();
        if (!saved) throw new AppError("INTERNAL", "Không thể ghi sổ chứng từ.");

        await recordAuditLog(tx, {
          tenantId: auth.tenantId,
          doctype,
          documentId: saved.id,
          actorId: auth.userId,
          ip: request.ip,
          action: "submit",
          before: { docstatus: existing.docstatus },
          after: { docstatus: saved.docstatus },
        });

        return {
          ...saved,
          permissions: computeDocPermissionsForAuth(auth, doctype, userPerms, saved),
        };
      });

      return ok(updated);
    },
  );

  app.post<{ Params: { doctype: string; id: string } }>(
    "/api/v1/docs/:doctype/:id/cancel",
    { preHandler: requireAuth },
    async (request) => {
      const auth = request.auth;
      if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

      const { doctype, id } = request.params;
      const meta = getDocTypeMeta(doctype);

      const updated = await inTenantTransaction(db, auth.tenantId, async (tx) => {
        const [existing] = await tx
          .select()
          .from(documents)
          .where(and(eq(documents.id, id), eq(documents.doctype, doctype)))
          .limit(1);
        if (!existing) throw new AppError("NOT_FOUND", "Không tìm thấy chứng từ.");

        const userPerms = await loadUserPermissions(tx, auth.userId);
        const perms = computeDocPermissionsForAuth(auth, doctype, userPerms, existing);
        if (!perms.can_cancel) {
          throw new AppError("FORBIDDEN", "Bạn không có quyền hủy chứng từ này.");
        }

        const check = canTransition(
          existing.docstatus as DocStatus,
          "cancel",
          meta?.isSubmittable ?? true,
        );
        if (!check.allowed || check.nextDocstatus === null) {
          throw new AppError("DOCSTATUS_INVALID", check.reason ?? "Không thể hủy chứng từ.");
        }

        await assertNoActiveLinkedDocuments(tx, doctype, id);

        const [saved] = await tx
          .update(documents)
          .set({
            docstatus: check.nextDocstatus,
            version: sql`${documents.version} + 1`,
            updatedAt: new Date(),
          })
          .where(and(eq(documents.id, id), eq(documents.doctype, doctype)))
          .returning();
        if (!saved) throw new AppError("INTERNAL", "Không thể hủy chứng từ.");

        await recordAuditLog(tx, {
          tenantId: auth.tenantId,
          doctype,
          documentId: saved.id,
          actorId: auth.userId,
          ip: request.ip,
          action: "cancel",
          before: { docstatus: existing.docstatus },
          after: { docstatus: saved.docstatus },
        });

        return {
          ...saved,
          permissions: computeDocPermissionsForAuth(auth, doctype, userPerms, saved),
        };
      });

      return ok(updated);
    },
  );

  app.post<{ Params: { doctype: string; id: string } }>(
    "/api/v1/docs/:doctype/:id/amend",
    { preHandler: requireAuth },
    async (request, reply) => {
      const auth = request.auth;
      if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

      const { doctype, id } = request.params;
      const meta = getDocTypeMeta(doctype);

      const created = await inTenantTransaction(db, auth.tenantId, async (tx) => {
        const [source] = await tx
          .select()
          .from(documents)
          .where(and(eq(documents.id, id), eq(documents.doctype, doctype)))
          .limit(1);
        if (!source) throw new AppError("NOT_FOUND", "Không tìm thấy chứng từ gốc.");

        const userPerms = await loadUserPermissions(tx, auth.userId);
        const perms = computeDocPermissionsForAuth(auth, doctype, userPerms, source);
        if (!perms.can_amend) {
          throw new AppError("FORBIDDEN", "Bạn không có quyền sửa đổi (Amend) chứng từ này.");
        }

        const check = canTransition(
          source.docstatus as DocStatus,
          "amend",
          meta?.isSubmittable ?? true,
        );
        if (!check.allowed) {
          throw new AppError("DOCSTATUS_INVALID", check.reason ?? "Không thể sửa đổi chứng từ.");
        }

        const amendedName = buildAmendmentName(source.name, source.amendedFrom !== null);
        const [saved] = await tx
          .insert(documents)
          .values({
            tenantId: auth.tenantId,
            doctype,
            name: amendedName,
            docstatus: DOCSTATUS.DRAFT,
            ownerId: auth.userId,
            companyId: source.companyId,
            siteId: source.siteId,
            amendedFrom: source.name,
            title: source.title,
            data: source.data,
            custom: source.custom,
          })
          .returning();
        if (!saved) throw new AppError("INTERNAL", "Không thể tạo bản sửa đổi.");

        await recordAuditLog(tx, {
          tenantId: auth.tenantId,
          doctype,
          documentId: saved.id,
          actorId: auth.userId,
          ip: request.ip,
          action: "amend",
          before: {},
          after: { name: saved.name, amendedFrom: saved.amendedFrom },
        });

        return {
          ...saved,
          permissions: computeDocPermissionsForAuth(auth, doctype, userPerms, saved),
        };
      });

      return reply.status(201).send(ok(created));
    },
  );
}
