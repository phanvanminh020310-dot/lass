import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  DOMAIN_ERROR_CODES,
  explainDomainError,
  translateNaturalLanguageToFilter,
  type DomainErrorCode,
} from "@lass/core";
import {
  and,
  apiKeys,
  compileUserPermissionSql,
  desc,
  documents,
  eq,
  inTenantTransaction,
  loadUserPermissions,
  notifications,
  sql,
  type LassDatabase,
} from "@lass/db";
import { AppError, ok } from "../../errors.js";
import {
  generateApiKeySecret,
  SlidingWindowRateLimiter,
  verifyWebhookSignature,
} from "./security.js";

export function registerOpsRoutes(
  app: FastifyInstance,
  db: LassDatabase,
  requireAuth: (request: FastifyRequest) => Promise<void>,
  rateLimitMax: number = 120,
): void {
  const limiter = new SlidingWindowRateLimiter(rateLimitMax, 60_000);

  app.get("/health/ready", async () => {
    const t0 = performance.now();
    await db.execute(sql`SELECT 1`);
    return ok({
      status: "ready",
      dbLatencyMs: Math.round((performance.now() - t0) * 100) / 100,
    });
  });

  app.get<{ Querystring: { q?: string } }>(
    "/api/v1/search",
    { preHandler: requireAuth },
    async (request) => {
      const auth = request.auth;
      if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

      const rateCheck = limiter.consume(`search:${auth.userId}`);
      if (!rateCheck.allowed) {
        throw new AppError("RATE_LIMITED", "Vượt giới hạn tốc độ tìm kiếm. Vui lòng thử lại sau.");
      }

      const q = (request.query.q ?? "").trim();
      if (!q) return ok([]);

      const rows = await inTenantTransaction(db, auth.tenantId, async (tx) => {
        const userPerms = await loadUserPermissions(tx, auth.userId);
        const permSql = compileUserPermissionSql(userPerms, {
          Company: documents.companyId,
          Site: documents.siteId,
        });

        const matchSql = sql`documents.search_vector @@ plainto_tsquery('simple', ${q})`;
        const whereClause = permSql ? and(matchSql, permSql) : matchSql;

        return tx
          .select({
            id: documents.id,
            doctype: documents.doctype,
            name: documents.name,
            title: documents.title,
            docstatus: documents.docstatus,
            siteId: documents.siteId,
          })
          .from(documents)
          .where(whereClause)
          .orderBy(desc(documents.createdAt))
          .limit(25);
      });

      return ok(rows);
    },
  );

  app.get("/api/v1/notifications", { preHandler: requireAuth }, async (request) => {
    const auth = request.auth;
    if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

    const rows = await inTenantTransaction(db, auth.tenantId, (tx) =>
      tx
        .select()
        .from(notifications)
        .where(eq(notifications.recipientUserId, auth.userId))
        .orderBy(desc(notifications.createdAt))
        .limit(50),
    );
    return ok(rows);
  });

  app.post<{ Params: { id: string } }>(
    "/api/v1/notifications/:id/read",
    { preHandler: requireAuth },
    async (request) => {
      const auth = request.auth;
      if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

      const [updated] = await inTenantTransaction(db, auth.tenantId, (tx) =>
        tx
          .update(notifications)
          .set({ isRead: true })
          .where(
            and(
              eq(notifications.id, request.params.id),
              eq(notifications.recipientUserId, auth.userId),
            ),
          )
          .returning(),
      );
      if (!updated) throw new AppError("NOT_FOUND", "Không tìm thấy thông báo.");
      return ok(updated);
    },
  );

  app.post("/api/v1/copilot/assist", { preHandler: requireAuth }, (request) => {
    const body = z
      .object({
        mode: z.enum(["nl_to_filter", "explain_error"]),
        prompt: z.string().optional(),
        errorCode: z.enum(DOMAIN_ERROR_CODES).optional(),
      })
      .parse(request.body ?? {});

    if (body.mode === "explain_error") {
      if (!body.errorCode) {
        throw new AppError("VALIDATION", "Thiếu mã lỗi (errorCode) cần giải thích.");
      }
      return ok({
        readOnly: true,
        explanation: explainDomainError(body.errorCode as DomainErrorCode),
      });
    }

    return ok({
      readOnly: true,
      suggestion: translateNaturalLanguageToFilter(body.prompt ?? ""),
    });
  });

  app.post("/api/v1/security/api-keys", { preHandler: requireAuth }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

    const body = z
      .object({ name: z.string().min(1), scopes: z.array(z.string()).default(["read"]) })
      .parse(request.body ?? {});

    const secret = generateApiKeySecret();
    const [created] = await inTenantTransaction(db, auth.tenantId, (tx) =>
      tx
        .insert(apiKeys)
        .values({
          tenantId: auth.tenantId,
          userId: auth.userId,
          name: body.name,
          keyPrefix: secret.prefix,
          keyHash: secret.hash,
          scopes: body.scopes,
        })
        .returning({ id: apiKeys.id, name: apiKeys.name, keyPrefix: apiKeys.keyPrefix }),
    );
    if (!created) throw new AppError("INTERNAL", "Không thể tạo API key.");

    return reply.status(201).send(ok({ ...created, apiKeyOnce: secret.rawKey }));
  });

  app.post("/api/v1/security/webhook-verify", { preHandler: requireAuth }, (request) => {
    const body = z
      .object({ payload: z.string(), signature: z.string(), secret: z.string().min(8) })
      .parse(request.body ?? {});
    return ok({ valid: verifyWebhookSignature(body.payload, body.signature, body.secret) });
  });
}
