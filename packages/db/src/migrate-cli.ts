import { Pool } from "pg";
import { migrateDatabase } from "./migrate.js";

const DEFAULT_DATABASE_URL = "postgresql://postgres:postgres@127.0.0.1:5432/lass_dev";

async function main(): Promise<void> {
  const connectionString = process.env.DATABASE_URL ?? DEFAULT_DATABASE_URL;
  const pool = new Pool({ connectionString });
  try {
    const applied = await migrateDatabase(pool);
    if (applied.length === 0) {
      console.log("Không có migration mới cần áp dụng.");
    } else {
      console.log(`Đã áp dụng ${applied.length} migration: ${applied.join(", ")}`);
    }
  } finally {
    await pool.end();
  }
}

main().catch((error: unknown) => {
  console.error("Migration thất bại:", error);
  process.exit(1);
});
