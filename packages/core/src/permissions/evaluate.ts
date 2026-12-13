import { DOCSTATUS, type DocStatus } from "../lifecycle/transitions.js";

export const PERMISSION_ACTIONS = [
  "read",
  "write",
  "create",
  "delete",
  "submit",
  "cancel",
  "amend",
  "report",
  "export",
  "print",
  "share",
] as const;

export type PermissionAction = (typeof PERMISSION_ACTIONS)[number];

export interface RolePermissionRule {
  readonly role: string;
  readonly permlevel: number;
  readonly read?: boolean;
  readonly write?: boolean;
  readonly create?: boolean;
  readonly delete?: boolean;
  readonly submit?: boolean;
  readonly cancel?: boolean;
  readonly amend?: boolean;
  readonly report?: boolean;
  readonly export?: boolean;
  readonly print?: boolean;
  readonly share?: boolean;
  readonly ifOwner?: boolean;
}

export interface UserPermissionConstraint {
  readonly allowDoctype: string;
  readonly allowedValues: readonly string[];
  readonly applyToEmpty?: boolean;
}

export interface PermissionUserContext {
  readonly userId: string;
  readonly roles: readonly string[];
  readonly userPermissions: readonly UserPermissionConstraint[];
}

export interface DocLinkFieldMeta {
  readonly fieldname: string;
  readonly targetDoctype: string;
}

export interface PermissionDocTypeMeta {
  readonly name: string;
  readonly isSubmittable: boolean;
  readonly linkFields: readonly DocLinkFieldMeta[];
  readonly permissions: readonly RolePermissionRule[];
}

export interface PermissionDocContext {
  readonly ownerId: string;
  readonly docstatus: DocStatus;
  readonly links: Readonly<Record<string, string | null | undefined>>;
}

export interface PermissionDecision {
  readonly allowed: boolean;
  readonly reason: string;
}

export interface DocumentPermissionsDto {
  readonly can_read: boolean;
  readonly can_write: boolean;
  readonly can_submit: boolean;
  readonly can_cancel: boolean;
  readonly can_amend: boolean;
  readonly can_delete: boolean;
}

function checkDocstatusGuard(
  doctype: PermissionDocTypeMeta,
  doc: PermissionDocContext | null,
  action: PermissionAction,
): PermissionDecision | null {
  if (!doc || action === "create") {
    return null;
  }

  if (action === "submit") {
    if (!doctype.isSubmittable || doc.docstatus !== DOCSTATUS.DRAFT) {
      return { allowed: false, reason: "Chỉ có thể ghi sổ chứng từ ở trạng thái Nháp." };
    }
  }
  if (action === "cancel") {
    if (!doctype.isSubmittable || doc.docstatus !== DOCSTATUS.SUBMITTED) {
      return { allowed: false, reason: "Chỉ có thể hủy chứng từ đã ghi sổ." };
    }
  }
  if (action === "amend") {
    if (!doctype.isSubmittable || doc.docstatus !== DOCSTATUS.CANCELLED) {
      return { allowed: false, reason: "Chỉ có thể sửa đổi (Amend) chứng từ đã hủy." };
    }
  }
  if (action === "delete" && doc.docstatus !== DOCSTATUS.DRAFT) {
    return { allowed: false, reason: "Không được xóa chứng từ đã ghi sổ hoặc đã hủy." };
  }
  if (action === "write" && doc.docstatus === DOCSTATUS.CANCELLED) {
    return { allowed: false, reason: "Không thể chỉnh sửa chứng từ đã hủy." };
  }
  return null;
}

function checkUserPermissions(
  user: PermissionUserContext,
  doctype: PermissionDocTypeMeta,
  doc: PermissionDocContext,
): PermissionDecision | null {
  for (const constraint of user.userPermissions) {
    const matchingLinks = doctype.linkFields.filter(
      (lf) => lf.targetDoctype === constraint.allowDoctype,
    );
    const applyToEmpty = constraint.applyToEmpty ?? true;

    for (const linkField of matchingLinks) {
      const value = doc.links[linkField.fieldname];
      if (value === null || value === undefined) {
        if (!applyToEmpty) {
          return {
            allowed: false,
            reason: `Bị giới hạn quyền dữ liệu theo ${constraint.allowDoctype} (không cho phép giá trị rỗng).`,
          };
        }
        continue;
      }
      if (!constraint.allowedValues.includes(value)) {
        return {
          allowed: false,
          reason: `Người dùng không có quyền truy cập ${constraint.allowDoctype} = ${value}.`,
        };
      }
    }
  }
  return null;
}

export function evaluate(
  user: PermissionUserContext,
  doctype: PermissionDocTypeMeta,
  doc: PermissionDocContext | null,
  action: PermissionAction,
): PermissionDecision {
  const statusDenied = checkDocstatusGuard(doctype, doc, action);
  if (statusDenied) {
    return statusDenied;
  }

  const matchingRules = doctype.permissions.filter(
    (rule) => rule.permlevel === 0 && user.roles.includes(rule.role) && rule[action] === true,
  );

  if (matchingRules.length === 0) {
    return {
      allowed: false,
      reason: `Vai trò hiện tại không có quyền "${action}" trên ${doctype.name}.`,
    };
  }

  if (action !== "create" && doc !== null) {
    const hasGlobalRule = matchingRules.some((r) => r.ifOwner !== true);
    if (!hasGlobalRule && doc.ownerId !== user.userId) {
      return {
        allowed: false,
        reason: "Chỉ người tạo chứng từ mới có quyền thực hiện thao tác này (ifOwner).",
      };
    }

    const userPermDenied = checkUserPermissions(user, doctype, doc);
    if (userPermDenied) {
      return userPermDenied;
    }
  }

  return { allowed: true, reason: "Được phép." };
}

export function computeDocumentPermissions(
  user: PermissionUserContext,
  doctype: PermissionDocTypeMeta,
  doc: PermissionDocContext,
): DocumentPermissionsDto {
  return {
    can_read: evaluate(user, doctype, doc, "read").allowed,
    can_write: evaluate(user, doctype, doc, "write").allowed,
    can_submit: evaluate(user, doctype, doc, "submit").allowed,
    can_cancel: evaluate(user, doctype, doc, "cancel").allowed,
    can_amend: evaluate(user, doctype, doc, "amend").allowed,
    can_delete: evaluate(user, doctype, doc, "delete").allowed,
  };
}

export function computeCollectionPermissions(
  user: PermissionUserContext,
  doctype: PermissionDocTypeMeta,
): { readonly can_create: boolean } {
  return {
    can_create: evaluate(user, doctype, null, "create").allowed,
  };
}

export function evaluateFieldAccess(
  user: PermissionUserContext,
  doctype: PermissionDocTypeMeta,
  permlevel: number,
): { readonly canRead: boolean; readonly canWrite: boolean } {
  const rules = doctype.permissions.filter(
    (rule) => rule.permlevel === permlevel && user.roles.includes(rule.role),
  );
  return {
    canRead: rules.some((r) => r.read === true),
    canWrite: rules.some((r) => r.write === true),
  };
}
