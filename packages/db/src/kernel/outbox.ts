import PgBoss from "pg-boss";
import type { Pool } from "pg";
import type { LassTransaction } from "../client.js";
import { outbox } from "../schema/kernel.js";

export interface OutboxEnvelope {
  readonly id: string;
  readonly tenantId: string;
  readonly eventType: string;
  readonly aggregateType: string;
  readonly aggregateId: string;
  readonly payload: Record<string, unknown>;
}

export interface EnqueueOutboxParams {
  readonly tenantId: string;
  readonly eventType: string;
  readonly aggregateType: string;
  readonly aggregateId: string;
  readonly payload: Record<string, unknown>;
}

export async function enqueueOutboxEvent(
  tx: LassTransaction,
  params: EnqueueOutboxParams,
): Promise<{ id: string }> {
  const [inserted] = await tx
    .insert(outbox)
    .values({
      tenantId: params.tenantId,
      eventType: params.eventType,
      aggregateType: params.aggregateType,
      aggregateId: params.aggregateId,
      payload: params.payload,
      status: "pending",
    })
    .returning({ id: outbox.id });

  if (!inserted) {
    throw new Error("Không thể ghi sự kiện vào bảng outbox.");
  }
  return inserted;
}

export function createOutboxBoss(source: string | Pool): PgBoss {
  if (typeof source === "string") {
    return new PgBoss({ connectionString: source });
  }
  return new PgBoss({
    db: {
      executeSql: (text: string, values?: unknown[]) => source.query(text, values),
    },
  });
}

export async function dispatchPendingOutbox(
  adminPool: Pool,
  boss: PgBoss,
  queueName: string,
  batchSize: number = 50,
): Promise<number> {
  const client = await adminPool.connect();
  try {
    await client.query("BEGIN");
    const claimed = await client.query<{
      id: string;
      tenant_id: string;
      event_type: string;
      aggregate_type: string;
      aggregate_id: string;
      payload: Record<string, unknown>;
    }>(
      `
      SELECT id, tenant_id, event_type, aggregate_type, aggregate_id, payload
      FROM outbox
      WHERE status = 'pending'
      ORDER BY created_at ASC
      LIMIT $1
      FOR UPDATE SKIP LOCKED
      `,
      [batchSize],
    );

    for (const row of claimed.rows) {
      const envelope: OutboxEnvelope = {
        id: row.id,
        tenantId: row.tenant_id,
        eventType: row.event_type,
        aggregateType: row.aggregate_type,
        aggregateId: row.aggregate_id,
        payload: row.payload,
      };
      await boss.send(queueName, envelope, { singletonKey: row.id });
      await client.query(
        `UPDATE outbox SET status = 'published', published_at = now(), attempts = attempts + 1 WHERE id = $1`,
        [row.id],
      );
    }

    await client.query("COMMIT");
    return claimed.rows.length;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function consumeOutboxIdempotently(
  pool: Pool,
  consumer: string,
  eventId: string,
  handler: () => Promise<void>,
): Promise<boolean> {
  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const claim = await client.query<{ event_id: string }>(
      `
      INSERT INTO outbox_processed (consumer, event_id)
      VALUES ($1, $2::uuid)
      ON CONFLICT (consumer, event_id) DO NOTHING
      RETURNING event_id
      `,
      [consumer, eventId],
    );
    if (claim.rows.length === 0) {
      await client.query("COMMIT");
      return false;
    }
    await handler();
    await client.query("COMMIT");
    return true;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
