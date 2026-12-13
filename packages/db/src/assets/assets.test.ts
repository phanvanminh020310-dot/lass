import { randomUUID } from "node:crypto";
import { eq } from "drizzle-orm";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { startTestPostgres, type TestPostgresHandle } from "@lass/testkit";
import {
  assetDepreciationSchedules,
  assetMovements,
  assets,
  capitalizeAssetRepair,
  companies,
  createAndSubmitAssetHandover,
  createAsset,
  createDb,
  disposeAsset,
  getTrialBalanceReport,
  inTenantTransaction,
  migrateDatabase,
  postDueDepreciations,
  recordAssetStocktake,
  seedStandardCoa,
  sites,
  submitAsset,
  tenants,
} from "../index.js";

describe("M8 Assets: Lifecycle, Idempotent Depreciation Job, Capitalized Repair, Handover/Movement Immutability, Disposal Gain/Loss", () => {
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

  it("runs complete asset lifecycle: submit -> idempotent depreciation -> handover -> repair capitalization -> disposal gain/loss", async () => {
    const db = createDb(pg.appPool);
    const tenantId = randomUUID();
    const companyId = randomUUID();
    const siteA = randomUUID();
    const siteB = randomUUID();
    const actorId = randomUUID();

    await inTenantTransaction(db, tenantId, async (tx) => {
      await tx.insert(tenants).values({ id: tenantId, slug: "ast-t1", name: "Asset Tenant" });
      await tx.insert(companies).values({
        id: companyId,
        tenantId,
        code: "LVN",
        name: "Lass VN",
        abbr: "LVN",
      });
      await tx.insert(sites).values([
        { id: siteA, tenantId, companyId, code: "HN", name: "Hà Nội" },
        { id: siteB, tenantId, companyId, code: "HCM", name: "TP.HCM" },
      ]);
      await seedStandardCoa(tx, tenantId, companyId);
    });

    // 1. Create & Submit Asset (T-DEP-1: 12,000,000, salvage 1,200,000, 36 months -> 300,000/month)
    const asset = await inTenantTransaction(db, tenantId, async (tx) => {
      const draft = await createAsset(tx, {
        tenantId,
        companyId,
        siteId: siteA,
        ownerId: actorId,
        assetName: "Máy chủ Dell R750",
        custodian: "Nguyễn Văn A",
        grossPurchaseAmount: "12000000.00",
        salvageValue: "1200000.00",
        usefulLifeMonths: 36,
        availableForUseDate: "2026-01-01",
      });
      return submitAsset(tx, { tenantId, assetId: draft.id });
    });

    expect(asset.status).toBe("in_use");

    // 2. Idempotent depreciation job: run TWICE as of 2026-02-01 -> posts 1 period (300,000), 2nd run posts 0!
    await inTenantTransaction(db, tenantId, async (tx) => {
      const run1 = await postDueDepreciations(tx, { tenantId, companyId, asOfDate: "2026-02-01" });
      const run2 = await postDueDepreciations(tx, { tenantId, companyId, asOfDate: "2026-02-01" });
      expect(run1).toBe(1);
      expect(run2).toBe(0);

      const [refreshed] = await tx.select().from(assets).where(eq(assets.id, asset.id));
      expect(refreshed?.accumulatedDepreciation).toBe("300000.0000");
      expect(refreshed?.netBookValue).toBe("11700000.0000");
    });

    // 3. Handover (M8-T08) -> moves asset from Site A to Site B + creates immutable asset_movements
    await inTenantTransaction(db, tenantId, async (tx) => {
      const ho = await createAndSubmitAssetHandover(tx, {
        tenantId,
        companyId,
        handoverDate: "2026-02-15",
        fromCustodian: "Nguyễn Văn A",
        toCustodian: "Trần Thị B",
        toSiteId: siteB,
        signedBy: "Trần Thị B",
        items: [{ assetId: asset.id, conditionNote: "Hoạt động tốt" }],
      });
      expect(ho.movementCount).toBe(1);

      const [moved] = await tx.select().from(assets).where(eq(assets.id, asset.id));
      expect(moved?.siteId).toBe(siteB);
      expect(moved?.custodian).toBe("Trần Thị B");

      await recordAssetStocktake(tx, {
        tenantId,
        assetId: asset.id,
        siteId: siteB,
        countedStatus: "FOUND",
        countedBy: actorId,
      });
    });

    // Movement ledger is immutable (UPDATE blocked by DB trigger)
    await expect(
      inTenantTransaction(db, tenantId, (tx) =>
        tx
          .update(assetMovements)
          .set({ toCustodian: "Tampered" })
          .where(eq(assetMovements.assetId, asset.id)),
      ),
    ).rejects.toThrow(/bất biến/i);

    // 4. Capitalized repair (+350,000) increases cost to 12,350,000 and recalculates 35 pending rows (+10,000/month -> 310,000)
    await inTenantTransaction(db, tenantId, async (tx) => {
      const repaired = await capitalizeAssetRepair(tx, {
        tenantId,
        assetId: asset.id,
        repairDate: "2026-02-20",
        repairCost: "350000.00",
        description: "Nâng cấp RAM 128GB",
      });
      expect(repaired.grossPurchaseAmount).toBe("12350000.0000");
      expect(repaired.netBookValue).toBe("12050000.0000");

      const pending = await tx
        .select()
        .from(assetDepreciationSchedules)
        .where(eq(assetDepreciationSchedules.assetId, asset.id));
      const p2 = pending.find((p) => p.periodIdx === 2);
      expect(p2?.depreciationAmount).toBe("310000.0000");
    });

    // 5. Dispose asset for 12,500,000 when NBV = 12,050,000 -> Gain = +450,000, TB balanced!
    await inTenantTransaction(db, tenantId, async (tx) => {
      const disp = await disposeAsset(tx, {
        tenantId,
        assetId: asset.id,
        disposalDate: "2026-02-28",
        saleAmount: "12500000.00",
      });
      expect(disp.asset.status).toBe("disposed");
      expect(disp.gainLoss).toBe("450000.0000");

      const tb = await getTrialBalanceReport(tx, { companyId });
      expect(tb.isBalanced).toBe(true);
    });
  });
});
