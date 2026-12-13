import { and, asc, eq, gte, isNull, lte, sql, type SQL } from "drizzle-orm";
import { MoneyDecimal, toDecimalString } from "@lass/core";
import type { LassTransaction } from "../client.js";
import { accountBalance, accounts, glEntry, glEntryStatus } from "../schema/accounting.js";

export interface GeneralLedgerFilter {
  readonly companyId: string;
  readonly accountId?: string;
  readonly costCenterId?: string;
  readonly dimensionKey?: string;
  readonly dimensionValue?: string;
  readonly fromDate?: string;
  readonly toDate?: string;
  readonly includeCancelled?: boolean;
}

export interface GeneralLedgerRow {
  readonly id: string;
  readonly postingDate: string;
  readonly accountId: string;
  readonly accountCode: string;
  readonly accountName: string;
  readonly voucherType: string;
  readonly voucherId: string;
  readonly costCenterId: string | null;
  readonly dimensions: Record<string, string>;
  readonly debit: string;
  readonly credit: string;
  readonly remarks: string | null;
  readonly isCancelled: boolean;
}

export async function getGeneralLedgerReport(
  tx: LassTransaction,
  filter: GeneralLedgerFilter,
): Promise<readonly GeneralLedgerRow[]> {
  const clauses: SQL[] = [eq(glEntry.companyId, filter.companyId)];
  if (filter.accountId) clauses.push(eq(glEntry.accountId, filter.accountId));
  if (filter.costCenterId) clauses.push(eq(glEntry.costCenterId, filter.costCenterId));
  if (filter.fromDate) clauses.push(gte(glEntry.postingDate, filter.fromDate));
  if (filter.toDate) clauses.push(lte(glEntry.postingDate, filter.toDate));
  if (!filter.includeCancelled) clauses.push(isNull(glEntryStatus.glEntryId));
  if (filter.dimensionKey && filter.dimensionValue) {
    if (!/^[a-z][a-z0-9_]{0,48}$/.test(filter.dimensionKey)) {
      throw new Error(`Invalid dimension key: ${filter.dimensionKey}`);
    }
    const keyLiteral = sql.raw(`'${filter.dimensionKey}'`);
    clauses.push(sql`(${glEntry.dimensions} ->> ${keyLiteral}) = ${filter.dimensionValue}`);
  }

  const rows = await tx
    .select({
      id: glEntry.id,
      postingDate: glEntry.postingDate,
      accountId: glEntry.accountId,
      accountCode: accounts.code,
      accountName: accounts.name,
      voucherType: glEntry.voucherType,
      voucherId: glEntry.voucherId,
      costCenterId: glEntry.costCenterId,
      dimensions: glEntry.dimensions,
      debit: glEntry.debit,
      credit: glEntry.credit,
      remarks: glEntry.remarks,
      cancelledId: glEntryStatus.glEntryId,
    })
    .from(glEntry)
    .innerJoin(accounts, eq(glEntry.accountId, accounts.id))
    .leftJoin(glEntryStatus, eq(glEntry.id, glEntryStatus.glEntryId))
    .where(and(...clauses))
    .orderBy(asc(glEntry.postingDate), asc(glEntry.createdAt))
    .limit(500);

  return rows.map((r) => ({
    id: r.id,
    postingDate: r.postingDate,
    accountId: r.accountId,
    accountCode: r.accountCode,
    accountName: r.accountName,
    voucherType: r.voucherType,
    voucherId: r.voucherId,
    costCenterId: r.costCenterId,
    dimensions: r.dimensions,
    debit: r.debit,
    credit: r.credit,
    remarks: r.remarks,
    isCancelled: r.cancelledId !== null,
  }));
}

export interface TrialBalanceLine {
  readonly accountId: string;
  readonly accountCode: string;
  readonly accountName: string;
  readonly rootType: string;
  readonly debit: string;
  readonly credit: string;
  readonly netBalance: string;
}

export interface TrialBalanceReport {
  readonly rows: readonly TrialBalanceLine[];
  readonly totalDebit: string;
  readonly totalCredit: string;
  readonly isBalanced: boolean;
}

export async function getTrialBalanceReport(
  tx: LassTransaction,
  params: {
    readonly companyId: string;
    readonly fromPeriod?: string;
    readonly toPeriod?: string;
  },
): Promise<TrialBalanceReport> {
  const clauses: SQL[] = [eq(accountBalance.companyId, params.companyId)];
  if (params.fromPeriod) clauses.push(gte(accountBalance.period, params.fromPeriod));
  if (params.toPeriod) clauses.push(lte(accountBalance.period, params.toPeriod));

  const aggregated = await tx
    .select({
      accountId: accountBalance.accountId,
      accountCode: accounts.code,
      accountName: accounts.name,
      rootType: accounts.rootType,
      debit: sql<string>`COALESCE(SUM(${accountBalance.debit}), 0)::text`,
      credit: sql<string>`COALESCE(SUM(${accountBalance.credit}), 0)::text`,
    })
    .from(accountBalance)
    .innerJoin(accounts, eq(accountBalance.accountId, accounts.id))
    .where(and(...clauses))
    .groupBy(accountBalance.accountId, accounts.code, accounts.name, accounts.rootType)
    .orderBy(asc(accounts.code));

  let totalDr = new MoneyDecimal(0);
  let totalCr = new MoneyDecimal(0);

  const rows: TrialBalanceLine[] = aggregated.map((r) => {
    const dr = new MoneyDecimal(r.debit);
    const cr = new MoneyDecimal(r.credit);
    totalDr = totalDr.plus(dr);
    totalCr = totalCr.plus(cr);
    return {
      accountId: r.accountId,
      accountCode: r.accountCode,
      accountName: r.accountName,
      rootType: r.rootType,
      debit: toDecimalString(dr, 4),
      credit: toDecimalString(cr, 4),
      netBalance: toDecimalString(dr.minus(cr), 4),
    };
  });

  return {
    rows,
    totalDebit: toDecimalString(totalDr, 4),
    totalCredit: toDecimalString(totalCr, 4),
    isBalanced: totalDr.eq(totalCr),
  };
}
