import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { companies, eq, inTenantTransaction, sites, sql, users, type LassDatabase } from "@lass/db";
import { signAuthToken } from "../auth.js";
import { AppError, ok } from "../errors.js";

const loginBodySchema = z.object({
  email: z.string().email("Email không hợp lệ."),
  tenantSlug: z.string().min(1).default("lass-demo"),
});

export function registerAuthAndContextRoutes(
  app: FastifyInstance,
  db: LassDatabase,
  jwtSecret: string,
  requireAuth: (request: FastifyRequest) => Promise<void>,
): void {
  app.post("/api/v1/auth/login", async (request) => {
    const body = loginBodySchema.parse(request.body ?? {});

    const tenantLookup = await db.execute<{ id: string | null }>(
      sql`SELECT lookup_tenant_id_by_slug(${body.tenantSlug}) AS id`,
    );
    const tenantId = tenantLookup.rows[0]?.id;
    if (!tenantId) {
      throw new AppError("UNAUTHORIZED", "Không tìm thấy không gian làm việc (tenant).");
    }

    const result = await inTenantTransaction(db, tenantId, async (tx) => {
      const userRows = await tx
        .select()
        .from(users)
        .where(eq(users.email, body.email.toLowerCase().trim()))
        .limit(1);
      const user = userRows[0];
      if (!user || !user.isActive) {
        throw new AppError("UNAUTHORIZED", "Tài khoản không tồn tại hoặc đã bị khóa.");
      }
      const companyRows = await tx.select().from(companies);
      const siteRows = await tx.select().from(sites);
      return { user, companies: companyRows, sites: siteRows };
    });

    const token = await signAuthToken(
      {
        userId: result.user.id,
        tenantId,
        role: result.user.role,
        email: result.user.email,
      },
      jwtSecret,
    );

    return ok({
      token,
      user: {
        id: result.user.id,
        tenantId,
        email: result.user.email,
        fullName: result.user.fullName,
        role: result.user.role,
        defaultCompanyId: result.user.defaultCompanyId,
        defaultSiteId: result.user.defaultSiteId,
      },
      companies: result.companies,
      sites: result.sites,
    });
  });

  app.get("/api/v1/context", { preHandler: requireAuth }, async (request) => {
    const auth = request.auth;
    if (!auth) {
      throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
    }
    const ctx = await inTenantTransaction(db, auth.tenantId, async (tx) => {
      const companyRows = await tx.select().from(companies);
      const siteRows = await tx.select().from(sites);
      const userRows = await tx.select().from(users).where(eq(users.id, auth.userId)).limit(1);
      return {
        user: userRows[0] ?? {
          id: auth.userId,
          email: auth.email,
          fullName: auth.email,
          role: auth.role,
          defaultCompanyId: null,
          defaultSiteId: null,
        },
        companies: companyRows,
        sites: siteRows,
      };
    });
    return ok(ctx);
  });
}
