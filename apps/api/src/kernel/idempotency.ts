import { and, eq, gt, idempotencyKeys, type LassTransaction } from "@lass/db";

export interface IdempotentResult<TBody> {
  readonly statusCode: number;
  readonly body: TBody;
}

const TTL_MS = 24 * 60 * 60 * 1000;

export async function executeIdempotent<TBody>(
  tx: LassTransaction,
  params: {
    tenantId: string;
    key: string | undefined;
    method: string;
    route: string;
  },
  handler: () => Promise<IdempotentResult<TBody>>,
): Promise<IdempotentResult<TBody>> {
  if (!params.key || params.key.trim().length === 0) {
    return handler();
  }

  const normalizedKey = params.key.trim();
  const now = new Date();

  const existing = await tx
    .select()
    .from(idempotencyKeys)
    .where(
      and(
        eq(idempotencyKeys.tenantId, params.tenantId),
        eq(idempotencyKeys.idempotencyKey, normalizedKey),
        gt(idempotencyKeys.expiresAt, now),
      ),
    )
    .limit(1);

  const hit = existing[0];
  if (hit) {
    return {
      statusCode: hit.statusCode,
      body: hit.responseBody as TBody,
    };
  }

  const result = await handler();

  await tx
    .insert(idempotencyKeys)
    .values({
      tenantId: params.tenantId,
      idempotencyKey: normalizedKey,
      method: params.method,
      route: params.route,
      statusCode: result.statusCode,
      responseBody: result.body as Record<string, unknown>,
      expiresAt: new Date(now.getTime() + TTL_MS),
    })
    .onConflictDoUpdate({
      target: [idempotencyKeys.tenantId, idempotencyKeys.idempotencyKey],
      set: {
        statusCode: result.statusCode,
        responseBody: result.body as Record<string, unknown>,
        expiresAt: new Date(now.getTime() + TTL_MS),
      },
    });

  return result;
}
