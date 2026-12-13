import { and, desc, eq, isNull, sql } from "drizzle-orm";
import { DomainError, prepareBalancedGlEntries, type GlEntryInput } from "@lass/core";
import type { LassTransaction } from "../client.js";
import {
  accountBalance,
  companyDefaultAccounts,
  glEntry,
  glEntryStatus,
  periodLocks,
} from "../schema/accounting.js";

export interface PostGlParams {
  readonly tenantId: string;
  readonly companyId: string;
  readonly postingDate: string;
  readonly voucherType: string;
  readonly voucherId: string;
  readonly entries: readonly GlEntryInput[];
  readonly companyCurrency?: string;
}

async function assertPeriodOpen(
  tx: LassTransaction,
  companyId: string,
  postingDate: string,
): Promise<void> {
  const [latest] = await tx
    .select({ lockDate: periodLocks.lockDate })
    .from(periodLocks)
    .where(eq(periodLocks.companyId, companyId))
    .orderBy(desc(periodLocks.lockDate))
    .limit(1);

  if (latest && postingDate <= latest.lockDate) {
    throw new DomainError(
      "PERIOD_CLOSED",
      `Kỳ kế toán đến ngày ${latest.lockDate} đã khóa; không thể ghi sổ ngày ${postingDate}.`,
    );
  }
}

async function upsertAccountBalance(
  tx: LassTransaction,
  params: {
    readonly tenantId: string;
    readonly companyId: string;
    readonly accountId: string;
    readonly period: string;
    readonly debit: string;
    readonly credit: string;
  },
): Promise<void> {
  await tx.execute(sql`
    INSERT INTO account_balance (tenant_id, company_id, account_id, period, debit, credit)
    VALUES (
      ${params.tenantId}::uuid,
      ${params.companyId}::uuid,
      ${params.accountId}::uuid,
      ${params.period},
      ${params.debit}::numeric(18,4),
      ${params.credit}::numeric(18,4)
    )
    ON CONFLICT (tenant_id, company_id, account_id, period)
    DO UPDATE SET
      debit = account_balance.debit + EXCLUDED.debit,
      credit = account_balance.credit + EXCLUDED.credit,
      updated_at = now()
  `);
}

export async function setPeriodLock(
  tx: LassTransaction,
  params: {
    readonly tenantId: string;
    readonly companyId: string;
    readonly lockDate: string;
    readonly createdBy: string;
    readonly remarks?: string;
  },
): Promise<{ id: string }> {
  const [inserted] = await tx
    .insert(periodLocks)
    .values({
      tenantId: params.tenantId,
      companyId: params.companyId,
      lockDate: params.lockDate,
      createdBy: params.createdBy,
      remarks: params.remarks ?? null,
    })
    .returning({ id: periodLocks.id });
  if (!inserted) throw new Error("Không thể tạo khóa kỳ kế toán.");
  return inserted;
}

export async function postGL(
  tx: LassTransaction,
  params: PostGlParams,
): Promise<ReadonlyArray<typeof glEntry.$inferSelect>> {
  await assertPeriodOpen(tx, params.companyId, params.postingDate);

  const [defaults] = await tx
    .select({ roundOffAccountId: companyDefaultAccounts.roundOffAccountId })
    .from(companyDefaultAccounts)
    .where(eq(companyDefaultAccounts.companyId, params.companyId))
    .limit(1);

  const normalized = prepareBalancedGlEntries(params.entries, {
    roundOffAccountId: defaults?.roundOffAccountId ?? null,
    companyCurrency: params.companyCurrency ?? "VND",
  });

  const period = params.postingDate.slice(0, 7);
  const insertedRows: Array<typeof glEntry.$inferSelect> = [];

  for (const entry of normalized) {
    const [row] = await tx
      .insert(glEntry)
      .values({
        tenantId: params.tenantId,
        companyId: params.companyId,
        postingDate: params.postingDate,
        accountId: entry.accountId,
        partyType: entry.partyType,
        partyId: entry.partyId,
        costCenterId: entry.costCenterId,
        dimensions: { ...entry.dimensions },
        debit: entry.debit,
        credit: entry.credit,
        debitInAccountCurrency: entry.debitInAccountCurrency,
        creditInAccountCurrency: entry.creditInAccountCurrency,
        accountCurrency: entry.accountCurrency,
        voucherType: params.voucherType,
        voucherId: params.voucherId,
        voucherLineId: entry.voucherLineId,
        against: entry.against,
        remarks: entry.remarks,
      })
      .returning();

    if (!row) throw new Error("Không thể ghi bút toán vào gl_entry.");
    insertedRows.push(row);

    await upsertAccountBalance(tx, {
      tenantId: params.tenantId,
      companyId: params.companyId,
      accountId: entry.accountId,
      period,
      debit: entry.debit,
      credit: entry.credit,
    });
  }

  return insertedRows;
}

export async function reverseGL(
  tx: LassTransaction,
  params: {
    readonly tenantId: string;
    readonly voucherType: string;
    readonly voucherId: string;
    readonly reversalDate?: string;
  },
): Promise<ReadonlyArray<typeof glEntry.$inferSelect>> {
  const originals = await tx
    .select({ entry: glEntry })
    .from(glEntry)
    .leftJoin(glEntryStatus, eq(glEntry.id, glEntryStatus.glEntryId))
    .where(
      and(
        eq(glEntry.voucherType, params.voucherType),
        eq(glEntry.voucherId, params.voucherId),
        isNull(glEntryStatus.glEntryId),
      ),
    );

  if (originals.length === 0) return [];

  const first = originals[0]?.entry;
  if (!first) return [];

  const revDate = params.reversalDate ?? first.postingDate;
  await assertPeriodOpen(tx, first.companyId, revDate);

  const period = revDate.slice(0, 7);
  const reversals: Array<typeof glEntry.$inferSelect> = [];

  for (const { entry: orig } of originals) {
    const [rev] = await tx
      .insert(glEntry)
      .values({
        tenantId: params.tenantId,
        companyId: orig.companyId,
        postingDate: revDate,
        accountId: orig.accountId,
        partyType: orig.partyType,
        partyId: orig.partyId,
        costCenterId: orig.costCenterId,
        dimensions: orig.dimensions,
        debit: orig.credit,
        credit: orig.debit,
        debitInAccountCurrency: orig.creditInAccountCurrency,
        creditInAccountCurrency: orig.debitInAccountCurrency,
        accountCurrency: orig.accountCurrency,
        voucherType: orig.voucherType,
        voucherId: orig.voucherId,
        voucherLineId: orig.voucherLineId,
        against: orig.against,
        remarks: `Bút toán đảo hủy: ${orig.remarks ?? orig.voucherType}`,
        reversesEntryId: orig.id,
      })
      .returning();

    if (!rev) throw new Error("Không thể ghi bút toán đảo vào gl_entry.");
    reversals.push(rev);

    // Mark BOTH original and reversal cancelled in side table (never UPDATE gl_entry!)
    await tx
      .insert(glEntryStatus)
      .values([
        { tenantId: params.tenantId, glEntryId: orig.id, isCancelled: true },
        { tenantId: params.tenantId, glEntryId: rev.id, isCancelled: true },
      ])
      .onConflictDoNothing();

    await upsertAccountBalance(tx, {
      tenantId: params.tenantId,
      companyId: orig.companyId,
      accountId: orig.accountId,
      period,
      debit: orig.credit,
      credit: orig.debit,
    });
  }

  return reversals;
}

export { accountBalance };
