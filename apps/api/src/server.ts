import { Pool } from "pg";
import { createDb } from "@lass/db";
import { buildApp } from "./app.js";

const DEFAULT_DATABASE_URL = "postgresql://postgres:postgres@127.0.0.1:5432/lass_dev";

async function main(): Promise<void> {
  const isProd = process.env.NODE_ENV === "production";
  const jwtSecret =
    process.env.JWT_SECRET ??
    (isProd ? undefined : "lass-dev-only-jwt-secret-change-in-production");

  if (!jwtSecret) {
    throw new Error("Thiếu biến môi trường JWT_SECRET trong môi trường production.");
  }

  const connectionString = process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL;
  const port = Number(process.env.PORT ?? "3001");
  const host = process.env.HOST ?? "0.0.0.0";

  const pool = new Pool({ connectionString });
  const app = await buildApp({
    db: createDb(pool),
    jwtSecret,
    logger: true,
  });

  const shutdown = async (): Promise<void> => {
    await app.close();
    await pool.end();
    process.exit(0);
  };

  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());

  await app.listen({ port, host });
}

main().catch((error: unknown) => {
  console.error("Không thể khởi động API server:", error);
  process.exit(1);
});
