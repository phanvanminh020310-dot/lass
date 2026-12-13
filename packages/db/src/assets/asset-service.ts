import { and, asc, eq, lte, sql } from "drizzle-orm";
import {
  DOCSTATUS,
  DomainError,
  generateDepreciationSchedule,
  MoneyDecimal,
  toDecimalString,
  type DepreciationMethod,
  type GlEntryInput,
} from "@lass/core";
import type { LassTransaction } from "../client.js";
import { postGL } from "../accounting/gl-service.js";
import { allocateSeriesName } from "../kernel/naming.js";
import { accounts, companyDefaultAccounts } from "../schema/accounting.js";
import { assetDepreciationSchedules, assetRepairs, assets } from "../schema/assets.js";

export async function createAsset(
  tx: LassTransaction,
  params: {
    readonly tenantId: string;
    readonly companyId: string;
    readonly siteId?: string | null;
    readonly ownerId: string;
    readonly assetName: string;
    readonly custodian?: string;
    readonly grossPurchaseAmount: string;
    readonly salvageValue?: string;
    readonly usefulLifeMonths: number;
    readonly depreciationMethod?: DepreciationMethod;
    readonly availableForUseDate: string;
  },
): Promise<typeof assets.$inferSelect> {
  const name = await allocateSeriesName(tx, params.tenantId, "AST-{YYYY}-{#####}", {
    date: new Date(`${params.availableForUseDate}T00:00:00Z`),
  });

  const cost = toDecimalString(params.grossPurchaseAmount, 4);
  const salvage = toDecimalString(params.salvageValue ?? "0", 4);

  const [created] = await tx
    .insert(assets)
    .values({
      tenantId: params.tenantId,
      companyId: params.companyId,
      siteId: params.siteId ?? null,
      name,
      assetName: params.assetName,
      status: "draft",
      docstatus: DOCSTATUS.DRAFT,
      ownerId: params.ownerId,
      custodian: params.custodian ?? "",
      grossPurchaseAmount: cost,
      salvageValue: salvage,
      accumulatedDepreciation: "0.0000",
      netBookValue: cost,
      usefulLifeMonths: params.usefulLifeMonths,
      depreciationMethod: params.depreciationMethod ?? "STRAIGHT_LINE",
      availableForUseDate: params.availableForUseDate,
    })
    .returning();
  if (!created) throw new Error("Không thể tạo tài sản.");
  return created;
}

export async function submitAsset(
  tx: LassTransaction,
  params: { readonly tenantId: string; readonly assetId: string },
): Promise<typeof assets.$inferSelect> {
  const [asset] = await tx.select().from(assets).where(eq(assets.id, params.assetId)).limit(1);
  if (!asset) throw new DomainError("NOT_FOUND", "Không tìm thấy tài sản.");
  if (asset.docstatus !== DOCSTATUS.DRAFT) {
    throw new DomainError("DOCSTATUS_INVALID", "Chỉ có thể ghi sổ tài sản ở trạng thái Nháp.");
  }

  const coaRows = await tx.select().from(accounts).where(eq(accounts.companyId, asset.companyId));
  const fixedAssetAcc = coaRows.find((a) => a.code === "211")?.id;
  const payableAcc = coaRows.find((a) => a.code === "331")?.id;
  if (!fixedAssetAcc || !payableAcc) {
    throw new DomainError(
      "VALIDATION",
      "Thiếu tài khoản TSCĐ (211) hoặc Phải trả (331) trong COA.",
    );
  }

  await postGL(tx, {
    tenantId: params.tenantId,
    companyId: asset.companyId,
    postingDate: asset.availableForUseDate,
    voucherType: "Asset",
    voucherId: asset.id,
    entries: [
      {
        accountId: fixedAssetAcc,
        debit: asset.grossPurchaseAmount,
        remarks: `Ghi nhận ${asset.name}`,
      },
      {
        accountId: payableAcc,
        credit: asset.grossPurchaseAmount,
        remarks: `Ghi nhận ${asset.name}`,
      },
    ],
  });

  const schedule = generateDepreciationSchedule({
    cost: asset.grossPurchaseAmount,
    salvage: asset.salvageValue,
    usefulLifePeriods: asset.usefulLifeMonths,
    startDate: asset.availableForUseDate,
    method: asset.depreciationMethod as DepreciationMethod,
    precision: 2,
  });

  for (const row of schedule) {
    await tx.insert(assetDepreciationSchedules).values({
      tenantId: params.tenantId,
      assetId: asset.id,
      periodIdx: row.periodIdx,
      scheduleDate: row.scheduleDate,
      depreciationAmount: row.depreciationAmount,
      accumulatedDepreciation: row.accumulatedDepreciation,
      netBookValue: row.netBookValue,
      status: "pending",
    });
  }

  const [updated] = await tx
    .update(assets)
    .set({ docstatus: DOCSTATUS.SUBMITTED, status: "in_use", updatedAt: new Date() })
    .where(eq(assets.id, asset.id))
    .returning();
  if (!updated) throw new Error("Không thể cập nhật trạng thái tài sản.");
  return updated;
}

export async function postDueDepreciations(
  tx: LassTransaction,
  params: { readonly tenantId: string; readonly companyId: string; readonly asOfDate: string },
): Promise<number> {
  const [defaults] = await tx
    .select()
    .from(companyDefaultAccounts)
    .where(eq(companyDefaultAccounts.companyId, params.companyId))
    .limit(1);
  if (!defaults?.depreciationExpenseAccountId || !defaults?.accumulatedDepreciationAccountId) {
    throw new DomainError("VALIDATION", "Thiếu tài khoản khấu hao (6424 / 214) trong COA.");
  }

  const dueRows = await tx
    .select({ row: assetDepreciationSchedules, asset: assets })
    .from(assetDepreciationSchedules)
    .innerJoin(assets, eq(assetDepreciationSchedules.assetId, assets.id))
    .where(
      and(
        eq(assets.companyId, params.companyId),
        eq(assets.status, "in_use"),
        eq(assetDepreciationSchedules.status, "pending"),
        lte(assetDepreciationSchedules.scheduleDate, params.asOfDate),
      ),
    )
    .orderBy(
      asc(assetDepreciationSchedules.scheduleDate),
      asc(assetDepreciationSchedules.periodIdx),
    );

  let postedCount = 0;

  for (const { row, asset } of dueRows) {
    // Idempotent atomic claim: UPDATE ... WHERE status = 'pending' RETURNING id
    const claimed = await tx
      .update(assetDepreciationSchedules)
      .set({ status: "posted", postedAt: new Date() })
      .where(
        and(
          eq(assetDepreciationSchedules.id, row.id),
          eq(assetDepreciationSchedules.status, "pending"),
        ),
      )
      .returning({ id: assetDepreciationSchedules.id });

    if (claimed.length === 0) continue;

    if (new MoneyDecimal(row.depreciationAmount).gt(0)) {
      await postGL(tx, {
        tenantId: params.tenantId,
        companyId: asset.companyId,
        postingDate: row.scheduleDate,
        voucherType: "Asset Depreciation",
        voucherId: row.id,
        entries: [
          {
            accountId: defaults.depreciationExpenseAccountId,
            debit: row.depreciationAmount,
            remarks: `Khấu hao kỳ ${row.periodIdx} - ${asset.name}`,
          },
          {
            accountId: defaults.accumulatedDepreciationAccountId,
            credit: row.depreciationAmount,
            remarks: `Khấu hao kỳ ${row.periodIdx} - ${asset.name}`,
          },
        ],
      });
    }

    await tx
      .update(assets)
      .set({
        accumulatedDepreciation: sql`${assets.accumulatedDepreciation} + ${row.depreciationAmount}::numeric(18,4)`,
        netBookValue: sql`${assets.netBookValue} - ${row.depreciationAmount}::numeric(18,4)`,
        updatedAt: new Date(),
      })
      .where(eq(assets.id, asset.id));

    postedCount += 1;
  }

  return postedCount;
}

export async function capitalizeAssetRepair(
  tx: LassTransaction,
  params: {
    readonly tenantId: string;
    readonly assetId: string;
    readonly repairDate: string;
    readonly repairCost: string;
    readonly description: string;
  },
): Promise<typeof assets.$inferSelect> {
  const [asset] = await tx.select().from(assets).where(eq(assets.id, params.assetId)).limit(1);
  if (!asset || asset.status !== "in_use") {
    throw new DomainError("DOCSTATUS_INVALID", "Chỉ có thể sửa chữa vốn hóa tài sản đang sử dụng.");
  }

  await tx.insert(assetRepairs).values({
    tenantId: params.tenantId,
    assetId: asset.id,
    repairDate: params.repairDate,
    repairCost: toDecimalString(params.repairCost, 4),
    capitalize: true,
    description: params.description,
  });

  const coaRows = await tx.select().from(accounts).where(eq(accounts.companyId, asset.companyId));
  const fixedAssetAcc = coaRows.find((a) => a.code === "211")?.id;
  const payableAcc = coaRows.find((a) => a.code === "331")?.id;
  if (!fixedAssetAcc || !payableAcc) throw new DomainError("VALIDATION", "Thiếu TK 211/331.");

  await postGL(tx, {
    tenantId: params.tenantId,
    companyId: asset.companyId,
    postingDate: params.repairDate,
    voucherType: "Asset Repair",
    voucherId: asset.id,
    entries: [
      {
        accountId: fixedAssetAcc,
        debit: params.repairCost,
        remarks: `Vốn hóa sửa chữa ${asset.name}`,
      },
      {
        accountId: payableAcc,
        credit: params.repairCost,
        remarks: `Vốn hóa sửa chữa ${asset.name}`,
      },
    ],
  });

  const newCost = new MoneyDecimal(asset.grossPurchaseAmount).plus(params.repairCost);
  const newNbv = new MoneyDecimal(asset.netBookValue).plus(params.repairCost);

  const pendingRows = await tx
    .select()
    .from(assetDepreciationSchedules)
    .where(
      and(
        eq(assetDepreciationSchedules.assetId, asset.id),
        eq(assetDepreciationSchedules.status, "pending"),
      ),
    )
    .orderBy(asc(assetDepreciationSchedules.periodIdx));

  if (pendingRows.length > 0) {
    const recalculated = generateDepreciationSchedule({
      cost: toDecimalString(newNbv, 2),
      salvage: asset.salvageValue,
      usefulLifePeriods: pendingRows.length,
      startDate: params.repairDate,
      method: asset.depreciationMethod as DepreciationMethod,
      precision: 2,
    });

    let runningAcc = new MoneyDecimal(asset.accumulatedDepreciation);
    for (let i = 0; i < pendingRows.length; i++) {
      const target = pendingRows[i];
      const rec = recalculated[i];
      if (!target || !rec) continue;
      runningAcc = runningAcc.plus(rec.depreciationAmount);
      await tx
        .update(assetDepreciationSchedules)
        .set({
          depreciationAmount: rec.depreciationAmount,
          accumulatedDepreciation: toDecimalString(runningAcc, 4),
          netBookValue: toDecimalString(newCost.minus(runningAcc), 4),
        })
        .where(eq(assetDepreciationSchedules.id, target.id));
    }
  }

  const [updated] = await tx
    .update(assets)
    .set({
      grossPurchaseAmount: toDecimalString(newCost, 4),
      netBookValue: toDecimalString(newNbv, 4),
      updatedAt: new Date(),
    })
    .where(eq(assets.id, asset.id))
    .returning();
  if (!updated) throw new Error("Không thể cập nhật tài sản sau vốn hóa.");
  return updated;
}

export async function disposeAsset(
  tx: LassTransaction,
  params: {
    readonly tenantId: string;
    readonly assetId: string;
    readonly disposalDate: string;
    readonly saleAmount: string;
  },
): Promise<{ readonly asset: typeof assets.$inferSelect; readonly gainLoss: string }> {
  const [asset] = await tx.select().from(assets).where(eq(assets.id, params.assetId)).limit(1);
  if (!asset || asset.status !== "in_use") {
    throw new DomainError("DOCSTATUS_INVALID", "Chỉ có thể thanh lý tài sản đang sử dụng.");
  }

  await tx
    .update(assetDepreciationSchedules)
    .set({ status: "cancelled" })
    .where(
      and(
        eq(assetDepreciationSchedules.assetId, asset.id),
        eq(assetDepreciationSchedules.status, "pending"),
      ),
    );

  const coaRows = await tx.select().from(accounts).where(eq(accounts.companyId, asset.companyId));
  const fixedAssetAcc = coaRows.find((a) => a.code === "211")?.id;
  const accDepAcc = coaRows.find((a) => a.code === "214")?.id;
  const bankAcc = coaRows.find((a) => a.code === "112")?.id;
  const disposalAcc = coaRows.find((a) => a.code === "711")?.id;
  if (!fixedAssetAcc || !accDepAcc || !bankAcc || !disposalAcc) {
    throw new DomainError("VALIDATION", "Thiếu tài khoản thanh lý TSCĐ (211/214/112/711).");
  }

  const cost = new MoneyDecimal(asset.grossPurchaseAmount);
  const accDep = new MoneyDecimal(asset.accumulatedDepreciation);
  const nbv = cost.minus(accDep);
  const sale = new MoneyDecimal(params.saleAmount);
  const gainLoss = sale.minus(nbv); // >0 Gain (Cr 711), <0 Loss (Dr 711)

  const glEntries: GlEntryInput[] = [];
  if (accDep.gt(0)) {
    glEntries.push({
      accountId: accDepAcc,
      debit: toDecimalString(accDep, 4),
      remarks: `Thanh lý ${asset.name}`,
    });
  }
  if (sale.gt(0)) {
    glEntries.push({
      accountId: bankAcc,
      debit: toDecimalString(sale, 4),
      remarks: `Thu bán thanh lý ${asset.name}`,
    });
  }
  glEntries.push({
    accountId: fixedAssetAcc,
    credit: toDecimalString(cost, 4),
    remarks: `Ghi giảm TSCĐ ${asset.name}`,
  });

  if (!gainLoss.eq(0)) {
    const absGl = toDecimalString(gainLoss.abs(), 4);
    glEntries.push({
      accountId: disposalAcc,
      debit: gainLoss.isNegative() ? absGl : "0",
      credit: gainLoss.isPositive() ? absGl : "0",
      remarks: `Lãi/Lỗ thanh lý ${asset.name}`,
    });
  }

  await postGL(tx, {
    tenantId: params.tenantId,
    companyId: asset.companyId,
    postingDate: params.disposalDate,
    voucherType: "Asset Disposal",
    voucherId: asset.id,
    entries: glEntries,
  });

  const [updated] = await tx
    .update(assets)
    .set({
      status: "disposed",
      disposalDate: params.disposalDate,
      saleAmount: toDecimalString(sale, 4),
      netBookValue: "0.0000",
      updatedAt: new Date(),
    })
    .where(eq(assets.id, asset.id))
    .returning();
  if (!updated) throw new Error("Không thể cập nhật thanh lý tài sản.");

  return { asset: updated, gainLoss: toDecimalString(gainLoss, 4) };
}
