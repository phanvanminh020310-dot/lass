import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  allocateSeriesName,
  and,
  asc,
  documentChildRows,
  documents,
  eq,
  inTenantTransaction,
  loadUserPermissions,
  queryDocumentsList,
  recordAuditLog,
  syncChildRows,
  type LassDatabase,
  type ListFilterNode,
} from "@lass/db";
import { AppError, ok } from "../errors.js";
import {
  computeChildGridTotals,
  computeCollectionPermissionsForAuth,
  computeDocPermissionsForAuth,
} from "./doc-helpers.js";
import { registerKernelDocPatchRoute } from "./docs-patch-route.js";
import { executeIdempotent } from "./idempotency.js";

const childRowSchema = z.object({
  id: z.string().uuid().optional(),
  data: z.record(z.string(), z.unknown()),
});

const createDocBodySchema = z.object({
  title: z.string().default(""),
  companyId: z.string().uuid().nullable().optional(),
  siteId: z.string().uuid().nullable().optional(),
  data: z.record(z.string(), z.unknown()).default({}),
  custom: z.record(z.string(), z.unknown()).default({}),
  items: z.array(childRowSchema).optional(),
});

const listQuerySchema = z.object({
  search: z.string().optional(),
  docstatus: z.coerce.number().int().min(0).max(2).optional(),
  siteId: z.string().uuid().optional(),
  companyId: z.string().uuid().optional(),
  sortDir: z.enum(["asc", "desc"]).optional(),
  limit: z.coerce.number().int().min(1).max(100).optional(),
  cursor: z.string().optional(),
});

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
      if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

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
            const userPerms = await loadUserPermissions(tx, auth.userId);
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
            if (!created) throw new AppError("INTERNAL", "Không thể tạo chứng từ mới.");

            const persistedItems = body.items
              ? await syncChildRows(tx, {
                  tenantId: auth.tenantId,
                  parentId: created.id,
                  parentField: "items",
                  rows: body.items,
                })
              : [];

            const serverTotals = computeChildGridTotals(persistedItems);

            await recordAuditLog(tx, {
              tenantId: auth.tenantId,
              doctype,
              documentId: created.id,
              actorId: auth.userId,
              ip: request.ip,
              action: "create",
              before: {},
              after: { name: created.name, title: created.title },
            });

            return {
              statusCode: 201,
              body: ok({
                ...created,
                items: persistedItems,
                serverTotals,
                permissions: computeDocPermissionsForAuth(auth, doctype, userPerms, created),
              }),
            };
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
      if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

      const q = listQuerySchema.parse(request.query ?? {});
      const doctype = request.params.doctype;
      const conditions: ListFilterNode[] = [];
      if (q.docstatus !== undefined) {
        conditions.push({ field: "docstatus", operator: "eq", value: q.docstatus });
      }
      if (q.siteId !== undefined) {
        conditions.push({ field: "siteId", operator: "eq", value: q.siteId });
      }
      if (q.companyId !== undefined) {
        conditions.push({ field: "companyId", operator: "eq", value: q.companyId });
      }

      const payload = await inTenantTransaction(db, auth.tenantId, async (tx) => {
        const userPerms = await loadUserPermissions(tx, auth.userId);
        const page = await queryDocumentsList(tx, {
          doctype,
          filter: conditions.length > 0 ? { op: "and", conditions } : undefined,
          search: q.search,
          sortDir: q.sortDir,
          limit: q.limit ?? 50,
          cursor: q.cursor,
          userPermissions: userPerms,
        });

        return {
          items: page.items.map((doc) => ({
            ...doc,
            permissions: computeDocPermissionsForAuth(auth, doctype, userPerms, doc),
          })),
          meta: {
            nextCursor: page.nextCursor,
            hasMore: page.hasMore,
            permissions: computeCollectionPermissionsForAuth(auth, doctype, userPerms),
          },
        };
      });

      return ok(payload.items, payload.meta);
    },
  );

  app.get<{ Params: { doctype: string; id: string } }>(
    "/api/v1/docs/:doctype/:id",
    { preHandler: requireAuth },
    async (request) => {
      const auth = request.auth;
      if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

      const { doctype, id } = request.params;
      const detail = await inTenantTransaction(db, auth.tenantId, async (tx) => {
        const [doc] = await tx
          .select()
          .from(documents)
          .where(and(eq(documents.id, id), eq(documents.doctype, doctype)))
          .limit(1);
        if (!doc) throw new AppError("NOT_FOUND", "Không tìm thấy chứng từ yêu cầu.");

        const userPerms = await loadUserPermissions(tx, auth.userId);
        const items = await tx
          .select()
          .from(documentChildRows)
          .where(
            and(eq(documentChildRows.parentId, id), eq(documentChildRows.parentField, "items")),
          )
          .orderBy(asc(documentChildRows.idx));

        return {
          ...doc,
          items,
          serverTotals: computeChildGridTotals(items),
          permissions: computeDocPermissionsForAuth(auth, doctype, userPerms, doc),
        };
      });

      return ok(detail);
    },
  );

  registerKernelDocPatchRoute(app, db, requireAuth);
}
