import { sql } from "drizzle-orm";
import { drizzle, type NodePgDatabase } from "drizzle-orm/node-postgres";
import type { Pool } from "pg";
import * as schema from "./schema/index.js";

const UUID_REGEX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type LassDatabase = NodePgDatabase<typeof schema>;
export type LassTransaction = Parameters<Parameters<LassDatabase["transaction"]>[0]>[0];

export function createDb(pool: Pool): LassDatabase {
  return drizzle(pool, { schema });
}

export function assertValidTenantId(tenantId: string): void {
  if (!UUID_REGEX.test(tenantId)) {
    throw new Error(`Invalid tenantId UUID: "${tenantId}"`);
  }
}

export async function withTenant<T extends LassTransaction>(tx: T, tenantId: string): Promise<T> {
  assertValidTenantId(tenantId);
  await tx.execute(sql`SELECT set_config('app.tenant_id', ${tenantId}, true)`);
  return tx;
}

export async function inTenantTransaction<TResult>(
  db: LassDatabase,
  tenantId: string,
  fn: (tx: LassTransaction) => Promise<TResult>,
): Promise<TResult> {
  assertValidTenantId(tenantId);
  return db.transaction(async (tx) => {
    await withTenant(tx, tenantId);
    return fn(tx);
  });
}
