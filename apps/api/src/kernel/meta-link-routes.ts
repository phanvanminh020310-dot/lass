import type { FastifyInstance, FastifyRequest } from "fastify";
import {
  and,
  companies,
  compileUserPermissionSql,
  documents,
  eq,
  ilike,
  inTenantTransaction,
  loadUserPermissions,
  sites,
  type LassDatabase,
} from "@lass/db";
import { SAMPLE_DOCTYPES } from "@lass/meta";
import { AppError, ok } from "../errors.js";
import { getDocTypeMeta } from "./doc-helpers.js";

export function registerMetaAndLinkRoutes(
  app: FastifyInstance,
  db: LassDatabase,
  requireAuth: (request: FastifyRequest) => Promise<void>,
): void {
  app.get("/api/v1/meta", { preHandler: requireAuth }, () => {
    return ok(SAMPLE_DOCTYPES);
  });

  app.get<{ Params: { doctype: string } }>(
    "/api/v1/meta/:doctype",
    { preHandler: requireAuth },
    (request) => {
      const def = getDocTypeMeta(request.params.doctype);
      if (!def) {
        throw new AppError(
          "NOT_FOUND",
          `Không tìm thấy metadata cho DocType "${request.params.doctype}".`,
        );
      }
      return ok(def);
    },
  );

  app.get<{ Params: { targetDoctype: string }; Querystring: { q?: string } }>(
    "/api/v1/links/:targetDoctype",
    { preHandler: requireAuth },
    async (request) => {
      const auth = request.auth;
      if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

      const q = (request.query.q ?? "").trim();
      const target = request.params.targetDoctype;

      const items = await inTenantTransaction(db, auth.tenantId, async (tx) => {
        const userPerms = await loadUserPermissions(tx, auth.userId);

        if (target === "Company") {
          const permSql = compileUserPermissionSql(userPerms, { Company: companies.id });
          const searchSql = q ? ilike(companies.name, `%${q}%`) : undefined;
          const cond = and(permSql, searchSql);
          const rows = await tx.select().from(companies).where(cond).limit(20);
          return rows.map((r) => ({ value: r.id, label: r.name, sublabel: r.code }));
        }

        if (target === "Site") {
          const permSql = compileUserPermissionSql(userPerms, {
            Site: sites.id,
            Company: sites.companyId,
          });
          const searchSql = q ? ilike(sites.name, `%${q}%`) : undefined;
          const cond = and(permSql, searchSql);
          const rows = await tx.select().from(sites).where(cond).limit(20);
          return rows.map((r) => ({ value: r.id, label: r.name, sublabel: r.code }));
        }

        const permSql = compileUserPermissionSql(userPerms, {
          Company: documents.companyId,
          Site: documents.siteId,
        });
        const searchSql = q ? ilike(documents.title, `%${q}%`) : undefined;
        const rows = await tx
          .select()
          .from(documents)
          .where(and(eq(documents.doctype, target), permSql, searchSql))
          .limit(20);
        return rows.map((r) => ({ value: r.id, label: r.title || r.name, sublabel: r.name }));
      });

      return ok(items);
    },
  );
}
