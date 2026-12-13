import { and, asc, eq, sql } from "drizzle-orm";
import { DomainError } from "@lass/core";
import type { LassTransaction } from "../client.js";
import {
  accountingDimensions,
  accounts,
  companyDefaultAccounts,
  costCenters,
  glEntry,
} from "../schema/accounting.js";

export type AccountRootType = "Asset" | "Liability" | "Equity" | "Income" | "Expense";

function toLtreeLabel(code: string): string {
  const cleaned = code.replace(/[^a-zA-Z0-9_]/g, "_");
  if (!cleaned)
    throw new DomainError("VALIDATION", `Mã tài khoản không hợp lệ cho ltree: "${code}".`);
  return /^[a-zA-Z0-9]/.test(cleaned) ? cleaned : `n_${cleaned}`;
}

export async function createAccount(
  tx: LassTransaction,
  params: {
    readonly tenantId: string;
    readonly companyId: string;
    readonly code: string;
    readonly name: string;
    readonly rootType: AccountRootType;
    readonly accountType?: string | null;
    readonly isGroup?: boolean;
    readonly parentId?: string | null;
    readonly accountCurrency?: string;
  },
): Promise<typeof accounts.$inferSelect> {
  const label = toLtreeLabel(params.code);
  let path = label;

  if (params.parentId) {
    const [parent] = await tx
      .select()
      .from(accounts)
      .where(and(eq(accounts.id, params.parentId), eq(accounts.companyId, params.companyId)))
      .limit(1);
    if (!parent) {
      throw new DomainError("NOT_FOUND", "Không tìm thấy tài khoản cha.");
    }
    if (!parent.isGroup) {
      throw new DomainError(
        "VALIDATION",
        "Tài khoản cha phải là tài khoản nhóm (is_group = true).",
      );
    }
    path = `${parent.path}.${label}`;
  }

  const [created] = await tx
    .insert(accounts)
    .values({
      tenantId: params.tenantId,
      companyId: params.companyId,
      code: params.code,
      name: params.name,
      rootType: params.rootType,
      accountType: params.accountType ?? null,
      isGroup: params.isGroup ?? false,
      parentId: params.parentId ?? null,
      path,
      accountCurrency: params.accountCurrency ?? "VND",
    })
    .returning();

  if (!created) throw new Error("Không thể tạo tài khoản kế toán.");
  return created;
}

export async function moveAccountSubtree(
  tx: LassTransaction,
  params: {
    readonly accountId: string;
    readonly newParentId: string;
    readonly companyId: string;
  },
): Promise<void> {
  const [node] = await tx
    .select()
    .from(accounts)
    .where(and(eq(accounts.id, params.accountId), eq(accounts.companyId, params.companyId)))
    .limit(1);
  const [newParent] = await tx
    .select()
    .from(accounts)
    .where(and(eq(accounts.id, params.newParentId), eq(accounts.companyId, params.companyId)))
    .limit(1);

  if (!node || !newParent)
    throw new DomainError("NOT_FOUND", "Không tìm thấy tài khoản nguồn hoặc đích.");
  if (!newParent.isGroup) {
    throw new DomainError("VALIDATION", "Tài khoản đích phải là tài khoản nhóm.");
  }
  if (newParent.path === node.path || newParent.path.startsWith(`${node.path}.`)) {
    throw new DomainError("VALIDATION", "Không thể di chuyển một nhánh vào bên trong chính nó.");
  }

  const oldPath = node.path;
  const nodeLabel = oldPath.split(".").at(-1) ?? toLtreeLabel(node.code);
  const newPath = `${newParent.path}.${nodeLabel}`;

  await tx.update(accounts).set({ parentId: newParent.id }).where(eq(accounts.id, node.id));

  await tx.execute(sql`
    UPDATE accounts
    SET path = CASE
      WHEN path = ${oldPath}::ltree THEN ${newPath}::ltree
      ELSE ${newPath}::ltree || subpath(path, nlevel(${oldPath}::ltree))
    END
    WHERE company_id = ${params.companyId}::uuid
      AND path <@ ${oldPath}::ltree
  `);
}

export async function deleteAccount(tx: LassTransaction, accountId: string): Promise<void> {
  const children = await tx
    .select({ id: accounts.id })
    .from(accounts)
    .where(eq(accounts.parentId, accountId))
    .limit(1);
  if (children.length > 0) {
    throw new DomainError("LINKED_DOCUMENTS", "Không thể xóa tài khoản nhóm còn tài khoản con.");
  }

  const glRefs = await tx
    .select({ id: glEntry.id })
    .from(glEntry)
    .where(eq(glEntry.accountId, accountId))
    .limit(1);
  if (glRefs.length > 0) {
    throw new DomainError(
      "LINKED_DOCUMENTS",
      "Không thể xóa tài khoản đã phát sinh bút toán sổ cái (GL).",
    );
  }

  await tx.delete(accounts).where(eq(accounts.id, accountId));
}

export async function listAccountsTree(
  tx: LassTransaction,
  companyId: string,
): Promise<ReadonlyArray<typeof accounts.$inferSelect>> {
  return tx
    .select()
    .from(accounts)
    .where(eq(accounts.companyId, companyId))
    .orderBy(asc(accounts.path));
}

export async function seedStandardCoa(
  tx: LassTransaction,
  tenantId: string,
  companyId: string,
  currency: string = "VND",
): Promise<Record<string, string>> {
  const existing = await listAccountsTree(tx, companyId);
  if (existing.length > 0) {
    return Object.fromEntries(existing.map((a) => [a.code, a.id]));
  }

  const map: Record<string, string> = {};
  const add = async (
    code: string,
    name: string,
    rootType: AccountRootType,
    parentCode: string | null,
    isGroup: boolean,
    accountType?: string,
  ) => {
    const acc = await createAccount(tx, {
      tenantId,
      companyId,
      code,
      name,
      rootType,
      isGroup,
      parentId: parentCode ? (map[parentCode] ?? null) : null,
      accountType: accountType ?? null,
      accountCurrency: currency,
    });
    map[code] = acc.id;
    return acc.id;
  };

  await add("1", "Tài sản", "Asset", null, true);
  await add("111", "Tiền mặt", "Asset", "1", false, "Cash");
  await add("112", "Tiền gửi ngân hàng", "Asset", "1", false, "Bank");
  await add("131", "Phải thu khách hàng", "Asset", "1", false, "Receivable");
  await add("156", "Hàng hóa tồn kho", "Asset", "1", false, "Stock");
  await add("211", "Tài sản cố định hữu hình", "Asset", "1", false, "Fixed Asset");
  await add("214", "Hao mòn lũy kế TSCĐ", "Asset", "1", false, "Accumulated Depreciation");

  await add("3", "Nợ phải trả", "Liability", null, true);
  await add("331", "Phải trả người bán", "Liability", "3", false, "Payable");
  await add("3331", "Thuế GTGT phải nộp", "Liability", "3", false, "Tax");
  await add("3388", "Hàng nhập kho chờ hóa đơn (SRBNB)", "Liability", "3", false, "SRBNB");

  await add("4", "Vốn chủ sở hữu", "Equity", null, true);
  await add("411", "Vốn góp của chủ sở hữu", "Equity", "4", false, "Equity");

  await add("5", "Doanh thu", "Income", null, true);
  await add("511", "Doanh thu bán hàng", "Income", "5", false, "Income");
  await add("515", "Lãi/Lỗ chênh lệch tỷ giá", "Income", "5", false, "Exchange Gain/Loss");
  await add("711", "Lãi/Lỗ thanh lý tài sản", "Income", "5", false, "Disposal Gain/Loss");

  await add("6", "Chi phí", "Expense", null, true);
  await add("632", "Giá vốn hàng bán (COGS)", "Expense", "6", false, "COGS");
  await add("642", "Chi phí quản lý doanh nghiệp", "Expense", "6", false, "Expense");
  await add("6424", "Chi phí khấu hao TSCĐ", "Expense", "6", false, "Depreciation");
  await add("8119", "Chênh lệch làm tròn (Round Off)", "Expense", "6", false, "Round Off");

  await tx
    .insert(companyDefaultAccounts)
    .values({
      tenantId,
      companyId,
      roundOffAccountId: map["8119"],
      receivableAccountId: map["131"],
      payableAccountId: map["331"],
      incomeAccountId: map["511"],
      expenseAccountId: map["642"],
      stockInHandAccountId: map["156"],
      cogsAccountId: map["632"],
      srbnbAccountId: map["3388"],
      exchangeGainLossAccountId: map["515"],
      depreciationExpenseAccountId: map["6424"],
      accumulatedDepreciationAccountId: map["214"],
      disposalGainLossAccountId: map["711"],
    })
    .onConflictDoNothing();

  return map;
}

export async function createCostCenter(
  tx: LassTransaction,
  params: {
    readonly tenantId: string;
    readonly companyId: string;
    readonly code: string;
    readonly name: string;
    readonly isGroup?: boolean;
    readonly parentId?: string | null;
  },
): Promise<typeof costCenters.$inferSelect> {
  const label = toLtreeLabel(params.code);
  let path = label;
  if (params.parentId) {
    const [parent] = await tx
      .select()
      .from(costCenters)
      .where(eq(costCenters.id, params.parentId))
      .limit(1);
    if (!parent) throw new DomainError("NOT_FOUND", "Không tìm thấy trung tâm chi phí cha.");
    path = `${parent.path}.${label}`;
  }
  const [created] = await tx
    .insert(costCenters)
    .values({
      tenantId: params.tenantId,
      companyId: params.companyId,
      code: params.code,
      name: params.name,
      isGroup: params.isGroup ?? false,
      parentId: params.parentId ?? null,
      path,
    })
    .returning();
  if (!created) throw new Error("Không thể tạo trung tâm chi phí.");
  return created;
}

export async function createAccountingDimension(
  tx: LassTransaction,
  params: {
    readonly tenantId: string;
    readonly fieldname: string;
    readonly label: string;
    readonly sourceDoctype: string;
    readonly isMandatory?: boolean;
  },
): Promise<typeof accountingDimensions.$inferSelect> {
  const [created] = await tx
    .insert(accountingDimensions)
    .values({
      tenantId: params.tenantId,
      fieldname: params.fieldname,
      label: params.label,
      sourceDoctype: params.sourceDoctype,
      isMandatory: params.isMandatory ?? false,
    })
    .returning();
  if (!created) throw new Error("Không thể tạo Accounting Dimension.");
  return created;
}
