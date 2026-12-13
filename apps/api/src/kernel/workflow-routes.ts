import type { FastifyInstance, FastifyRequest } from "fastify";
import { and, desc, eq, inTenantTransaction, or, workflowTasks, type LassDatabase } from "@lass/db";
import { AppError, ok } from "../errors.js";

export function registerWorkflowInboxRoutes(
  app: FastifyInstance,
  db: LassDatabase,
  requireAuth: (request: FastifyRequest) => Promise<void>,
): void {
  app.get("/api/v1/inbox/tasks", { preHandler: requireAuth }, async (request) => {
    const auth = request.auth;
    if (!auth) {
      throw new AppError("UNAUTHORIZED", "Phiên đăng nhập không hợp lệ.");
    }

    const tasks = await inTenantTransaction(db, auth.tenantId, (tx) =>
      tx
        .select()
        .from(workflowTasks)
        .where(
          and(
            eq(workflowTasks.status, "open"),
            or(
              eq(workflowTasks.assignedRole, auth.role),
              eq(workflowTasks.assignedUserId, auth.userId),
            ),
          ),
        )
        .orderBy(desc(workflowTasks.createdAt))
        .limit(50),
    );

    return ok(tasks);
  });
}
