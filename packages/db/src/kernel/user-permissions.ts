import { and, eq, inArray, isNull, or, type AnyColumn, type SQL } from "drizzle-orm";
import type { UserPermissionConstraint } from "@lass/core";
import type { LassTransaction } from "../client.js";
import { userPermissions } from "../schema/kernel.js";

export async function loadUserPermissions(
  tx: LassTransaction,
  userId: string,
): Promise<readonly UserPermissionConstraint[]> {
  const rows = await tx
    .select({
      allowDoctype: userPermissions.allowDoctype,
      allowedValue: userPermissions.allowedValue,
      applyToEmpty: userPermissions.applyToEmpty,
    })
    .from(userPermissions)
    .where(eq(userPermissions.userId, userId));

  const grouped = new Map<string, { values: string[]; applyToEmpty: boolean }>();
  for (const row of rows) {
    const existing = grouped.get(row.allowDoctype);
    if (existing) {
      existing.values.push(row.allowedValue);
      existing.applyToEmpty = existing.applyToEmpty && row.applyToEmpty;
    } else {
      grouped.set(row.allowDoctype, {
        values: [row.allowedValue],
        applyToEmpty: row.applyToEmpty,
      });
    }
  }

  return Array.from(grouped.entries()).map(([allowDoctype, entry]) => ({
    allowDoctype,
    allowedValues: entry.values,
    applyToEmpty: entry.applyToEmpty,
  }));
}

export function compileUserPermissionSql(
  constraints: readonly UserPermissionConstraint[],
  linkColumns: Readonly<Record<string, AnyColumn>>,
): SQL | undefined {
  const clauses: SQL[] = [];

  for (const constraint of constraints) {
    const column = linkColumns[constraint.allowDoctype];
    if (!column || constraint.allowedValues.length === 0) {
      continue;
    }
    const inClause = inArray(column, [...constraint.allowedValues]);
    const applyToEmpty = constraint.applyToEmpty ?? true;
    if (applyToEmpty) {
      const combined = or(inClause, isNull(column));
      if (combined) clauses.push(combined);
    } else {
      clauses.push(inClause);
    }
  }

  if (clauses.length === 0) return undefined;
  return and(...clauses);
}
