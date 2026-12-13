import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { parseBankStatementCsv, suggestBankMatches } from "@lass/core";
import {
  accounts,
  and,
  cancelPaymentEntry,
  companies,
  createAndSubmitPayment,
  desc,
  eq,
  getAgingReport,
  inTenantTransaction,
  paymentEntries,
  type LassDatabase,
} from "@lass/db";
import { AppError, ok } from "../../errors.js";

const createPaymentSchema = z.object({
  companyId: z.string().uuid().optional(),
  paymentType: z.enum(["RECEIVE", "PAY", "TRANSFER"]),
  partyId: z.string().uuid().optional(),
  partyName: z.string().default(""),
  postingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  paidAmount: z.string().regex(/^\d+(\.\d+)?$/),
  referenceNo: z.string().optional(),
});

export function registerPaymentRoutes(
  app: FastifyInstance,
  db: LassDatabase,
  requireAuth: (request: FastifyRequest) => Promise<void>,
): void {
  app.get("/api/v1/payments", { preHandler: requireAuth }, async (request) => {
    const auth = request.auth;
    if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

    const rows = await inTenantTransaction(db, auth.tenantId, (tx) =>
      tx.select().from(paymentEntries).orderBy(desc(paymentEntries.createdAt)).limit(50),
    );
    return ok(rows);
  });

  app.post("/api/v1/payments", { preHandler: requireAuth }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

    const body = createPaymentSchema.parse(request.body ?? {});
    const res = await inTenantTransaction(db, auth.tenantId, async (tx) => {
      const [company] = body.companyId
        ? await tx.select().from(companies).where(eq(companies.id, body.companyId)).limit(1)
        : await tx.select().from(companies).limit(1);
      if (!company) throw new AppError("NOT_FOUND", "Chưa có công ty nào.");

      const coaRows = await tx.select().from(accounts).where(eq(accounts.companyId, company.id));
      const ar = coaRows.find((a) => a.code === "131")?.id;
      const ap = coaRows.find((a) => a.code === "331")?.id;
      const bank = coaRows.find((a) => a.code === "112")?.id;
      const cash = coaRows.find((a) => a.code === "111")?.id;
      if (!ar || !ap || !bank || !cash) {
        throw new AppError("VALIDATION", "Thiếu tài khoản 111/112/131/331 trong COA.");
      }

      const paidFrom =
        body.paymentType === "RECEIVE" ? ar : body.paymentType === "PAY" ? bank : cash;
      const paidTo = body.paymentType === "RECEIVE" ? bank : body.paymentType === "PAY" ? ap : bank;

      return createAndSubmitPayment(tx, {
        tenantId: auth.tenantId,
        companyId: company.id,
        ownerId: auth.userId,
        paymentType: body.paymentType,
        partyId: body.partyId ?? auth.userId,
        partyName: body.partyName,
        paidFromAccountId: paidFrom,
        paidToAccountId: paidTo,
        postingDate: body.postingDate,
        paidAmount: body.paidAmount,
        autoAllocate: true,
        referenceNo: body.referenceNo,
      });
    });

    return reply.status(201).send(ok(res));
  });

  app.post<{ Params: { id: string } }>(
    "/api/v1/payments/:id/cancel",
    { preHandler: requireAuth },
    async (request) => {
      const auth = request.auth;
      if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

      const updated = await inTenantTransaction(db, auth.tenantId, (tx) =>
        cancelPaymentEntry(tx, { tenantId: auth.tenantId, paymentEntryId: request.params.id }),
      );
      return ok(updated);
    },
  );

  app.get<{ Querystring: { companyId?: string; partyType?: string; asOfDate?: string } }>(
    "/api/v1/payments/aging",
    { preHandler: requireAuth },
    async (request) => {
      const auth = request.auth;
      if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

      const partyType = request.query.partyType === "Supplier" ? "Supplier" : "Customer";
      const asOfDate = request.query.asOfDate ?? new Date().toISOString().slice(0, 10);

      const report = await inTenantTransaction(db, auth.tenantId, async (tx) => {
        const [company] = request.query.companyId
          ? await tx
              .select()
              .from(companies)
              .where(eq(companies.id, request.query.companyId))
              .limit(1)
          : await tx.select().from(companies).limit(1);
        if (!company) throw new AppError("NOT_FOUND", "Chưa có công ty nào.");
        return getAgingReport(tx, { companyId: company.id, partyType, asOfDate });
      });

      return ok(report);
    },
  );

  app.post("/api/v1/payments/bank-csv/dry-run", { preHandler: requireAuth }, async (request) => {
    const auth = request.auth;
    if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

    const body = z.object({ csv: z.string() }).parse(request.body ?? {});
    const parsed = parseBankStatementCsv(body.csv);

    const candidates = await inTenantTransaction(db, auth.tenantId, (tx) =>
      tx
        .select()
        .from(paymentEntries)
        .where(and(eq(paymentEntries.docstatus, 1)))
        .limit(100),
    );

    const suggestions = parsed.validRows.map((row) => ({
      lineNumber: row.lineNumber,
      matches: suggestBankMatches(
        row,
        candidates.map((c) => ({
          id: c.id,
          voucherType: "Payment Entry",
          voucherName: c.name,
          postingDate: c.postingDate,
          amount: c.paidAmount,
          reference: c.referenceNo,
        })),
      ),
    }));

    return ok({ ...parsed, suggestions });
  });
}
