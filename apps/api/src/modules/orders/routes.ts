import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  billCommercialOrder,
  commercialOrders,
  companies,
  convertCommercialOrder,
  createCommercialOrder,
  desc,
  documentLink,
  eq,
  fulfillOrderStock,
  inTenantTransaction,
  items,
  warehouses,
  type LassDatabase,
} from "@lass/db";
import { AppError, ok } from "../../errors.js";

const createOrderSchema = z.object({
  companyId: z.string().uuid().optional(),
  orderType: z.enum(["QUOTATION", "SALES_ORDER", "RFQ", "PURCHASE_ORDER"]),
  partyId: z.string().uuid().optional(),
  partyName: z.string().min(1),
  transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  lines: z
    .array(
      z.object({
        itemId: z.string().uuid().optional(),
        itemCode: z.string().min(1),
        qty: z.string().regex(/^\d+(\.\d+)?$/),
        rate: z.string().regex(/^\d+(\.\d+)?$/),
      }),
    )
    .min(1),
});

export function registerOrderRoutes(
  app: FastifyInstance,
  db: LassDatabase,
  requireAuth: (request: FastifyRequest) => Promise<void>,
): void {
  app.get("/api/v1/orders", { preHandler: requireAuth }, async (request) => {
    const auth = request.auth;
    if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

    const data = await inTenantTransaction(db, auth.tenantId, async (tx) => {
      const orders = await tx
        .select()
        .from(commercialOrders)
        .orderBy(desc(commercialOrders.createdAt))
        .limit(50);
      const links = await tx.select().from(documentLink).limit(200);
      return orders.map((o) => ({
        ...o,
        links: links.filter((l) => l.fromId === o.id || l.toId === o.id),
      }));
    });
    return ok(data);
  });

  app.post("/api/v1/orders", { preHandler: requireAuth }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

    const body = createOrderSchema.parse(request.body ?? {});
    const created = await inTenantTransaction(db, auth.tenantId, async (tx) => {
      const [company] = body.companyId
        ? await tx.select().from(companies).where(eq(companies.id, body.companyId)).limit(1)
        : await tx.select().from(companies).limit(1);
      if (!company) throw new AppError("NOT_FOUND", "Chưa có công ty nào.");

      const allItems = await tx.select().from(items).limit(50);
      const resolvedLines = body.lines.map((l) => {
        const matched = allItems.find((i) => i.itemCode === l.itemCode);
        return { ...l, itemId: l.itemId ?? matched?.id ?? null };
      });

      return createCommercialOrder(tx, {
        tenantId: auth.tenantId,
        companyId: company.id,
        orderType: body.orderType,
        ownerId: auth.userId,
        partyId: body.partyId ?? auth.userId,
        partyName: body.partyName,
        transactionDate: body.transactionDate,
        lines: resolvedLines,
      });
    });

    return reply.status(201).send(ok(created));
  });

  app.post<{ Params: { id: string } }>(
    "/api/v1/orders/:id/convert",
    { preHandler: requireAuth },
    async (request, reply) => {
      const auth = request.auth;
      if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

      const body = z
        .object({
          targetOrderType: z.enum(["SALES_ORDER", "PURCHASE_ORDER"]),
          transactionDate: z
            .string()
            .regex(/^\d{4}-\d{2}-\d{2}$/)
            .optional(),
        })
        .parse(request.body ?? {});

      const created = await inTenantTransaction(db, auth.tenantId, (tx) =>
        convertCommercialOrder(tx, {
          tenantId: auth.tenantId,
          sourceOrderId: request.params.id,
          targetOrderType: body.targetOrderType,
          ownerId: auth.userId,
          transactionDate: body.transactionDate ?? new Date().toISOString().slice(0, 10),
        }),
      );
      return reply.status(201).send(ok(created));
    },
  );

  app.post<{ Params: { id: string } }>(
    "/api/v1/orders/:id/fulfill",
    { preHandler: requireAuth },
    async (request, reply) => {
      const auth = request.auth;
      if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

      const body = z
        .object({
          warehouseId: z.string().uuid().optional(),
          qtyOverride: z.string().optional(),
        })
        .parse(request.body ?? {});

      const res = await inTenantTransaction(db, auth.tenantId, async (tx) => {
        const [wh] = body.warehouseId
          ? await tx.select().from(warehouses).where(eq(warehouses.id, body.warehouseId)).limit(1)
          : await tx.select().from(warehouses).limit(1);
        if (!wh) throw new AppError("NOT_FOUND", "Chưa có kho nào.");
        return fulfillOrderStock(tx, {
          tenantId: auth.tenantId,
          orderId: request.params.id,
          warehouseId: wh.id,
          postingDatetime: new Date().toISOString(),
          qtyOverride: body.qtyOverride,
        });
      });

      return reply.status(201).send(ok(res));
    },
  );

  app.post<{ Params: { id: string } }>(
    "/api/v1/orders/:id/bill",
    { preHandler: requireAuth },
    async (request, reply) => {
      const auth = request.auth;
      if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

      const today = new Date().toISOString().slice(0, 10);
      const res = await inTenantTransaction(db, auth.tenantId, (tx) =>
        billCommercialOrder(tx, {
          tenantId: auth.tenantId,
          orderId: request.params.id,
          actorId: auth.userId,
          postingDate: today,
          dueDate: today,
        }),
      );
      return reply.status(201).send(ok(res));
    },
  );
}
