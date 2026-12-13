import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import { calculateInvoiceTaxes } from "@lass/core";
import {
  accounts,
  and,
  cancelInvoice,
  companies,
  createInvoice,
  customers,
  desc,
  eq,
  inTenantTransaction,
  invoices,
  submitInvoice,
  suppliers,
  type LassDatabase,
} from "@lass/db";
import { AppError, ok } from "../../errors.js";

const lineSchema = z.object({
  itemCode: z.string().min(1),
  description: z.string().optional(),
  qty: z.string().regex(/^\d+(\.\d+)?$/),
  rate: z.string().regex(/^\d+(\.\d+)?$/),
  discountPercent: z.string().optional(),
});

const taxSchema = z.object({
  idx: z.number().int().min(1),
  accountId: z.string().uuid().optional(),
  chargeType: z.enum(["ON_NET_TOTAL", "ON_PREVIOUS_ROW_AMOUNT", "ON_PREVIOUS_ROW_TOTAL", "ACTUAL"]),
  rate: z.string().optional(),
  taxAmount: z.string().optional(),
  rowId: z.number().int().optional(),
  includedInPrintRate: z.boolean().optional(),
  addDeduct: z.enum(["ADD", "DEDUCT"]).optional(),
});

const createInvoiceSchema = z.object({
  companyId: z.string().uuid().optional(),
  invoiceType: z.enum(["SALES", "PURCHASE"]),
  partyId: z.string().uuid().optional(),
  partyName: z.string().min(1),
  postingDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  dueDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  items: z.array(lineSchema).min(1),
  taxes: z.array(taxSchema).default([]),
});

export function registerInvoicingRoutes(
  app: FastifyInstance,
  db: LassDatabase,
  requireAuth: (request: FastifyRequest) => Promise<void>,
): void {
  app.post("/api/v1/invoicing/preview-tax", { preHandler: requireAuth }, (request) => {
    const body = z
      .object({
        items: z.array(lineSchema),
        taxes: z.array(taxSchema).default([]),
        precision: z.number().int().min(0).max(4).default(2),
      })
      .parse(request.body ?? {});

    const computed = calculateInvoiceTaxes({
      precision: body.precision,
      items: body.items.map((it, idx) => ({
        id: `preview-${idx + 1}`,
        qty: it.qty,
        rate: it.rate,
        discountPercent: it.discountPercent,
      })),
      taxes: body.taxes.map((t) => ({
        ...t,
        accountId: t.accountId ?? "preview-tax",
      })),
    });

    return ok(computed);
  });

  app.get("/api/v1/invoicing/parties", { preHandler: requireAuth }, async (request) => {
    const auth = request.auth;
    if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

    const data = await inTenantTransaction(db, auth.tenantId, async (tx) => {
      const [cust, supp] = await Promise.all([
        tx.select().from(customers).limit(50),
        tx.select().from(suppliers).limit(50),
      ]);
      return { customers: cust, suppliers: supp };
    });
    return ok(data);
  });

  app.get<{ Querystring: { type?: string } }>(
    "/api/v1/invoicing/invoices",
    { preHandler: requireAuth },
    async (request) => {
      const auth = request.auth;
      if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

      const type = request.query.type;
      const rows = await inTenantTransaction(db, auth.tenantId, (tx) =>
        tx
          .select()
          .from(invoices)
          .where(
            type === "SALES" || type === "PURCHASE" ? eq(invoices.invoiceType, type) : undefined,
          )
          .orderBy(desc(invoices.createdAt))
          .limit(50),
      );
      return ok(rows);
    },
  );

  app.post("/api/v1/invoicing/invoices", { preHandler: requireAuth }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

    const body = createInvoiceSchema.parse(request.body ?? {});
    const created = await inTenantTransaction(db, auth.tenantId, async (tx) => {
      const [company] = body.companyId
        ? await tx.select().from(companies).where(eq(companies.id, body.companyId)).limit(1)
        : await tx.select().from(companies).limit(1);
      if (!company) throw new AppError("NOT_FOUND", "Chưa có công ty nào.");

      const [taxAcc] = await tx
        .select()
        .from(accounts)
        .where(and(eq(accounts.companyId, company.id), eq(accounts.code, "3331")))
        .limit(1);
      if (!taxAcc && body.taxes.length > 0) {
        throw new AppError("VALIDATION", "Chưa có tài khoản thuế 3331.");
      }

      const partyId = body.partyId ?? auth.userId;

      return createInvoice(tx, {
        tenantId: auth.tenantId,
        companyId: company.id,
        invoiceType: body.invoiceType,
        ownerId: auth.userId,
        partyId,
        partyName: body.partyName,
        postingDate: body.postingDate,
        dueDate: body.dueDate,
        items: body.items,
        taxes: body.taxes.map((t) => ({
          ...t,
          accountId: t.accountId ?? taxAcc?.id ?? "",
        })),
      });
    });

    return reply.status(201).send(ok(created));
  });

  app.post<{ Params: { id: string } }>(
    "/api/v1/invoicing/invoices/:id/submit",
    { preHandler: requireAuth },
    async (request) => {
      const auth = request.auth;
      if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

      const updated = await inTenantTransaction(db, auth.tenantId, (tx) =>
        submitInvoice(tx, {
          tenantId: auth.tenantId,
          invoiceId: request.params.id,
          actorId: auth.userId,
        }),
      );
      return ok(updated);
    },
  );

  app.post<{ Params: { id: string } }>(
    "/api/v1/invoicing/invoices/:id/cancel",
    { preHandler: requireAuth },
    async (request) => {
      const auth = request.auth;
      if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

      const updated = await inTenantTransaction(db, auth.tenantId, (tx) =>
        cancelInvoice(tx, {
          tenantId: auth.tenantId,
          invoiceId: request.params.id,
          actorId: auth.userId,
        }),
      );
      return ok(updated);
    },
  );
}
