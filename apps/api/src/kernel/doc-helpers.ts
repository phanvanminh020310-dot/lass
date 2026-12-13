import {
  computeCollectionPermissions,
  computeDocumentPermissions,
  MoneyDecimal,
  toDecimalString,
  type DocStatus,
  type DocumentPermissionsDto,
  type PermissionDocTypeMeta,
  type UserPermissionConstraint,
} from "@lass/core";
import { SAMPLE_DOCTYPES, type DocTypeDef } from "@lass/meta";
import type { AuthContext } from "../auth.js";

const DOCTYPE_BY_NAME = new Map<string, DocTypeDef>(SAMPLE_DOCTYPES.map((dt) => [dt.name, dt]));

export function getDocTypeMeta(doctype: string): DocTypeDef | null {
  return DOCTYPE_BY_NAME.get(doctype) ?? null;
}

export function buildPermissionMeta(doctype: string): PermissionDocTypeMeta {
  const def = getDocTypeMeta(doctype);
  const basePermissions = def?.permissions ?? [];
  const systemManagerRule = {
    role: "System Manager",
    permlevel: 0,
    read: true,
    write: true,
    create: true,
    delete: true,
    submit: true,
    cancel: true,
    amend: true,
    report: true,
    export: true,
    print: true,
    share: true,
  };

  return {
    name: doctype,
    isSubmittable: def?.isSubmittable ?? true,
    linkFields: [
      { fieldname: "companyId", targetDoctype: "Company" },
      { fieldname: "siteId", targetDoctype: "Site" },
    ],
    permissions: [systemManagerRule, ...basePermissions],
  };
}

export function computeDocPermissionsForAuth(
  auth: AuthContext,
  doctype: string,
  userPermissions: readonly UserPermissionConstraint[],
  doc: { ownerId: string; docstatus: number; companyId: string | null; siteId: string | null },
): DocumentPermissionsDto {
  return computeDocumentPermissions(
    { userId: auth.userId, roles: [auth.role], userPermissions },
    buildPermissionMeta(doctype),
    {
      ownerId: doc.ownerId,
      docstatus: doc.docstatus as DocStatus,
      links: { companyId: doc.companyId, siteId: doc.siteId },
    },
  );
}

export function computeCollectionPermissionsForAuth(
  auth: AuthContext,
  doctype: string,
  userPermissions: readonly UserPermissionConstraint[],
): { readonly can_create: boolean } {
  return computeCollectionPermissions(
    { userId: auth.userId, roles: [auth.role], userPermissions },
    buildPermissionMeta(doctype),
  );
}

export function computeChildGridTotals(rows: ReadonlyArray<{ data: Record<string, unknown> }>): {
  readonly rowCount: number;
  readonly totalQty: string;
  readonly totalAmount: string;
} {
  let qtySum = new MoneyDecimal(0);
  let amountSum = new MoneyDecimal(0);

  for (const row of rows) {
    const qtyRaw = row.data.qty;
    const rateRaw = row.data.rate;
    const qtyStr = typeof qtyRaw === "string" || typeof qtyRaw === "number" ? String(qtyRaw) : "0";
    const rateStr =
      typeof rateRaw === "string" || typeof rateRaw === "number" ? String(rateRaw) : "0";
    if (/^-?\d+(\.\d+)?$/.test(qtyStr) && /^-?\d+(\.\d+)?$/.test(rateStr)) {
      const q = new MoneyDecimal(qtyStr);
      const r = new MoneyDecimal(rateStr);
      qtySum = qtySum.plus(q);
      amountSum = amountSum.plus(q.times(r));
    }
  }

  return {
    rowCount: rows.length,
    totalQty: toDecimalString(qtySum, 2),
    totalAmount: toDecimalString(amountSum, 2),
  };
}
