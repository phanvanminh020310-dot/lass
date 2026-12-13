import { Pool } from "pg";
import { createDb, migrateDatabase } from "../src/index.js";
import { seedDev } from "./dev.js";

const DEFAULT_DATABASE_URL = "postgresql://postgres:postgres@127.0.0.1:5432/lass_dev";

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL;
  const pool = new Pool({ connectionString });
  try {
    await migrateDatabase(pool);
    const result = await seedDev(createDb(pool));
    console.log(
      `Seed dev thành công: ${result.tenantCount} tenant, ${result.companyCount} công ty, ${result.siteCount} chi nhánh, ${result.userCount} người dùng.`,
    );
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error("Seed dev thất bại:", error);
  process.exit(1);
});
