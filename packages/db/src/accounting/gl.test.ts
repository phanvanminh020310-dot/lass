import { randomUUID } from "node:crypto";
import { eq, sql } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { DOCSTATUS, DomainError, MoneyDecimal } from "@lass/core";
import { startTestPostgres, type TestPostgresHandle } from "@lass/testkit";
import {
  accountBalance,
  cancelJournalEntry,
  companies,
  createAccount,
  createAccountingDimension,
  createCostCenter,
  createDb,
  createJournalEntry,
  deleteAccount,
  getGeneralLedgerReport,
  getTrialBalanceReport,
  glEntry,
  inTenantTransaction,
  listAccountsTree,
  migrateDatabase,
  moveAccountSubtree,
  postGL,
  reverseGL,
  seedStandardCoa,
  setPeriodLock,
  submitJournalEntry,
  tenants,
} from "../index.js";

describe("Accounting Foundation: COA ltree, GL immutability/balance/partition, Round Off, Period Lock, JE, Dimensions, Reports (M3-T02..M3-T08)", () => {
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

  async function setupCompany() {
    const db = createDb(pg.appPool);
    const tenantId = randomUUID();
    const companyId = randomUUID();
    const actorId = randomUUID();

    const coa = await inTenantTransaction(db, tenantId, async (tx) => {
      await tx.insert(tenants).values({
        id: tenantId,
        slug: `acc-${tenantId.slice(0, 8)}`,
        name: "Accounting Tenant",
      });
      await tx.insert(companies).values({
        id: companyId,
        tenantId,
        code: "LVN",
        name: "Lass Vietnam",
        abbr: "LVN",
      });
      return seedStandardCoa(tx, tenantId, companyId);
    });

    return { db, tenantId, companyId, actorId, coa };
  }

  it("M3-T02: maintains ltree hierarchy on subtree move and blocks deleting account with GL entries", async () => {
    const { db, tenantId, companyId, coa } = await setupCompany();
    const rootAssetsId = coa["1"];
    const rootExpensesId = coa["6"];
    if (!rootAssetsId || !rootExpensesId) throw new Error("Missing COA roots");

    const { branchId, leafId } = await inTenantTransaction(db, tenantId, async (tx) => {
      const branch = await createAccount(tx, {
        tenantId,
        companyId,
        code: "199",
        name: "Nhánh tạm",
        rootType: "Asset",
        isGroup: true,
        parentId: rootAssetsId,
      });
      const leaf = await createAccount(tx, {
        tenantId,
        companyId,
        code: "1991",
        name: "Tài khoản con tạm",
        rootType: "Asset",
        isGroup: false,
        parentId: branch.id,
      });
      return { branchId: branch.id, leafId: leaf.id };
    });

    // Move branch 199 under root 6 -> leaf 1991 path MUST update to 6.199.1991
    await inTenantTransaction(db, tenantId, async (tx) => {
      await moveAccountSubtree(tx, {
        accountId: branchId,
        newParentId: rootExpensesId,
        companyId,
      });
      const tree = await listAccountsTree(tx, companyId);
      const movedLeaf = tree.find((a) => a.id === leafId);
      expect(movedLeaf?.path).toBe("6.199.1991");
    });

    // Post GL to leafId -> deleting leafId MUST fail with LINKED_DOCUMENTS
    const cashId = coa["111"];
    if (!cashId) throw new Error("Missing 111");
    await inTenantTransaction(db, tenantId, async (tx) => {
      await postGL(tx, {
        tenantId,
        companyId,
        postingDate: "2026-03-01",
        voucherType: "Journal Entry",
        voucherId: randomUUID(),
        entries: [
          { accountId: leafId, debit: "500.00" },
          { accountId: cashId, credit: "500.00" },
        ],
      });
    });

    await expect(
      inTenantTransaction(db, tenantId, (tx) => deleteAccount(tx, leafId)),
    ).rejects.toSatisfy(
      (err: unknown) => err instanceof DomainError && err.code === "LINKED_DOCUMENTS",
    );
  });

  it("M3-T03 & M3-T04: enforces deferred ΣDr=ΣCr trigger, UPDATE/DELETE immutability, 0.01 Round Off, 0.02 UNBALANCED, and reversal net 0", async () => {
    const { db, tenantId, companyId, coa } = await setupCompany();
    const cashId = coa["111"];
    const revId = coa["511"];
    const roundOffId = coa["8119"];
    if (!cashId || !revId || !roundOffId) throw new Error("Missing COA accounts");

    // 1. Raw unbalanced INSERT fails at COMMIT via deferred constraint trigger
    await expect(
      inTenantTransaction(db, tenantId, async (tx) => {
        await tx.insert(glEntry).values({
          tenantId,
          companyId,
          postingDate: "2026-04-01",
          accountId: cashId,
          debit: "100.0000",
          credit: "0.0000",
          debitInAccountCurrency: "100.0000",
          creditInAccountCurrency: "0.0000",
          voucherType: "RawTest",
          voucherId: randomUUID(),
        });
      }),
    ).rejects.toThrow(/UNBALANCED/i);

    // 2. postGL with 0.01 difference auto-posts to Round Off account
    const voucherId = randomUUID();
    const posted = await inTenantTransaction(db, tenantId, (tx) =>
      postGL(tx, {
        tenantId,
        companyId,
        postingDate: "2026-04-02",
        voucherType: "Sales Invoice",
        voucherId,
        entries: [
          { accountId: cashId, debit: "100.01" },
          { accountId: revId, credit: "100.00" },
        ],
      }),
    );
    expect(posted).toHaveLength(3);
    expect(posted[2]?.accountId).toBe(roundOffId);
    expect(posted[2]?.credit).toBe("0.0100");

    // 3. postGL with 0.02 difference rejects with UNBALANCED
    await expect(
      inTenantTransaction(db, tenantId, (tx) =>
        postGL(tx, {
          tenantId,
          companyId,
          postingDate: "2026-04-02",
          voucherType: "Sales Invoice",
          voucherId: randomUUID(),
          entries: [
            { accountId: cashId, debit: "100.02" },
            { accountId: revId, credit: "100.00" },
          ],
        }),
      ),
    ).rejects.toSatisfy((err: unknown) => err instanceof DomainError && err.code === "UNBALANCED");

    // 4. UPDATE and DELETE on gl_entry are blocked by immutability trigger
    const entryId = posted[0]?.id;
    if (!entryId) throw new Error("Expected posted entry");
    await expect(
      inTenantTransaction(db, tenantId, (tx) =>
        tx.update(glEntry).set({ remarks: "tampered" }).where(eq(glEntry.id, entryId)),
      ),
    ).rejects.toThrow(/append-only/i);
    await expect(
      inTenantTransaction(db, tenantId, (tx) => tx.delete(glEntry).where(eq(glEntry.id, entryId))),
    ).rejects.toThrow(/append-only/i);

    // 5. reverseGL cancels without modifying original rows and nets account_balance to 0
    await inTenantTransaction(db, tenantId, (tx) =>
      reverseGL(tx, { tenantId, voucherType: "Sales Invoice", voucherId }),
    );

    const tb = await inTenantTransaction(db, tenantId, (tx) =>
      getTrialBalanceReport(tx, { companyId }),
    );
    expect(tb.isBalanced).toBe(true);
    for (const line of tb.rows) {
      expect(new MoneyDecimal(line.netBalance).eq(0)).toBe(true);
    }
  });

  it("M3-T05..M3-T08: Period lock, Journal Entry lifecycle, Cost Center & Dimension filtering, and TB/GL reconciliation", async () => {
    const { db, tenantId, companyId, actorId, coa } = await setupCompany();
    const cashId = coa["111"];
    const expId = coa["642"];
    if (!cashId || !expId) throw new Error("Missing accounts");

    // Lock period through 2026-01-31
    await inTenantTransaction(db, tenantId, async (tx) => {
      await setPeriodLock(tx, {
        tenantId,
        companyId,
        lockDate: "2026-01-31",
        createdBy: actorId,
        remarks: "Khóa sổ tháng 1",
      });
      await createAccountingDimension(tx, {
        tenantId,
        fieldname: "project",
        label: "Dự án",
        sourceDoctype: "Project",
      });
    });

    const cc = await inTenantTransaction(db, tenantId, (tx) =>
      createCostCenter(tx, {
        tenantId,
        companyId,
        code: "CC-OPS",
        name: "Khối Vận hành",
      }),
    );

    // JE in locked period -> PERIOD_CLOSED on submit
    const lockedJe = await inTenantTransaction(db, tenantId, (tx) =>
      createJournalEntry(tx, {
        tenantId,
        companyId,
        ownerId: actorId,
        postingDate: "2026-01-15",
        title: "JE trong kỳ đã khóa",
        lines: [
          { accountId: expId, debit: "1000.00", costCenterId: cc.id },
          { accountId: cashId, credit: "1000.00", costCenterId: cc.id },
        ],
      }),
    );

    await expect(
      inTenantTransaction(db, tenantId, (tx) =>
        submitJournalEntry(tx, { tenantId, journalEntryId: lockedJe.id, actorId }),
      ),
    ).rejects.toSatisfy(
      (err: unknown) => err instanceof DomainError && err.code === "PERIOD_CLOSED",
    );

    // JE in open period with Cost Center & Project dimension
    const je = await inTenantTransaction(db, tenantId, (tx) =>
      createJournalEntry(tx, {
        tenantId,
        companyId,
        ownerId: actorId,
        postingDate: "2026-05-10",
        title: "Chi phí văn phòng tháng 5",
        lines: [
          {
            accountId: expId,
            debit: "5500000.00",
            costCenterId: cc.id,
            dimensions: { project: "PRJ-ALPHA" },
          },
          {
            accountId: cashId,
            credit: "5500000.00",
            costCenterId: cc.id,
            dimensions: { project: "PRJ-ALPHA" },
          },
        ],
      }),
    );

    const submitted = await inTenantTransaction(db, tenantId, (tx) =>
      submitJournalEntry(tx, { tenantId, journalEntryId: je.id, actorId }),
    );
    expect(submitted.docstatus).toBe(DOCSTATUS.SUBMITTED);

    // Filter GL by dimension & cost center, reconcile projection === GL sum
    await inTenantTransaction(db, tenantId, async (tx) => {
      const glByDim = await getGeneralLedgerReport(tx, {
        companyId,
        costCenterId: cc.id,
        dimensionKey: "project",
        dimensionValue: "PRJ-ALPHA",
      });
      expect(glByDim).toHaveLength(2);

      const tb = await getTrialBalanceReport(tx, { companyId });
      expect(tb.isBalanced).toBe(true);
      expect(tb.totalDebit).toBe("5500000.0000");
      expect(tb.totalCredit).toBe("5500000.0000");

      // Direct reconciliation: SUM(account_balance) === SUM(gl_entry)
      const glAgg = await tx.execute<{ dr: string; cr: string }>(
        sql`SELECT COALESCE(SUM(debit),0)::text AS dr, COALESCE(SUM(credit),0)::text AS cr FROM gl_entry WHERE company_id = ${companyId}::uuid`,
      );
      const balAgg = await tx
        .select({
          dr: sql<string>`COALESCE(SUM(${accountBalance.debit}), 0)::text`,
          cr: sql<string>`COALESCE(SUM(${accountBalance.credit}), 0)::text`,
        })
        .from(accountBalance)
        .where(eq(accountBalance.companyId, companyId));

      expect(new MoneyDecimal(balAgg[0]?.dr ?? "0").eq(glAgg.rows[0]?.dr ?? "0")).toBe(true);
      expect(new MoneyDecimal(balAgg[0]?.cr ?? "0").eq(glAgg.rows[0]?.cr ?? "0")).toBe(true);
    });

    // Cancel JE -> reverses GL
    const cancelled = await inTenantTransaction(db, tenantId, (tx) =>
      cancelJournalEntry(tx, { tenantId, journalEntryId: je.id, actorId }),
    );
    expect(cancelled.docstatus).toBe(DOCSTATUS.CANCELLED);

    const activeGlAfterCancel = await inTenantTransaction(db, tenantId, (tx) =>
      getGeneralLedgerReport(tx, { companyId }),
    );
    expect(activeGlAfterCancel).toHaveLength(0);
  });
});
