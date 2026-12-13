import fastifySwagger from "@fastify/swagger";
import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import {
  jsonSchemaTransform,
  serializerCompiler,
  validatorCompiler,
  type ZodTypeProvider,
} from "fastify-type-provider-zod";
import { z, ZodError } from "zod";
import { DomainError } from "@lass/core";
import { companies, inTenantTransaction, type LassDatabase } from "@lass/db";
import { extractBearerToken, verifyAuthToken, type AuthContext } from "./auth.js";
import { AppError, err, formatZodFields, HTTP_STATUS_BY_CODE, ok } from "./errors.js";
import { registerAuthAndContextRoutes } from "./kernel/auth-routes.js";
import { registerDocActionRoutes } from "./kernel/doc-actions-routes.js";
import { registerKernelDocsRoutes } from "./kernel/docs-routes.js";
import { registerMetaAndLinkRoutes } from "./kernel/meta-link-routes.js";
import { registerTimelineRoutes } from "./kernel/timeline-routes.js";
import { registerWorkflowInboxRoutes } from "./kernel/workflow-routes.js";
import { registerAccountingRoutes } from "./modules/accounting/routes.js";
import { registerAssetRoutes } from "./modules/assets/routes.js";
import { registerInvoicingRoutes } from "./modules/invoicing/routes.js";
import { registerOrderRoutes } from "./modules/orders/routes.js";
import { registerOpsRoutes } from "./modules/ops/routes.js";
import { registerPaymentRoutes } from "./modules/payments/routes.js";
import { registerReportsAndDashboardRoutes } from "./modules/reports/routes.js";
import { registerStockRoutes } from "./modules/stock/routes.js";

declare module "fastify" {
  interface FastifyRequest {
    auth?: AuthContext;
  }
}

export interface BuildAppOptions {
  readonly db: LassDatabase;
  readonly jwtSecret: string;
  readonly logger?: boolean;
}

const healthResponseSchema = z.object({
  ok: z.literal(true),
  data: z.object({
    status: z.literal("ok"),
    timestamp: z.string(),
  }),
});

export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const app = Fastify({ logger: options.logger ?? false });

  app.setValidatorCompiler(validatorCompiler);
  app.setSerializerCompiler(serializerCompiler);

  await app.register(fastifySwagger, {
    openapi: {
      openapi: "3.1.0",
      info: {
        title: "Lass ERP API",
        version: "0.1.0",
      },
    },
    transform: jsonSchemaTransform,
  });

  app.setNotFoundHandler((_req, reply) => {
    return reply.status(404).send(err("NOT_FOUND", "Không tìm thấy tài nguyên yêu cầu."));
  });

  app.setErrorHandler((error, _req, reply) => {
    if (error instanceof AppError) {
      return reply.status(error.statusCode).send(err(error.code, error.message, error.fields));
    }
    if (error instanceof DomainError) {
      return reply
        .status(HTTP_STATUS_BY_CODE[error.code])
        .send(err(error.code, error.message, error.fields));
    }
    if (error instanceof ZodError) {
      return reply
        .status(400)
        .send(err("VALIDATION", "Dữ liệu đầu vào không hợp lệ.", formatZodFields(error)));
    }
    if (
      typeof error === "object" &&
      error !== null &&
      "validation" in error &&
      Array.isArray((error as { validation?: unknown }).validation)
    ) {
      return reply.status(400).send(err("VALIDATION", "Dữ liệu đầu vào không hợp lệ."));
    }
    app.log.error({ err: error }, "Unhandled API error");
    return reply.status(500).send(err("INTERNAL", "Đã xảy ra lỗi hệ thống nội bộ."));
  });

  async function requireAuth(request: FastifyRequest): Promise<void> {
    const token = extractBearerToken(request.headers.authorization);
    request.auth = await verifyAuthToken(token, options.jwtSecret);
  }

  const typed = app.withTypeProvider<ZodTypeProvider>();

  typed.get("/openapi.json", { schema: { hide: true } }, () => app.swagger());

  typed.get(
    "/health",
    {
      schema: {
        response: { 200: healthResponseSchema },
      },
    },
    () => {
      return ok({
        status: "ok" as const,
        timestamp: new Date().toISOString(),
      });
    },
  );

  typed.get("/api/v1/me", { preHandler: requireAuth }, (request) => {
    if (!request.auth) {
      throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
    }
    return ok(request.auth);
  });

  typed.get("/api/v1/companies", { preHandler: requireAuth }, async (request) => {
    if (!request.auth) {
      throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
    }
    const rows = await inTenantTransaction(options.db, request.auth.tenantId, (tx) =>
      tx.select().from(companies),
    );
    return ok(rows);
  });

  registerAuthAndContextRoutes(app, options.db, options.jwtSecret, requireAuth);
  registerMetaAndLinkRoutes(app, options.db, requireAuth);
  registerKernelDocsRoutes(app, options.db, requireAuth);
  registerDocActionRoutes(app, options.db, requireAuth);
  registerTimelineRoutes(app, options.db, requireAuth);
  registerWorkflowInboxRoutes(app, options.db, requireAuth);
  registerAccountingRoutes(app, options.db, requireAuth);
  registerAssetRoutes(app, options.db, requireAuth);
  registerInvoicingRoutes(app, options.db, requireAuth);
  registerOrderRoutes(app, options.db, requireAuth);
  registerOpsRoutes(app, options.db, requireAuth);
  registerPaymentRoutes(app, options.db, requireAuth);
  registerReportsAndDashboardRoutes(app, options.db, requireAuth);
  registerStockRoutes(app, options.db, requireAuth);

  return app;
}
