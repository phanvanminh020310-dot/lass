import { randomBytes } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { PostgreSqlContainer, type StartedPostgreSqlContainer } from "@testcontainers/postgresql";
import { Pool } from "pg";

const DEFAULT_LOCAL_ADMIN_URL = "postgresql://postgres:postgres@127.0.0.1:5432/postgres";
const APP_ROLE = "lass_app";
const APP_PASSWORD = "lass_app_password";

export interface TestPostgresHandle {
  readonly connectionString: string;
  readonly appConnectionString: string;
  readonly pool: Pool;
  readonly appPool: Pool;
  readonly databaseName: string;
  stop(): Promise<void>;
}

function replaceDatabaseInUrl(baseUrl: string, databaseName: string): string {
  const url = new URL(baseUrl);
  url.pathname = `/${databaseName}`;
  return url.toString();
}

function buildRoleConnectionUrl(baseUrl: string, role: string, password: string): string {
  const url = new URL(baseUrl);
  url.username = role;
  url.password = password;
  return url.toString();
}

async function tryPingPostgres(adminUrl: string): Promise<boolean> {
  const probe = new Pool({ connectionString: adminUrl, connectionTimeoutMillis: 2000 });
  try {
    await probe.query("SELECT 1");
    return true;
  } catch {
    return false;
  } finally {
    await probe.end().catch(() => undefined);
  }
}

async function configureDatabase(pool: Pool, databaseName: string): Promise<void> {
  await pool.query('CREATE EXTENSION IF NOT EXISTS "uuid-ossp"');
  await pool.query("CREATE EXTENSION IF NOT EXISTS ltree");
  await pool.query("CREATE EXTENSION IF NOT EXISTS pg_trgm");

  await pool.query(`
    DO $$
    BEGIN
      IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = '${APP_ROLE}') THEN
        CREATE ROLE ${APP_ROLE} LOGIN PASSWORD '${APP_PASSWORD}' NOSUPERUSER NOBYPASSRLS;
      END IF;
    END
    $$;
  `);

  await pool.query(`GRANT CONNECT ON DATABASE "${databaseName}" TO ${APP_ROLE}`);
  await pool.query(`GRANT USAGE, CREATE ON SCHEMA public TO ${APP_ROLE}`);
  await pool.query(
    `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO ${APP_ROLE}`,
  );
  await pool.query(
    `ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT USAGE, SELECT, UPDATE ON SEQUENCES TO ${APP_ROLE}`,
  );
}

async function startFromAdminUrl(adminUrl: string): Promise<TestPostgresHandle> {
  const databaseName = `lass_test_${randomBytes(6).toString("hex")}`;
  const adminPool = new Pool({ connectionString: adminUrl });
  try {
    await adminPool.query(`CREATE DATABASE "${databaseName}"`);
  } catch (err) {
    await adminPool.end();
    throw err;
  }

  const connectionString = replaceDatabaseInUrl(adminUrl, databaseName);
  const pool = new Pool({ connectionString });
  await configureDatabase(pool, databaseName);

  const appConnectionString = buildRoleConnectionUrl(connectionString, APP_ROLE, APP_PASSWORD);
  const appPool = new Pool({ connectionString: appConnectionString });

  return {
    connectionString,
    appConnectionString,
    pool,
    appPool,
    databaseName,
    async stop() {
      await appPool.end();
      await pool.end();
      await adminPool.query(
        `SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE datname = $1 AND pid <> pg_backend_pid()`,
        [databaseName],
      );
      await adminPool.query(`DROP DATABASE IF EXISTS "${databaseName}"`);
      await adminPool.end();
    },
  };
}

async function startFromContainer(): Promise<TestPostgresHandle> {
  const container: StartedPostgreSqlContainer = await new PostgreSqlContainer(
    "postgres:16-alpine",
  ).start();

  const connectionString = container.getConnectionUri();
  const databaseName = container.getDatabase();
  const pool = new Pool({ connectionString });
  await configureDatabase(pool, databaseName);

  const appConnectionString = buildRoleConnectionUrl(connectionString, APP_ROLE, APP_PASSWORD);
  const appPool = new Pool({ connectionString: appConnectionString });

  return {
    connectionString,
    appConnectionString,
    pool,
    appPool,
    databaseName,
    async stop() {
      await appPool.end();
      await pool.end();
      await container.stop();
    },
  };
}

export async function startTestPostgres(): Promise<TestPostgresHandle> {
  const explicitUrl = process.env.TEST_DATABASE_URL;
  if (explicitUrl) {
    return startFromAdminUrl(explicitUrl);
  }

  try {
    return await startFromContainer();
  } catch (containerErr) {
    const localReachable = await tryPingPostgres(DEFAULT_LOCAL_ADMIN_URL);
    if (localReachable) {
      return startFromAdminUrl(DEFAULT_LOCAL_ADMIN_URL);
    }
    throw new Error(
      `Không thể khởi chạy PostgreSQL 16 test (Testcontainers lỗi và không thấy Postgres cục bộ tại ${DEFAULT_LOCAL_ADMIN_URL}). Chi tiết: ${String(containerErr)}`,
    );
  }
}

export async function runSqlMigrations(pool: Pool, migrationsDir: string): Promise<string[]> {
  await pool.query(`
    CREATE TABLE IF NOT EXISTS _lass_migrations (
      filename TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    )
  `);

  const files = readdirSync(migrationsDir)
    .filter((f) => f.endsWith(".sql"))
    .sort();

  const existing = await pool.query<{ filename: string }>("SELECT filename FROM _lass_migrations");
  const appliedSet = new Set(existing.rows.map((r) => r.filename));
  const newlyApplied: string[] = [];

  for (const filename of files) {
    if (appliedSet.has(filename)) {
      continue;
    }
    const sql = readFileSync(join(migrationsDir, filename), "utf8");
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await client.query(sql);
      await client.query("INSERT INTO _lass_migrations (filename) VALUES ($1)", [filename]);
      await client.query("COMMIT");
      newlyApplied.push(filename);
    } catch (err) {
      await client.query("ROLLBACK");
      throw err;
    } finally {
      client.release();
    }
  }

  return newlyApplied;
}
