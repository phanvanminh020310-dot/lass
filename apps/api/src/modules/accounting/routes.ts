import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  cancelJournalEntry,
  companies,
  createJournalEntry,
  desc,
  documents,
  eq,
  getGeneralLedgerReport,
  getTrialBalanceReport,
  inTenantTransaction,
  listAccountsTree,
  submitJournalEntry,
  type LassDatabase,
} from "@lass/db";
import { AppError, ok } from "../../errors.js";

const createJeSchema = z.object({
  companyId: z.string().uuid().optional(),
  postingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, "Ngày hạch toán phải dạng YYYY-MM-DD."),
  title: z.string().min(1, "Tiêu đề bút toán không được để trống."),
  remarks: z.string().optional(),
  lines: z
    .array(
      z.object({
        accountId: z.string().uuid("Tài khoản không hợp lệ."),
        debit: z
          .string()
          .regex(/^\d+(\.\d+)?$/)
          .optional(),
        credit: z
          .string()
          .regex(/^\d+(\.\d+)?$/)
          .optional(),
        costCenterId: z.string().uuid().nullable().optional(),
        remarks: z.string().optional(),
      }),
    )
    .min(2, "Bút toán phải có ít nhất 2 dòng Nợ/Có."),
});

async function resolveCompanyId(
  tx: Parameters<Parameters<LassDatabase["transaction"]>[0]>[0],
  requested?: string,
): Promise<string> {
  if (requested) return requested;
  const [first] = await tx.select({ id: companies.id }).from(companies).limit(1);
  if (!first) throw new AppError("NOT_FOUND", "Chưa có công ty nào trong tenant.");
  return first.id;
}

export function registerAccountingRoutes(
  app: FastifyInstance,
  db: LassDatabase,
  requireAuth: (request: FastifyRequest) => Promise<void>,
): void {
  app.get<{ Querystring: { companyId?: string } }>(
    "/api/v1/accounting/coa",
    { preHandler: requireAuth },
    async (request) => {
      const auth = request.auth;
      if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

      const rows = await inTenantTransaction(db, auth.tenantId, async (tx) => {
        const companyId = await resolveCompanyId(tx, request.query.companyId);
        return listAccountsTree(tx, companyId);
      });
      return ok(rows);
    },
  );

  app.get("/api/v1/accounting/journal-entries", { preHandler: requireAuth }, async (request) => {
    const auth = request.auth;
    if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

    const rows = await inTenantTransaction(db, auth.tenantId, (tx) =>
      tx
        .select()
        .from(documents)
        .where(eq(documents.doctype, "Journal Entry"))
        .orderBy(desc(documents.createdAt))
        .limit(50),
    );
    return ok(rows);
  });

  app.post(
    "/api/v1/accounting/journal-entries",
    { preHandler: requireAuth },
    async (request, reply) => {
      const auth = request.auth;
      if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

      const body = createJeSchema.parse(request.body ?? {});
      const created = await inTenantTransaction(db, auth.tenantId, async (tx) => {
        const companyId = await resolveCompanyId(tx, body.companyId);
        return createJournalEntry(tx, {
          tenantId: auth.tenantId,
          companyId,
          ownerId: auth.userId,
          postingDate: body.postingDate,
          title: body.title,
          remarks: body.remarks,
          lines: body.lines,
        });
      });
      return reply.status(201).send(ok(created));
    },
  );

  app.post<{ Params: { id: string } }>(
    "/api/v1/accounting/journal-entries/:id/submit",
    { preHandler: requireAuth },
    async (request) => {
      const auth = request.auth;
      if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

      const updated = await inTenantTransaction(db, auth.tenantId, (tx) =>
        submitJournalEntry(tx, {
          tenantId: auth.tenantId,
          journalEntryId: request.params.id,
          actorId: auth.userId,
        }),
      );
      return ok(updated);
    },
  );

  app.post<{ Params: { id: string } }>(
    "/api/v1/accounting/journal-entries/:id/cancel",
    { preHandler: requireAuth },
    async (request) => {
      const auth = request.auth;
      if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

      const updated = await inTenantTransaction(db, auth.tenantId, (tx) =>
        cancelJournalEntry(tx, {
          tenantId: auth.tenantId,
          journalEntryId: request.params.id,
          actorId: auth.userId,
        }),
      );
      return ok(updated);
    },
  );

  app.get<{ Querystring: { companyId?: string; accountId?: string; includeCancelled?: string } }>(
    "/api/v1/accounting/reports/gl",
    { preHandler: requireAuth },
    async (request) => {
      const auth = request.auth;
      if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

      const rows = await inTenantTransaction(db, auth.tenantId, async (tx) => {
        const companyId = await resolveCompanyId(tx, request.query.companyId);
        return getGeneralLedgerReport(tx, {
          companyId,
          accountId: request.query.accountId || undefined,
          includeCancelled: request.query.includeCancelled === "true",
        });
      });
      return ok(rows);
    },
  );

  app.get<{ Querystring: { companyId?: string } }>(
    "/api/v1/accounting/reports/trial-balance",
    { preHandler: requireAuth },
    async (request) => {
      const auth = request.auth;
      if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

      const report = await inTenantTransaction(db, auth.tenantId, async (tx) => {
        const companyId = await resolveCompanyId(tx, request.query.companyId);
        return getTrialBalanceReport(tx, { companyId });
      });
      return ok(report);
    },
  );
}
