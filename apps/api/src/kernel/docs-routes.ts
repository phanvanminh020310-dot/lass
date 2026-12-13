import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  allocateSeriesName,
  and,
  compileUserPermissionSql,
  desc,
  documents,
  eq,
  inTenantTransaction,
  loadUserPermissions,
  recordAuditLog,
  sql,
  type LassDatabase,
} from "@lass/db";
import { AppError, ok } from "../errors.js";
import { executeIdempotent } from "./idempotency.js";

const createDocBodySchema = z.object({
  title: z.string().default(""),
  companyId: z.string().uuid().optional(),
  siteId: z.string().uuid().optional(),
  data: z.record(z.string(), z.unknown()).default({}),
  custom: z.record(z.string(), z.unknown()).default({}),
});

const patchDocBodySchema = z.object({
  title: z.string().optional(),
  data: z.record(z.string(), z.unknown()).optional(),
  custom: z.record(z.string(), z.unknown()).optional(),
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

export function registerKernelDocsRoutes(
  app: FastifyInstance,
  db: LassDatabase,
  requireAuth: (request: FastifyRequest) => Promise<void>,
): void {
  app.post<{ Params: { doctype: string } }>(
    "/api/v1/docs/:doctype",
    { preHandler: requireAuth },
    async (request, reply) => {
      const auth = request.auth;
      if (!auth) {
        throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
      }

      const body = createDocBodySchema.parse(request.body ?? {});
      const doctype = request.params.doctype;
      const idempotencyKey =
        typeof request.headers["idempotency-key"] === "string"
          ? request.headers["idempotency-key"]
          : undefined;

      const result = await inTenantTransaction(db, auth.tenantId, (tx) =>
        executeIdempotent(
          tx,
          {
            tenantId: auth.tenantId,
            key: idempotencyKey,
            method: "POST",
            route: `/api/v1/docs/${doctype}`,
          },
          async () => {
            const prefix =
              doctype
                .toUpperCase()
                .replace(/[^A-Z0-9]/g, "")
                .slice(0, 6) || "DOC";
            const name = await allocateSeriesName(tx, auth.tenantId, `${prefix}-{YYYY}-{#####}`);

            const [created] = await tx
              .insert(documents)
              .values({
                tenantId: auth.tenantId,
                doctype,
                name,
                ownerId: auth.userId,
                companyId: body.companyId ?? null,
                siteId: body.siteId ?? null,
                title: body.title,
                data: body.data,
                custom: body.custom,
              })
              .returning();

            if (!created) {
              throw new AppError("INTERNAL", "Không thể tạo chứng từ mới.");
            }
            return { statusCode: 201, body: ok(created) };
          },
        ),
      );

      return reply.status(result.statusCode).send(result.body);
    },
  );

  app.get<{ Params: { doctype: string } }>(
    "/api/v1/docs/:doctype",
    { preHandler: requireAuth },
    async (request) => {
      const auth = request.auth;
      if (!auth) {
        throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
      }

      const rows = await inTenantTransaction(db, auth.tenantId, async (tx) => {
        const userPerms = await loadUserPermissions(tx, auth.userId);
        const permCondition = compileUserPermissionSql(userPerms, {
          Company: documents.companyId,
          Site: documents.siteId,
        });
        const whereClause = permCondition
          ? and(eq(documents.doctype, request.params.doctype), permCondition)
          : eq(documents.doctype, request.params.doctype);

        return tx
          .select()
          .from(documents)
          .where(whereClause)
          .orderBy(desc(documents.createdAt), desc(documents.id))
          .limit(50);
      });

      return ok(rows);
    },
  );

  app.patch<{ Params: { doctype: string; id: string } }>(
    "/api/v1/docs/:doctype/:id",
    { preHandler: requireAuth },
    async (request, reply) => {
      const auth = request.auth;
      if (!auth) {
        throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
      }

      const expectedVersion = parseIfMatchVersion(
        typeof request.headers["if-match"] === "string" ? request.headers["if-match"] : undefined,
      );
      const patch = patchDocBodySchema.parse(request.body ?? {});

      const updated = await inTenantTransaction(db, auth.tenantId, async (tx) => {
        const beforeRows = await tx
          .select()
          .from(documents)
          .where(
            and(eq(documents.id, request.params.id), eq(documents.doctype, request.params.doctype)),
          )
          .limit(1);
        const beforeDoc = beforeRows[0];
        if (!beforeDoc) {
          throw new AppError("NOT_FOUND", "Không tìm thấy chứng từ yêu cầu.");
        }

        const rows = await tx
          .update(documents)
          .set({
            ...(patch.title !== undefined ? { title: patch.title } : {}),
            ...(patch.data !== undefined ? { data: patch.data } : {}),
            ...(patch.custom !== undefined ? { custom: patch.custom } : {}),
            version: sql`${documents.version} + 1`,
            updatedAt: new Date(),
          })
          .where(
            and(
              eq(documents.id, request.params.id),
              eq(documents.doctype, request.params.doctype),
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

        await recordAuditLog(tx, {
          tenantId: auth.tenantId,
          doctype: request.params.doctype,
          documentId: saved.id,
          actorId: auth.userId,
          ip: request.ip,
          action: "update",
          before: { title: beforeDoc.title, data: beforeDoc.data, custom: beforeDoc.custom },
          after: { title: saved.title, data: saved.data, custom: saved.custom },
        });

        return saved;
      });

      return reply.status(200).header("ETag", `"${updated.version}"`).send(ok(updated));
    },
  );
}
