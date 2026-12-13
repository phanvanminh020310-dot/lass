import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestPostgres, type TestPostgresHandle } from "@lass/testkit";
import { createDb, inTenantTransaction, migrateDatabase, outbox, tenants } from "../index.js";
import {
  consumeOutboxIdempotently,
  createOutboxBoss,
  dispatchPendingOutbox,
  enqueueOutboxEvent,
  type OutboxEnvelope,
} from "./outbox.js";

describe("Transactional Outbox + pg-boss idempotent worker (M1-T12, §3-A6)", () => {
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

  it("drops outbox events on transaction rollback and delivers committed events idempotently via pg-boss", async () => {
    const db = createDb(pg.appPool);
    const tenantId = randomUUID();
    const docId = randomUUID();

    await inTenantTransaction(db, tenantId, async (tx) => {
      await tx.insert(tenants).values({ id: tenantId, slug: "ob-t1", name: "Outbox T1" });
    });

    // Rollback must leave 0 outbox rows
    await expect(
      inTenantTransaction(db, tenantId, async (tx) => {
        await enqueueOutboxEvent(tx, {
          tenantId,
          eventType: "after_submit",
          aggregateType: "Sales Invoice",
          aggregateId: docId,
          payload: { total: "100.00" },
        });
        throw new Error("Rollback tx");
      }),
    ).rejects.toThrow("Rollback tx");

    const afterRollback = await inTenantTransaction(db, tenantId, (tx) => tx.select().from(outbox));
    expect(afterRollback).toHaveLength(0);

    // Commit writes 1 pending outbox event
    const event = await inTenantTransaction(db, tenantId, (tx) =>
      enqueueOutboxEvent(tx, {
        tenantId,
        eventType: "after_submit",
        aggregateType: "Sales Invoice",
        aggregateId: docId,
        payload: { total: "289.83" },
      }),
    );

    const boss = createOutboxBoss(pg.pool);
    await boss.start();
    const queue = "lass-outbox-test";
    await boss.createQueue(queue);

    try {
      const dispatchedCount = await dispatchPendingOutbox(pg.pool, boss, queue);
      expect(dispatchedCount).toBe(1);

      const jobs = await boss.fetch<OutboxEnvelope>(queue, { batchSize: 10 });
      expect(jobs).toHaveLength(1);
      const envelope = jobs[0]?.data;
      expect(envelope?.id).toBe(event.id);

      // Simulate at-least-once redelivery: invoke consumer TWICE on same event
      let sideEffectCalls = 0;
      const firstRun = await consumeOutboxIdempotently(
        pg.pool,
        "email-notifier",
        event.id,
        async () => {
          sideEffectCalls += 1;
        },
      );
      const secondRun = await consumeOutboxIdempotently(
        pg.pool,
        "email-notifier",
        event.id,
        async () => {
          sideEffectCalls += 1;
        },
      );

      expect(firstRun).toBe(true);
      expect(secondRun).toBe(false);
      expect(sideEffectCalls).toBe(1);
    } finally {
      await boss.stop({ graceful: true, close: true });
    }
  }, 30_000);
});
