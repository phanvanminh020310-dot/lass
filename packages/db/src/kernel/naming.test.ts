import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestPostgres, type TestPostgresHandle } from "@lass/testkit";
import { createDb, inTenantTransaction, migrateDatabase, tenants } from "../index.js";
import { allocateSeriesName } from "./naming.js";

describe("Transactional naming series counter (M1-T03, §4.3, T-NAME)", () => {
  let pg: TestPostgresHandle;

  beforeAll(async () => {
    pg = await startTestPostgres();
    await migrateDatabase(pg.pool);
  }, 60_000);

  afterAll(async () => {
    if (pg) {
      await pg.stop();
    }
  }, 30_000);

  it("T-NAME: 2 concurrent streams × 50 produce 100 unique consecutive names 00001..00100 with zero gaps", async () => {
    const db = createDb(pg.appPool);
    const tenantId = randomUUID();

    await inTenantTransaction(db, tenantId, async (tx) => {
      await tx.insert(tenants).values({ id: tenantId, slug: "t-name", name: "T-NAME Tenant" });
    });

    const date = new Date("2026-05-01T00:00:00Z");

    const runStream = async (): Promise<string[]> => {
      const names: string[] = [];
      for (let i = 0; i < 50; i++) {
        const name = await inTenantTransaction(db, tenantId, (tx) =>
          allocateSeriesName(tx, tenantId, "SINV-{YYYY}-{#####}", { date }),
        );
        names.push(name);
      }
      return names;
    };

    const [streamA, streamB] = await Promise.all([runStream(), runStream()]);
    const all = [...streamA, ...streamB].sort();

    expect(all).toHaveLength(100);
    expect(new Set(all).size).toBe(100);
    const expected = Array.from(
      { length: 100 },
      (_, i) => `SINV-2026-${String(i + 1).padStart(5, "0")}`,
    );
    expect(all).toEqual(expected);
  });

  it("returns the allocated number on transaction rollback and isolates counters per tenant", async () => {
    const db = createDb(pg.appPool);
    const tenantA = randomUUID();
    const tenantB = randomUUID();
    const date = new Date("2026-06-01T00:00:00Z");

    await inTenantTransaction(db, tenantA, async (tx) => {
      await tx.insert(tenants).values({ id: tenantA, slug: "t-roll-a", name: "Roll A" });
    });
    await inTenantTransaction(db, tenantB, async (tx) => {
      await tx.insert(tenants).values({ id: tenantB, slug: "t-roll-b", name: "Roll B" });
    });

    const firstA = await inTenantTransaction(db, tenantA, (tx) =>
      allocateSeriesName(tx, tenantA, "AST-{YYYY}-{#####}", { date }),
    );
    expect(firstA).toBe("AST-2026-00001");

    // Rollback transaction after allocating 00002
    await expect(
      inTenantTransaction(db, tenantA, async (tx) => {
        const rolledBackName = await allocateSeriesName(tx, tenantA, "AST-{YYYY}-{#####}", {
          date,
        });
        expect(rolledBackName).toBe("AST-2026-00002");
        throw new Error("Simulated business rollback");
      }),
    ).rejects.toThrow("Simulated business rollback");

    // Next committed allocation MUST receive 00002 (zero gap!)
    const afterRollback = await inTenantTransaction(db, tenantA, (tx) =>
      allocateSeriesName(tx, tenantA, "AST-{YYYY}-{#####}", { date }),
    );
    expect(afterRollback).toBe("AST-2026-00002");

    // Tenant B has its own isolated counter starting at 00001
    const firstB = await inTenantTransaction(db, tenantB, (tx) =>
      allocateSeriesName(tx, tenantB, "AST-{YYYY}-{#####}", { date }),
    );
    expect(firstB).toBe("AST-2026-00001");
  });
});
