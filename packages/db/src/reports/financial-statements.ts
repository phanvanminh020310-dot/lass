import { and, asc, eq, gte, isNull, lte, sql, type SQL } from "drizzle-orm";
import { MoneyDecimal, toDecimalString } from "@lass/core";
import type { LassTransaction } from "../client.js";
import { accountBalance, accounts, glEntry, glEntryStatus } from "../schema/accounting.js";

export interface FinancialStatementLine {
  readonly accountId: string;
  readonly accountCode: string;
  readonly accountName: string;
  readonly amount: string;
}

export interface ProfitAndLossReport {
  readonly income: readonly FinancialStatementLine[];
  readonly expense: readonly FinancialStatementLine[];
  readonly totalIncome: string;
  readonly totalExpense: string;
  readonly netProfit: string;
}

export interface BalanceSheetReport {
  readonly assets: readonly FinancialStatementLine[];
  readonly liabilities: readonly FinancialStatementLine[];
  readonly equity: readonly FinancialStatementLine[];
  readonly totalAssets: string;
  readonly totalLiabilities: string;
  readonly totalEquity: string;
  readonly currentPeriodProfit: string;
  readonly totalLiabilitiesAndEquity: string;
  readonly isBalanced: boolean;
}

export interface CashFlowReport {
  readonly operating: string;
  readonly investing: string;
  readonly financing: string;
  readonly netCashFlow: string;
}

export async function getFinancialStatements(
  tx: LassTransaction,
  params: { readonly companyId: string; readonly fromPeriod?: string; readonly toPeriod?: string },
): Promise<{
  readonly pnl: ProfitAndLossReport;
  readonly balanceSheet: BalanceSheetReport;
  readonly cashFlow: CashFlowReport;
}> {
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

  const income: FinancialStatementLine[] = [];
  const expense: FinancialStatementLine[] = [];
  const assetLines: FinancialStatementLine[] = [];
  const liabilityLines: FinancialStatementLine[] = [];
  const equityLines: FinancialStatementLine[] = [];

  let totalIncome = new MoneyDecimal(0);
  let totalExpense = new MoneyDecimal(0);
  let totalAssets = new MoneyDecimal(0);
  let totalLiabilities = new MoneyDecimal(0);
  let totalEquity = new MoneyDecimal(0);

  for (const row of aggregated) {
    const dr = new MoneyDecimal(row.debit);
    const cr = new MoneyDecimal(row.credit);

    if (row.rootType === "Income") {
      const amt = cr.minus(dr);
      totalIncome = totalIncome.plus(amt);
      income.push({
        accountId: row.accountId,
        accountCode: row.accountCode,
        accountName: row.accountName,
        amount: toDecimalString(amt, 4),
      });
    } else if (row.rootType === "Expense") {
      const amt = dr.minus(cr);
      totalExpense = totalExpense.plus(amt);
      expense.push({
        accountId: row.accountId,
        accountCode: row.accountCode,
        accountName: row.accountName,
        amount: toDecimalString(amt, 4),
      });
    } else if (row.rootType === "Asset") {
      const amt = dr.minus(cr);
      totalAssets = totalAssets.plus(amt);
      assetLines.push({
        accountId: row.accountId,
        accountCode: row.accountCode,
        accountName: row.accountName,
        amount: toDecimalString(amt, 4),
      });
    } else if (row.rootType === "Liability") {
      const amt = cr.minus(dr);
      totalLiabilities = totalLiabilities.plus(amt);
      liabilityLines.push({
        accountId: row.accountId,
        accountCode: row.accountCode,
        accountName: row.accountName,
        amount: toDecimalString(amt, 4),
      });
    } else if (row.rootType === "Equity") {
      const amt = cr.minus(dr);
      totalEquity = totalEquity.plus(amt);
      equityLines.push({
        accountId: row.accountId,
        accountCode: row.accountCode,
        accountName: row.accountName,
        amount: toDecimalString(amt, 4),
      });
    }
  }

  const netProfit = totalIncome.minus(totalExpense);
  const totalLiabAndEq = totalLiabilities.plus(totalEquity).plus(netProfit);

  // Cash flow from Cash/Bank GL entries (111/112)
  const cashRows = await tx
    .select({
      voucherType: glEntry.voucherType,
      debit: glEntry.debit,
      credit: glEntry.credit,
    })
    .from(glEntry)
    .innerJoin(accounts, eq(glEntry.accountId, accounts.id))
    .leftJoin(glEntryStatus, eq(glEntry.id, glEntryStatus.glEntryId))
    .where(
      and(
        eq(glEntry.companyId, params.companyId),
        isNull(glEntryStatus.glEntryId),
        sql`${accounts.accountType} IN ('Cash', 'Bank')`,
      ),
    );

  let operating = new MoneyDecimal(0);
  let investing = new MoneyDecimal(0);
  let financing = new MoneyDecimal(0);

  for (const r of cashRows) {
    const net = new MoneyDecimal(r.debit).minus(r.credit);
    if (r.voucherType === "Asset Disposal" || r.voucherType === "Asset") {
      investing = investing.plus(net);
    } else if (r.voucherType === "Equity") {
      financing = financing.plus(net);
    } else {
      operating = operating.plus(net);
    }
  }

  return {
    pnl: {
      income,
      expense,
      totalIncome: toDecimalString(totalIncome, 4),
      totalExpense: toDecimalString(totalExpense, 4),
      netProfit: toDecimalString(netProfit, 4),
    },
    balanceSheet: {
      assets: assetLines,
      liabilities: liabilityLines,
      equity: equityLines,
      totalAssets: toDecimalString(totalAssets, 4),
      totalLiabilities: toDecimalString(totalLiabilities, 4),
      totalEquity: toDecimalString(totalEquity, 4),
      currentPeriodProfit: toDecimalString(netProfit, 4),
      totalLiabilitiesAndEquity: toDecimalString(totalLiabAndEq, 4),
      isBalanced: totalAssets.eq(totalLiabAndEq),
    },
    cashFlow: {
      operating: toDecimalString(operating, 4),
      investing: toDecimalString(investing, 4),
      financing: toDecimalString(financing, 4),
      netCashFlow: toDecimalString(operating.plus(investing).plus(financing), 4),
    },
  };
}
