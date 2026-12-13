import { eq } from "drizzle-orm";
import { DOCSTATUS, DomainError } from "@lass/core";
import type { LassTransaction } from "../client.js";
import { allocateSeriesName } from "../kernel/naming.js";
import {
  assetHandoverItems,
  assetHandovers,
  assetMovements,
  assets,
  assetStocktakes,
} from "../schema/assets.js";

export async function recordAssetMovement(
  tx: LassTransaction,
  params: {
    readonly tenantId: string;
    readonly assetId: string;
    readonly toSiteId?: string | null;
    readonly toCustodian: string;
    readonly movementDate: string;
    readonly handoverId?: string | null;
    readonly remarks?: string;
  },
): Promise<typeof assetMovements.$inferSelect> {
  const [asset] = await tx.select().from(assets).where(eq(assets.id, params.assetId)).limit(1);
  if (!asset) throw new DomainError("NOT_FOUND", "Không tìm thấy tài sản.");

  const [mv] = await tx
    .insert(assetMovements)
    .values({
      tenantId: params.tenantId,
      assetId: asset.id,
      fromSiteId: asset.siteId,
      toSiteId: params.toSiteId !== undefined ? params.toSiteId : asset.siteId,
      fromCustodian: asset.custodian,
      toCustodian: params.toCustodian,
      movementDate: params.movementDate,
      handoverId: params.handoverId ?? null,
      remarks: params.remarks ?? null,
    })
    .returning();
  if (!mv) throw new Error("Không thể ghi nhận điều chuyển tài sản.");

  await tx
    .update(assets)
    .set({
      siteId: params.toSiteId !== undefined ? params.toSiteId : asset.siteId,
      custodian: params.toCustodian,
      updatedAt: new Date(),
    })
    .where(eq(assets.id, asset.id));

  return mv;
}

export async function createAndSubmitAssetHandover(
  tx: LassTransaction,
  params: {
    readonly tenantId: string;
    readonly companyId: string;
    readonly handoverDate: string;
    readonly fromCustodian: string;
    readonly toCustodian: string;
    readonly toSiteId?: string | null;
    readonly signedBy: string;
    readonly items: ReadonlyArray<{ readonly assetId: string; readonly conditionNote?: string }>;
  },
): Promise<{
  readonly handover: typeof assetHandovers.$inferSelect;
  readonly movementCount: number;
}> {
  if (params.items.length === 0) {
    throw new DomainError("VALIDATION", "Phiếu bàn giao phải có ít nhất 1 tài sản.");
  }

  const name = await allocateSeriesName(tx, params.tenantId, "BGTS-{YYYY}-{#####}", {
    date: new Date(`${params.handoverDate}T00:00:00Z`),
  });

  const [handover] = await tx
    .insert(assetHandovers)
    .values({
      tenantId: params.tenantId,
      companyId: params.companyId,
      name,
      docstatus: DOCSTATUS.SUBMITTED,
      handoverDate: params.handoverDate,
      fromCustodian: params.fromCustodian,
      toCustodian: params.toCustodian,
      toSiteId: params.toSiteId ?? null,
      signedBy: params.signedBy,
    })
    .returning();
  if (!handover) throw new Error("Không thể tạo phiếu bàn giao tài sản.");

  for (let i = 0; i < params.items.length; i++) {
    const item = params.items[i];
    if (!item) continue;
    await tx.insert(assetHandoverItems).values({
      tenantId: params.tenantId,
      handoverId: handover.id,
      idx: i + 1,
      assetId: item.assetId,
      conditionNote: item.conditionNote ?? "",
    });
    await recordAssetMovement(tx, {
      tenantId: params.tenantId,
      assetId: item.assetId,
      toSiteId: params.toSiteId,
      toCustodian: params.toCustodian,
      movementDate: params.handoverDate,
      handoverId: handover.id,
      remarks: `Bàn giao theo phiếu ${handover.name} (ký: ${params.signedBy})`,
    });
  }

  return { handover, movementCount: params.items.length };
}

export async function recordAssetStocktake(
  tx: LassTransaction,
  params: {
    readonly tenantId: string;
    readonly assetId: string;
    readonly siteId?: string | null;
    readonly countedStatus: "FOUND" | "MISSING" | "DAMAGED";
    readonly countedBy: string;
    readonly remarks?: string;
  },
): Promise<typeof assetStocktakes.$inferSelect> {
  const [row] = await tx
    .insert(assetStocktakes)
    .values({
      tenantId: params.tenantId,
      assetId: params.assetId,
      siteId: params.siteId ?? null,
      countedStatus: params.countedStatus,
      countedBy: params.countedBy,
      remarks: params.remarks ?? null,
    })
    .returning();
  if (!row) throw new Error("Không thể ghi nhận kiểm kê tài sản.");
  return row;
}
