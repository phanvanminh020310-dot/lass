import type { FastifyInstance, FastifyRequest } from "fastify";
import { z } from "zod";
import {
  asc,
  assetDepreciationSchedules,
  assets,
  companies,
  createAndSubmitAssetHandover,
  createAsset,
  desc,
  disposeAsset,
  eq,
  inTenantTransaction,
  postDueDepreciations,
  recordAssetStocktake,
  submitAsset,
  type LassDatabase,
} from "@lass/db";
import { AppError, ok } from "../../errors.js";

const createAssetSchema = z.object({
  companyId: z.string().uuid().optional(),
  siteId: z.string().uuid().nullable().optional(),
  assetName: z.string().min(1),
  custodian: z.string().default(""),
  grossPurchaseAmount: z.string().regex(/^\d+(\.\d+)?$/),
  salvageValue: z
    .string()
    .regex(/^\d+(\.\d+)?$/)
    .default("0"),
  usefulLifeMonths: z.coerce.number().int().min(1).max(600),
  depreciationMethod: z.enum(["STRAIGHT_LINE", "DECLINING_BALANCE"]).default("STRAIGHT_LINE"),
  availableForUseDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
});

export function registerAssetRoutes(
  app: FastifyInstance,
  db: LassDatabase,
  requireAuth: (request: FastifyRequest) => Promise<void>,
): void {
  app.get("/api/v1/assets", { preHandler: requireAuth }, async (request) => {
    const auth = request.auth;
    if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

    const rows = await inTenantTransaction(db, auth.tenantId, (tx) =>
      tx.select().from(assets).orderBy(desc(assets.createdAt)).limit(50),
    );
    return ok(rows);
  });

  app.get<{ Params: { id: string } }>(
    "/api/v1/assets/:id/schedule",
    { preHandler: requireAuth },
    async (request) => {
      const auth = request.auth;
      if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

      const rows = await inTenantTransaction(db, auth.tenantId, (tx) =>
        tx
          .select()
          .from(assetDepreciationSchedules)
          .where(eq(assetDepreciationSchedules.assetId, request.params.id))
          .orderBy(asc(assetDepreciationSchedules.periodIdx)),
      );
      return ok(rows);
    },
  );

  app.post("/api/v1/assets", { preHandler: requireAuth }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

    const body = createAssetSchema.parse(request.body ?? {});
    const created = await inTenantTransaction(db, auth.tenantId, async (tx) => {
      const [company] = body.companyId
        ? await tx.select().from(companies).where(eq(companies.id, body.companyId)).limit(1)
        : await tx.select().from(companies).limit(1);
      if (!company) throw new AppError("NOT_FOUND", "Chưa có công ty nào.");

      return createAsset(tx, {
        tenantId: auth.tenantId,
        companyId: company.id,
        siteId: body.siteId ?? null,
        ownerId: auth.userId,
        assetName: body.assetName,
        custodian: body.custodian,
        grossPurchaseAmount: body.grossPurchaseAmount,
        salvageValue: body.salvageValue,
        usefulLifeMonths: body.usefulLifeMonths,
        depreciationMethod: body.depreciationMethod,
        availableForUseDate: body.availableForUseDate,
      });
    });

    return reply.status(201).send(ok(created));
  });

  app.post<{ Params: { id: string } }>(
    "/api/v1/assets/:id/submit",
    { preHandler: requireAuth },
    async (request) => {
      const auth = request.auth;
      if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

      const updated = await inTenantTransaction(db, auth.tenantId, (tx) =>
        submitAsset(tx, { tenantId: auth.tenantId, assetId: request.params.id }),
      );
      return ok(updated);
    },
  );

  app.post("/api/v1/assets/run-depreciation", { preHandler: requireAuth }, async (request) => {
    const auth = request.auth;
    if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

    const body = z
      .object({
        companyId: z.string().uuid().optional(),
        asOfDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
      })
      .parse(request.body ?? {});

    const count = await inTenantTransaction(db, auth.tenantId, async (tx) => {
      const [company] = body.companyId
        ? await tx.select().from(companies).where(eq(companies.id, body.companyId)).limit(1)
        : await tx.select().from(companies).limit(1);
      if (!company) throw new AppError("NOT_FOUND", "Chưa có công ty nào.");
      return postDueDepreciations(tx, {
        tenantId: auth.tenantId,
        companyId: company.id,
        asOfDate: body.asOfDate,
      });
    });
    return ok({ postedCount: count });
  });

  app.post<{ Params: { id: string } }>(
    "/api/v1/assets/:id/dispose",
    { preHandler: requireAuth },
    async (request) => {
      const auth = request.auth;
      if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

      const body = z
        .object({
          disposalDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
          saleAmount: z.string().regex(/^\d+(\.\d+)?$/),
        })
        .parse(request.body ?? {});

      const res = await inTenantTransaction(db, auth.tenantId, (tx) =>
        disposeAsset(tx, {
          tenantId: auth.tenantId,
          assetId: request.params.id,
          disposalDate: body.disposalDate,
          saleAmount: body.saleAmount,
        }),
      );
      return ok(res);
    },
  );

  app.post<{ Params: { id: string } }>(
    "/api/v1/assets/:id/stocktake",
    { preHandler: requireAuth },
    async (request, reply) => {
      const auth = request.auth;
      if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

      const body = z
        .object({
          countedStatus: z.enum(["FOUND", "MISSING", "DAMAGED"]).default("FOUND"),
          remarks: z.string().optional(),
        })
        .parse(request.body ?? {});

      const row = await inTenantTransaction(db, auth.tenantId, (tx) =>
        recordAssetStocktake(tx, {
          tenantId: auth.tenantId,
          assetId: request.params.id,
          countedStatus: body.countedStatus,
          countedBy: auth.userId,
          remarks: body.remarks,
        }),
      );
      return reply.status(201).send(ok(row));
    },
  );

  app.post("/api/v1/assets/handovers", { preHandler: requireAuth }, async (request, reply) => {
    const auth = request.auth;
    if (!auth) throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");

    const body = z
      .object({
        companyId: z.string().uuid().optional(),
        handoverDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
        fromCustodian: z.string().default(""),
        toCustodian: z.string().min(1),
        toSiteId: z.string().uuid().nullable().optional(),
        signedBy: z.string().min(1),
        items: z
          .array(z.object({ assetId: z.string().uuid(), conditionNote: z.string().optional() }))
          .min(1),
      })
      .parse(request.body ?? {});

    const res = await inTenantTransaction(db, auth.tenantId, async (tx) => {
      const [company] = body.companyId
        ? await tx.select().from(companies).where(eq(companies.id, body.companyId)).limit(1)
        : await tx.select().from(companies).limit(1);
      if (!company) throw new AppError("NOT_FOUND", "Chưa có công ty nào.");
      return createAndSubmitAssetHandover(tx, {
        tenantId: auth.tenantId,
        companyId: company.id,
        ...body,
      });
    });

    return reply.status(201).send(ok(res));
  });
}
