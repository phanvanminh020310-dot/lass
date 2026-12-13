import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  companies,
  eq,
  getStockBalanceReport,
  getStockLedgerReport,
  inTenantTransaction,
  items,
  postStockDocument,
  warehouses,
  type LassDatabase,
} from "@lass/db";
import { AppError, ok } from "../../errors.js";

const stockEntrySchema = z.object({
  companyId: z.string().uuid().optional(),
  entryType: z.enum([
    "RECEIPT",
    "ISSUE",
    "TRANSFER",
    "PURCHASE_RECEIPT",
    "DELIVERY_NOTE",
    "RECONCILIATION",
  ]),
  postingDatetime: z.string().datetime().optional(),
  itemId: z.string().uuid(),
  sourceWarehouseId: z.string().uuid().nullable().optional(),
  targetWarehouseId: z.string().uuid().nullable().optional(),
  qty: z.string().regex(/^\d+(\.\d+)?$/),
  incomingRate: z
    .string()
    .regex(/^\d+(\.\d+)?$/)
    .optional(),
  remarks: z.string().optional(),
});

export function registerStockRoutes(
  app: FastifyInstance,
  db: LassDatabase,
  requireAuth: (request: FastifyRequest) => Promise<void>,
): void {
  app.get("/api/v1/stock/masters", { preHandler: requireAuth }, async (request) => {
    const auth = request.auth;
    if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

    const data = await inTenantTransaction(db, auth.tenantId, async (tx) => {
      const [whs, itms] = await Promise.all([
        tx.select().from(warehouses).limit(50),
        tx.select().from(items).limit(50),
      ]);
      return { warehouses: whs, items: itms };
    });
    return ok(data);
  });

  app.post("/api/v1/stock/entries", { preHandler: requireAuth }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

    const body = stockEntrySchema.parse(request.body ?? {});
    const res = await inTenantTransaction(db, auth.tenantId, async (tx) => {
      const [company] = body.companyId
        ? await tx.select().from(companies).where(eq(companies.id, body.companyId)).limit(1)
        : await tx.select().from(companies).limit(1);
      if (!company) throw new AppError("NOT_FOUND", "Chưa có công ty nào.");

      return postStockDocument(tx, {
        tenantId: auth.tenantId,
        companyId: company.id,
        entryType: body.entryType,
        postingDatetime: body.postingDatetime ?? new Date().toISOString(),
        itemId: body.itemId,
        sourceWarehouseId: body.sourceWarehouseId ?? null,
        targetWarehouseId: body.targetWarehouseId ?? null,
        qty: body.qty,
        incomingRate: body.incomingRate,
        remarks: body.remarks,
      });
    });

    return reply.status(201).send(ok(res));
  });

  app.get<{ Querystring: { companyId?: string } }>(
    "/api/v1/stock/balance",
    { preHandler: requireAuth },
    async (request) => {
      const auth = request.auth;
      if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

      const rows = await inTenantTransaction(db, auth.tenantId, async (tx) => {
        const [company] = request.query.companyId
          ? await tx
              .select()
              .from(companies)
              .where(eq(companies.id, request.query.companyId))
              .limit(1)
          : await tx.select().from(companies).limit(1);
        if (!company) throw new AppError("NOT_FOUND", "Chưa có công ty nào.");
        return getStockBalanceReport(tx, company.id);
      });
      return ok(rows);
    },
  );

  app.get<{ Querystring: { companyId?: string } }>(
    "/api/v1/stock/ledger",
    { preHandler: requireAuth },
    async (request) => {
      const auth = request.auth;
      if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

      const rows = await inTenantTransaction(db, auth.tenantId, async (tx) => {
        const [company] = request.query.companyId
          ? await tx
              .select()
              .from(companies)
              .where(eq(companies.id, request.query.companyId))
              .limit(1)
          : await tx.select().from(companies).limit(1);
        if (!company) throw new AppError("NOT_FOUND", "Chưa có công ty nào.");
        return getStockLedgerReport(tx, company.id);
      });
      return ok(rows);
    },
  );
}
