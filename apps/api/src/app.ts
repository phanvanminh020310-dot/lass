import Fastify, { type FastifyInstance, type FastifyRequest } from "fastify";
import { ZodError } from "zod";
import { companies, inTenantTransaction, type LassDatabase } from "@lass/db";
import { extractBearerToken, verifyAuthToken, type AuthContext } from "./auth.js";
import { AppError, err, formatZodFields, ok } from "./errors.js";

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

export async function buildApp(options: BuildAppOptions): Promise<FastifyInstance> {
  const app = Fastify({ logger: options.logger ?? false });

  app.setNotFoundHandler((_req, reply) => {
    return reply.status(404).send(err("NOT_FOUND", "Không tìm thấy tài nguyên yêu cầu."));
  });

  app.setErrorHandler((error, _req, reply) => {
    if (error instanceof AppError) {
      return reply.status(error.statusCode).send(err(error.code, error.message, error.fields));
    }
    if (error instanceof ZodError) {
      return reply
        .status(400)
        .send(err("VALIDATION", "Dữ liệu đầu vào không hợp lệ.", formatZodFields(error)));
    }
    app.log.error({ err: error }, "Unhandled API error");
    return reply.status(500).send(err("INTERNAL", "Đã xảy ra lỗi hệ thống nội bộ."));
  });

  async function requireAuth(request: FastifyRequest): Promise<void> {
    const token = extractBearerToken(request.headers.authorization);
    request.auth = await verifyAuthToken(token, options.jwtSecret);
  }

  app.get("/health", () => {
    return ok({
      status: "ok",
      timestamp: new Date().toISOString(),
    });
  });

  app.get("/api/v1/me", { preHandler: requireAuth }, (request) => {
    if (!request.auth) {
      throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
    }
    return ok(request.auth);
  });

  app.get("/api/v1/companies", { preHandler: requireAuth }, async (request) => {
    if (!request.auth) {
      throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
    }
    const rows = await inTenantTransaction(options.db, request.auth.tenantId, (tx) =>
      tx.select().from(companies),
    );
    return ok(rows);
  });

  return app;
}
