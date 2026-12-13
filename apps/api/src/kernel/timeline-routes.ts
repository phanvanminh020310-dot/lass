import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  and,
  auditLog,
  desc,
  documentAttachments,
  documentComments,
  eq,
  inTenantTransaction,
  type LassDatabase,
} from "@lass/db";
import { AppError, ok } from "../errors.js";

const createCommentSchema = z.object({
  body: z.string().min(1, "Nội dung bình luận không được để trống.").max(4000),
});

const createAttachmentSchema = z.object({
  fileName: z.string().min(1, "Tên tệp không được để trống.").max(255),
  mimeType: z.string().min(1).default("application/octet-stream"),
  sizeBytes: z.number().int().min(0).default(0),
});

export function registerTimelineRoutes(
  app: FastifyInstance,
  db: LassDatabase,
  requireAuth: (request: FastifyRequest) => Promise<void>,
): void {
  app.get<{ Params: { doctype: string; id: string } }>(
    "/api/v1/docs/:doctype/:id/timeline",
    { preHandler: requireAuth },
    async (request) => {
      const auth = request.auth;
      if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

      const { doctype, id } = request.params;
      const data = await inTenantTransaction(db, auth.tenantId, async (tx) => {
        const [audit, comments, attachments] = await Promise.all([
          tx
            .select()
            .from(auditLog)
            .where(and(eq(auditLog.doctype, doctype), eq(auditLog.documentId, id)))
            .orderBy(desc(auditLog.createdAt))
            .limit(50),
          tx
            .select()
            .from(documentComments)
            .where(and(eq(documentComments.doctype, doctype), eq(documentComments.documentId, id)))
            .orderBy(desc(documentComments.createdAt))
            .limit(50),
          tx
            .select()
            .from(documentAttachments)
            .where(
              and(eq(documentAttachments.doctype, doctype), eq(documentAttachments.documentId, id)),
            )
            .orderBy(desc(documentAttachments.createdAt))
            .limit(50),
        ]);
        return { audit, comments, attachments };
      });
      return ok(data);
    },
  );

  app.post<{ Params: { doctype: string; id: string } }>(
    "/api/v1/docs/:doctype/:id/comments",
    { preHandler: requireAuth },
    async (request, reply) => {
      const auth = request.auth;
      if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

      const body = createCommentSchema.parse(request.body ?? {});
      const created = await inTenantTransaction(db, auth.tenantId, async (tx) => {
        const [row] = await tx
          .insert(documentComments)
          .values({
            tenantId: auth.tenantId,
            doctype: request.params.doctype,
            documentId: request.params.id,
            authorId: auth.userId,
            authorName: auth.email,
            body: body.body,
          })
          .returning();
        if (!row) throw new AppError("INTERNAL", "Không thể lưu bình luận.");
        return row;
      });
      return reply.status(201).send(ok(created));
    },
  );

  app.post<{ Params: { doctype: string; id: string } }>(
    "/api/v1/docs/:doctype/:id/attachments",
    { preHandler: requireAuth },
    async (request, reply) => {
      const auth = request.auth;
      if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

      const body = createAttachmentSchema.parse(request.body ?? {});
      const created = await inTenantTransaction(db, auth.tenantId, async (tx) => {
        const [row] = await tx
          .insert(documentAttachments)
          .values({
            tenantId: auth.tenantId,
            doctype: request.params.doctype,
            documentId: request.params.id,
            fileName: body.fileName,
            mimeType: body.mimeType,
            sizeBytes: body.sizeBytes,
            uploadedBy: auth.userId,
          })
          .returning();
        if (!row) throw new AppError("INTERNAL", "Không thể lưu thông tin tệp đính kèm.");
        return row;
      });
      return reply.status(201).send(ok(created));
    },
  );
}
