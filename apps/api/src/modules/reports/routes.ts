import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  assets,
  bins,
  companies,
  desc,
  eq,
  getFinancialStatements,
  importItemsCsvBatch,
  inTenantTransaction,
  invoiceItems,
  invoices,
  savedReportViews,
  sql,
  workflowTasks,
  type LassDatabase,
} from "@lass/db";
import { AppError, ok } from "../../errors.js";

function escapeHtml(value: string): string {
  return value
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function registerReportsAndDashboardRoutes(
  app: FastifyInstance,
  db: LassDatabase,
  requireAuth: (request: FastifyRequest) => Promise<void>,
): void {
  app.get<{ Querystring: { companyId?: string } }>(
    "/api/v1/reports/financial",
    { preHandler: requireAuth },
    async (request) => {
      const auth = request.auth;
      if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

      const report = await inTenantTransaction(db, auth.tenantId, async (tx) => {
        const [company] = request.query.companyId
          ? await tx
              .select()
              .from(companies)
              .where(eq(companies.id, request.query.companyId))
              .limit(1)
          : await tx.select().from(companies).limit(1);
        if (!company) throw new AppError("NOT_FOUND", "Chưa có công ty nào.");
        return getFinancialStatements(tx, { companyId: company.id });
      });
      return ok(report);
    },
  );

  app.get("/api/v1/reports/views", { preHandler: requireAuth }, async (request) => {
    const auth = request.auth;
    if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
    const rows = await inTenantTransaction(db, auth.tenantId, (tx) =>
      tx.select().from(savedReportViews).orderBy(desc(savedReportViews.createdAt)).limit(50),
    );
    return ok(rows);
  });

  app.post("/api/v1/reports/views", { preHandler: requireAuth }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

    const body = z
      .object({
        name: z.string().min(1),
        doctype: z.string().min(1),
        columns: z.array(z.string()).default([]),
        filters: z.record(z.string(), z.unknown()).default({}),
        groupBy: z.string().nullable().optional(),
      })
      .parse(request.body ?? {});

    const created = await inTenantTransaction(db, auth.tenantId, async (tx) => {
      const [row] = await tx
        .insert(savedReportViews)
        .values({
          tenantId: auth.tenantId,
          ownerId: auth.userId,
          name: body.name,
          doctype: body.doctype,
          columns: body.columns,
          filters: body.filters,
          groupBy: body.groupBy ?? null,
        })
        .onConflictDoUpdate({
          target: [savedReportViews.tenantId, savedReportViews.ownerId, savedReportViews.name],
          set: { columns: body.columns, filters: body.filters, groupBy: body.groupBy ?? null },
        })
        .returning();
      if (!row) throw new Error("Không thể lưu report view.");
      return row;
    });
    return reply.status(201).send(ok(created));
  });

  app.post("/api/v1/import/items", { preHandler: requireAuth }, async (request) => {
    const auth = request.auth;
    if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
    const body = z
      .object({ csvText: z.string(), dryRun: z.boolean().default(true) })
      .parse(request.body ?? {});

    const res = await inTenantTransaction(db, auth.tenantId, (tx) =>
      importItemsCsvBatch(tx, {
        tenantId: auth.tenantId,
        csvText: body.csvText,
        dryRun: body.dryRun,
      }),
    );
    return ok(res);
  });

  app.get<{ Params: { id: string } }>(
    "/api/v1/print/invoice/:id",
    { preHandler: requireAuth },
    async (request, reply) => {
      const auth = request.auth;
      if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

      const payload = await inTenantTransaction(db, auth.tenantId, async (tx) => {
        const [inv] = await tx
          .select()
          .from(invoices)
          .where(eq(invoices.id, request.params.id))
          .limit(1);
        if (!inv) throw new AppError("NOT_FOUND", "Không tìm thấy hóa đơn cần in.");
        const [company] = await tx
          .select()
          .from(companies)
          .where(eq(companies.id, inv.companyId))
          .limit(1);
        const lines = await tx
          .select()
          .from(invoiceItems)
          .where(eq(invoiceItems.invoiceId, inv.id));
        return { inv, company, lines };
      });

      const rowsHtml = payload.lines
        .map(
          (l) =>
            `<tr><td>${escapeHtml(l.itemCode)}</td><td style="text-align:right">${escapeHtml(l.qty)}</td><td style="text-align:right">${escapeHtml(l.rate)}</td><td style="text-align:right">${escapeHtml(l.amount)}</td></tr>`,
        )
        .join("");

      const html = `<!doctype html><html lang="vi"><head><meta charset="utf-8"/><title>${escapeHtml(payload.inv.name)}</title><style>body{font-family:Inter,sans-serif;font-size:13px;color:#1b1b1f;padding:32px}header{border-bottom:2px solid #5e6ad2;padding-bottom:12px;margin-bottom:20px}table{width:100%;border-collapse:collapse;margin-top:16px}th,td{border-bottom:1px solid #ececee;padding:8px;text-align:left}</style></head><body><header><h1>${escapeHtml(payload.company?.name ?? "Lass ERP")}</h1><div>Mã công ty: ${escapeHtml(payload.company?.code ?? "")}</div></header><h2>HÓA ĐƠN ${escapeHtml(payload.inv.name)}</h2><p>Đối tác: <strong>${escapeHtml(payload.inv.partyName)}</strong> · Ngày: ${escapeHtml(payload.inv.postingDate)}</p><table><thead><tr><th>Mã hàng</th><th style="text-align:right">SL</th><th style="text-align:right">Đơn giá</th><th style="text-align:right">Thành tiền</th></tr></thead><tbody>${rowsHtml}</tbody></table><p style="text-align:right;margin-top:16px">Tiền hàng: <strong>${escapeHtml(payload.inv.netTotal)}</strong> · Thuế: <strong>${escapeHtml(payload.inv.totalTaxes)}</strong> · Tổng cộng: <strong>${escapeHtml(payload.inv.grandTotal)}</strong></p></body></html>`;

      return reply.type("text/html; charset=utf-8").send(html);
    },
  );

  app.get<{ Querystring: { companyId?: string } }>(
    "/api/v1/dashboard",
    { preHandler: requireAuth },
    async (request) => {
      const auth = request.auth;
      if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

      const metrics = await inTenantTransaction(db, auth.tenantId, async (tx) => {
        const [company] = request.query.companyId
          ? await tx
              .select()
              .from(companies)
              .where(eq(companies.id, request.query.companyId))
              .limit(1)
          : await tx.select().from(companies).limit(1);
        if (!company) throw new AppError("NOT_FOUND", "Chưa có công ty nào.");

        const fs = await getFinancialStatements(tx, { companyId: company.id });
        const stockRes = await tx
          .select({ val: sql<string>`COALESCE(SUM(${bins.stockValue}), 0)::text` })
          .from(bins)
          .where(eq(bins.companyId, company.id));
        const assetRes = await tx
          .select({
            cnt: sql<number>`COUNT(*)::int`,
            nbv: sql<string>`COALESCE(SUM(${assets.netBookValue}), 0)::text`,
          })
          .from(assets)
          .where(eq(assets.companyId, company.id));
        const arRes = await tx
          .select({ val: sql<string>`COALESCE(SUM(${invoices.outstandingAmount}), 0)::text` })
          .from(invoices)
          .where(eq(invoices.companyId, company.id));
        const tasksRes = await tx
          .select({ cnt: sql<number>`COUNT(*)::int` })
          .from(workflowTasks)
          .where(eq(workflowTasks.status, "open"));

        return {
          role: auth.role,
          companyName: company.name,
          totalIncome: fs.pnl.totalIncome,
          netProfit: fs.pnl.netProfit,
          totalAssets: fs.balanceSheet.totalAssets,
          balanceSheetBalanced: fs.balanceSheet.isBalanced,
          netCashFlow: fs.cashFlow.netCashFlow,
          totalStockValue: stockRes[0]?.val ?? "0",
          activeAssetCount: assetRes[0]?.cnt ?? 0,
          totalAssetNbv: assetRes[0]?.nbv ?? "0",
          openReceivables: arRes[0]?.val ?? "0",
          openInboxTasks: tasksRes[0]?.cnt ?? 0,
        };
      });

      return ok(metrics);
    },
  );
}
