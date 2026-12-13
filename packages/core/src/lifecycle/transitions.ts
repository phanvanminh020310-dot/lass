export const DOCSTATUS = {
  DRAFT: 0,
  SUBMITTED: 1,
  CANCELLED: 2,
} as const;

export type DocStatus = (typeof DOCSTATUS)[keyof typeof DOCSTATUS];

export const DOCSTATUS_ACTIONS = [
  "save",
  "submit",
  "cancel",
  "amend",
  "delete",
  "update_after_submit",
] as const;

export type DocStatusAction = (typeof DOCSTATUS_ACTIONS)[number];

export interface TransitionRule {
  readonly allowed: boolean;
  readonly requiresSubmittable: boolean;
  readonly nextDocstatus: DocStatus | null;
  readonly reason?: string;
}

export const DOCSTATUS_TRANSITIONS: Record<DocStatus, Record<DocStatusAction, TransitionRule>> = {
  [DOCSTATUS.DRAFT]: {
    save: { allowed: true, requiresSubmittable: false, nextDocstatus: DOCSTATUS.DRAFT },
    submit: { allowed: true, requiresSubmittable: true, nextDocstatus: DOCSTATUS.SUBMITTED },
    cancel: {
      allowed: false,
      requiresSubmittable: true,
      nextDocstatus: null,
      reason: "Không thể hủy chứng từ ở trạng thái Nháp.",
    },
    amend: {
      allowed: false,
      requiresSubmittable: true,
      nextDocstatus: null,
      reason: "Chỉ có thể sửa đổi (Amend) chứng từ đã hủy.",
    },
    delete: { allowed: true, requiresSubmittable: false, nextDocstatus: null },
    update_after_submit: {
      allowed: false,
      requiresSubmittable: true,
      nextDocstatus: null,
      reason: "Chứng từ Nháp cần dùng thao tác lưu thông thường.",
    },
  },
  [DOCSTATUS.SUBMITTED]: {
    save: {
      allowed: false,
      requiresSubmittable: false,
      nextDocstatus: null,
      reason: "Không thể lưu đè chứng từ đã ghi sổ; chỉ sửa được trường cho phép sau ghi sổ.",
    },
    submit: {
      allowed: false,
      requiresSubmittable: true,
      nextDocstatus: null,
      reason: "Chứng từ đã ở trạng thái Đã ghi sổ.",
    },
    cancel: { allowed: true, requiresSubmittable: true, nextDocstatus: DOCSTATUS.CANCELLED },
    amend: {
      allowed: false,
      requiresSubmittable: true,
      nextDocstatus: null,
      reason: "Cần hủy chứng từ trước khi sửa đổi (Amend).",
    },
    delete: {
      allowed: false,
      requiresSubmittable: false,
      nextDocstatus: null,
      reason: "Không được xóa chứng từ đã ghi sổ.",
    },
    update_after_submit: {
      allowed: true,
      requiresSubmittable: true,
      nextDocstatus: DOCSTATUS.SUBMITTED,
    },
  },
  [DOCSTATUS.CANCELLED]: {
    save: {
      allowed: false,
      requiresSubmittable: false,
      nextDocstatus: null,
      reason: "Không thể lưu chứng từ đã hủy.",
    },
    submit: {
      allowed: false,
      requiresSubmittable: true,
      nextDocstatus: null,
      reason: "Không thể ghi sổ chứng từ đã hủy.",
    },
    cancel: {
      allowed: false,
      requiresSubmittable: true,
      nextDocstatus: null,
      reason: "Chứng từ đã ở trạng thái Đã hủy.",
    },
    amend: { allowed: true, requiresSubmittable: true, nextDocstatus: DOCSTATUS.DRAFT },
    delete: {
      allowed: false,
      requiresSubmittable: false,
      nextDocstatus: null,
      reason: "Không được xóa chứng từ đã hủy.",
    },
    update_after_submit: {
      allowed: false,
      requiresSubmittable: true,
      nextDocstatus: null,
      reason: "Không thể chỉnh sửa chứng từ đã hủy.",
    },
  },
};

export interface TransitionCheckResult {
  readonly allowed: boolean;
  readonly nextDocstatus: DocStatus | null;
  readonly reason?: string;
}

export function canTransition(
  currentStatus: DocStatus,
  action: DocStatusAction,
  isSubmittable: boolean,
): TransitionCheckResult {
  const rule = DOCSTATUS_TRANSITIONS[currentStatus][action];
  if (!rule.allowed) {
    return {
      allowed: false,
      nextDocstatus: null,
      reason: rule.reason ?? "Chuyển trạng thái chứng từ không hợp lệ.",
    };
  }
  if (rule.requiresSubmittable && !isSubmittable) {
    return {
      allowed: false,
      nextDocstatus: null,
      reason: "Loại chứng từ này không hỗ trợ vòng đời ghi sổ/hủy/sửa đổi.",
    };
  }
  return {
    allowed: true,
    nextDocstatus: rule.nextDocstatus,
  };
}
