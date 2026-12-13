import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { MoneyDecimal } from "@lass/core";
import { startTestPostgres, type TestPostgresHandle } from "@lass/testkit";
import {
  batches,
  bins,
  companies,
  createDb,
  getGeneralLedgerReport,
  getStockBalanceReport,
  getTrialBalanceReport,
  inTenantTransaction,
  issueBatchFefo,
  issueSerialNumbers,
  items,
  migrateDatabase,
  postStockDocument,
  runAutoReorderCheck,
  seedStandardCoa,
  serialNumbers,
  stockLedgerEntry,
  tenants,
  warehouses,
} from "../index.js";

describe("Stock Ledger, Concurrency Lock, Backdated Repost (T-STK-3), Perpetual GL, FEFO, Serial, Reorder (M6-T01..M6-T10)", () => {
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

  async function setupStockWorld() {
    const db = createDb(pg.appPool);
    const tenantId = randomUUID();
    const companyId = randomUUID();

    return inTenantTransaction(db, tenantId, async (tx) => {
      await tx.insert(tenants).values({
        id: tenantId,
        slug: `stk-${tenantId.slice(0, 8)}`,
        name: "Stock Tenant",
      });
      await tx.insert(companies).values({
        id: companyId,
        tenantId,
        code: "LVN",
        name: "Lass VN",
        abbr: "LVN",
      });
      await seedStandardCoa(tx, tenantId, companyId);

      const [whMain] = await tx
        .insert(warehouses)
        .values({ tenantId, companyId, code: "WH-MAIN", name: "Kho chính", path: "WH_MAIN" })
        .returning();
      const [whBranch] = await tx
        .insert(warehouses)
        .values({ tenantId, companyId, code: "WH-BR", name: "Kho chi nhánh", path: "WH_BR" })
        .returning();
      const [item] = await tx
        .insert(items)
        .values({
          tenantId,
          itemCode: "ITM-MA",
          itemName: "Thép cuộn",
          valuationMethod: "MOVING_AVERAGE",
          reorderLevel: "10.0000",
          reorderQty: "50.0000",
        })
        .returning();

      if (!whMain || !whBranch || !item) throw new Error("Setup failed");
      return {
        db,
        tenantId,
        companyId,
        whMainId: whMain.id,
        whBranchId: whBranch.id,
        itemId: item.id,
      };
    });
  }

  it("M6-T03: 2 concurrent stock issues with advisory lock never cause negative stock", async () => {
    const { db, tenantId, companyId, whMainId, itemId } = await setupStockWorld();

    await inTenantTransaction(db, tenantId, (tx) =>
      postStockDocument(tx, {
        tenantId,
        companyId,
        entryType: "PURCHASE_RECEIPT",
        postingDatetime: "2026-06-01T08:00:00Z",
        itemId,
        targetWarehouseId: whMainId,
        qty: "10",
        incomingRate: "100",
      }),
    );

    const results = await Promise.allSettled([
      inTenantTransaction(db, tenantId, (tx) =>
        postStockDocument(tx, {
          tenantId,
          companyId,
          entryType: "DELIVERY_NOTE",
          postingDatetime: "2026-06-02T08:00:00Z",
          itemId,
          sourceWarehouseId: whMainId,
          qty: "7",
        }),
      ),
      inTenantTransaction(db, tenantId, (tx) =>
        postStockDocument(tx, {
          tenantId,
          companyId,
          entryType: "DELIVERY_NOTE",
          postingDatetime: "2026-06-02T08:00:01Z",
          itemId,
          sourceWarehouseId: whMainId,
          qty: "7",
        }),
      ),
    ]);

    const fulfilled = results.filter((r) => r.status === "fulfilled");
    const rejected = results.filter((r) => r.status === "rejected");
    expect(fulfilled).toHaveLength(1);
    expect(rejected).toHaveLength(1);

    const bal = await inTenantTransaction(db, tenantId, (tx) =>
      getStockBalanceReport(tx, companyId),
    );
    expect(bal[0]?.actualQty).toBe("3.0000");
  });

  it("M6-T04 (T-STK-3): backdated receipt reposts COGS +50 via GL adjustment and keeps SLE immutable", async () => {
    const { db, tenantId, companyId, whMainId, itemId } = await setupStockWorld();

    // Day 1: Purchase Receipt 10@100
    await inTenantTransaction(db, tenantId, (tx) =>
      postStockDocument(tx, {
        tenantId,
        companyId,
        entryType: "PURCHASE_RECEIPT",
        postingDatetime: "2026-06-01T08:00:00Z",
        itemId,
        targetWarehouseId: whMainId,
        qty: "10",
        incomingRate: "100",
      }),
    );

    // Day 3: Delivery Note out 5 -> initially cost 500
    await inTenantTransaction(db, tenantId, (tx) =>
      postStockDocument(tx, {
        tenantId,
        companyId,
        entryType: "DELIVERY_NOTE",
        postingDatetime: "2026-06-03T08:00:00Z",
        itemId,
        sourceWarehouseId: whMainId,
        qty: "5",
      }),
    );

    // Backdated Day 2: Purchase Receipt 10@120 -> reposts Day 3 cost to 550 (+50 GL COGS adjustment!)
    const repostRes = await inTenantTransaction(db, tenantId, (tx) =>
      postStockDocument(tx, {
        tenantId,
        companyId,
        entryType: "PURCHASE_RECEIPT",
        postingDatetime: "2026-06-02T08:00:00Z",
        itemId,
        targetWarehouseId: whMainId,
        qty: "10",
        incomingRate: "120",
      }),
    );

    expect(repostRes.stockResult.cogsAdjustmentTotal).toBe("50.0000");

    await inTenantTransaction(db, tenantId, async (tx) => {
      const bal = await getStockBalanceReport(tx, companyId);
      expect(bal[0]?.actualQty).toBe("15.0000");
      expect(bal[0]?.stockValue).toBe("1650.0000");
      expect(bal[0]?.valuationRate).toBe("110.0000");

      const gl = await getGeneralLedgerReport(tx, { companyId });
      const totalCogs = gl
        .filter((r) => r.accountCode === "632")
        .reduce((acc, r) => acc.plus(r.debit).minus(r.credit), new MoneyDecimal(0));
      expect(totalCogs.toFixed(4)).toBe("550.0000");

      const tb = await getTrialBalanceReport(tx, { companyId });
      expect(tb.isBalanced).toBe(true);
    });

    // Immutability trigger blocks UPDATE/DELETE on stock_ledger_entry
    await expect(
      inTenantTransaction(db, tenantId, (tx) =>
        tx
          .update(stockLedgerEntry)
          .set({ actualQty: "999" })
          .where(eq(stockLedgerEntry.itemId, itemId)),
      ),
    ).rejects.toThrow(/append-only/i);
  });

  it("M6-T05, M6-T07, M6-T08, M6-T09: Transfer value conservation, FEFO batch, unique Serial, Reconciliation & idempotent Reorder MR", async () => {
    const { db, tenantId, companyId, whMainId, whBranchId, itemId } = await setupStockWorld();

    await inTenantTransaction(db, tenantId, async (tx) => {
      await postStockDocument(tx, {
        tenantId,
        companyId,
        entryType: "RECEIPT",
        postingDatetime: "2026-06-01T08:00:00Z",
        itemId,
        targetWarehouseId: whMainId,
        qty: "10",
        incomingRate: "100",
      });

      // Transfer 4 from MAIN -> BRANCH preserves total stock value (600 + 400 = 1000)
      await postStockDocument(tx, {
        tenantId,
        companyId,
        entryType: "TRANSFER",
        postingDatetime: "2026-06-02T08:00:00Z",
        itemId,
        sourceWarehouseId: whMainId,
        targetWarehouseId: whBranchId,
        qty: "4",
      });

      const allBins = await tx.select().from(bins);
      const totalVal = allBins.reduce((s, b) => s.plus(b.stockValue), new MoneyDecimal(0));
      expect(totalVal.toFixed(4)).toBe("1000.0000");

      // Reconciliation on whMain -> set exact physical count to 5
      await postStockDocument(tx, {
        tenantId,
        companyId,
        entryType: "RECONCILIATION",
        postingDatetime: "2026-06-03T08:00:00Z",
        itemId,
        targetWarehouseId: whMainId,
        qty: "5",
      });

      // Reorder MR (qty 5 < reorderLevel 10) -> runs twice idempotently, creates 1 MR per bin
      const firstRun = await runAutoReorderCheck(tx, {
        tenantId,
        companyId,
        dateKey: "2026-06-03",
      });
      const secondRun = await runAutoReorderCheck(tx, {
        tenantId,
        companyId,
        dateKey: "2026-06-03",
      });
      expect(firstRun).toBe(2); // whMain(5) & whBranch(4) both < 10
      expect(secondRun).toBe(0);

      // FEFO Batch: B-EARLY expires 2026-07-01, B-LATE expires 2026-12-01 -> issue 7 takes 5 from B-EARLY + 2 from B-LATE
      await tx.insert(batches).values([
        {
          tenantId,
          itemId,
          warehouseId: whMainId,
          batchNo: "B-LATE",
          expiryDate: "2026-12-01",
          qty: "10",
        },
        {
          tenantId,
          itemId,
          warehouseId: whMainId,
          batchNo: "B-EARLY",
          expiryDate: "2026-07-01",
          qty: "5",
        },
      ]);
      const fefo = await issueBatchFefo(tx, { itemId, warehouseId: whMainId, qty: "7" });
      expect(fefo.map((f) => [f.batchNo, f.qty])).toEqual([
        ["B-EARLY", "5.0000"],
        ["B-LATE", "2.0000"],
      ]);

      // Serial numbers: cannot issue same serial twice
      await tx.insert(serialNumbers).values({
        tenantId,
        itemId,
        warehouseId: whMainId,
        serialNo: "SN-0001",
        status: "IN_STOCK",
      });
      await issueSerialNumbers(tx, { itemId, warehouseId: whMainId, serialNos: ["SN-0001"] });
    });

    await expect(
      inTenantTransaction(db, tenantId, (tx) =>
        issueSerialNumbers(tx, { itemId, warehouseId: whMainId, serialNos: ["SN-0001"] }),
      ),
    ).rejects.toThrow(/Serial/i);
  });
});
