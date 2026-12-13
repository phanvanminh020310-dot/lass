import { sql } from "drizzle-orm";
import { formatSeriesName, parseNamingPattern, type NamingPatternContext } from "@lass/core";
import type { LassTransaction } from "../client.js";

export async function allocateSeriesName(
  tx: LassTransaction,
  tenantId: string,
  pattern: string,
  context: NamingPatternContext = {},
): Promise<string> {
  const parsed = parseNamingPattern(pattern, context);

  const result = await tx.execute<{ current: number }>(sql`
    INSERT INTO naming_counter (tenant_id, series_key, current)
    VALUES (${tenantId}::uuid, ${parsed.seriesKey}, 1)
    ON CONFLICT (tenant_id, series_key)
    DO UPDATE SET
      current = naming_counter.current + 1,
      updated_at = now()
    RETURNING current
  `);

  const current = result.rows[0]?.current;
  if (typeof current !== "number") {
    throw new Error("Không thể cấp phát số chứng từ từ naming_counter.");
  }

  return formatSeriesName(parsed, current);
}
