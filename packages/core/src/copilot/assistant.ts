import type { DomainErrorCode } from "../errors.js";

export interface CopilotFilterSuggestion {
  readonly doctype: string | null;
  readonly docstatus?: 0 | 1 | 2;
  readonly search?: string;
  readonly summary: string;
}

const ERROR_EXPLANATIONS: Record<DomainErrorCode, string> = {
  VALIDATION: "Dữ liệu đầu vào chưa đáp ứng quy tắc kiểm tra. Hãy kiểm tra các trường được tô đỏ.",
  FORBIDDEN: "Vai trò hoặc quyền dữ liệu (User Permission) của bạn không cho phép thao tác này.",
  UNAUTHORIZED: "Phiên đăng nhập đã hết hạn hoặc thiếu token xác thực. Vui lòng đăng nhập lại.",
  NOT_FOUND: "Không tìm thấy bản ghi trong không gian làm việc (tenant) hiện tại.",
  CONFLICT:
    "Bản ghi vừa bị cập nhật bởi người dùng khác (optimistic lock). Hãy tải lại trang trước khi lưu.",
  DOCSTATUS_INVALID: "Trạng thái chứng từ (Nháp/Đã ghi sổ/Đã hủy) không cho phép thao tác này.",
  PERIOD_CLOSED:
    "Ngày hạch toán nằm trong kỳ kế toán đã khóa sổ. Liên hệ Kế toán trưởng hoặc đổi ngày hạch toán.",
  INSUFFICIENT_STOCK: "Tồn kho thực tế tại kho xuất không đủ cho số lượng yêu cầu.",
  UNBALANCED: "Tổng Nợ (Debit) và Tổng Có (Credit) không bằng nhau vượt ngưỡng làm tròn 0.01.",
  LINKED_DOCUMENTS:
    "Chứng từ đang được chứng từ đã ghi sổ khác tham chiếu. Cần hủy chứng từ đích trước.",
  RATE_LIMITED: "Bạn gửi quá nhiều yêu cầu trong thời gian ngắn. Vui lòng chờ giây lát và thử lại.",
  INTERNAL: "Lỗi nội bộ hệ thống. Đã ghi nhận traceId để kỹ thuật kiểm tra.",
};

export function explainDomainError(code: DomainErrorCode): string {
  return ERROR_EXPLANATIONS[code];
}

export function translateNaturalLanguageToFilter(prompt: string): CopilotFilterSuggestion {
  const lower = prompt.toLowerCase().trim();

  let doctype: string | null = null;
  if (lower.includes("hóa đơn") || lower.includes("invoice")) doctype = "Sales Invoice";
  else if (lower.includes("tài sản") || lower.includes("asset")) doctype = "Asset";
  else if (lower.includes("hàng hóa") || lower.includes("item")) doctype = "Item";
  else if (lower.includes("bút toán") || lower.includes("journal")) doctype = "Journal Entry";

  let docstatus: 0 | 1 | 2 | undefined;
  if (lower.includes("nháp") || lower.includes("draft")) docstatus = 0;
  else if (lower.includes("đã ghi sổ") || lower.includes("submitted")) docstatus = 1;
  else if (lower.includes("đã hủy") || lower.includes("cancelled")) docstatus = 2;

  const quoted = /"([^"]+)"/.exec(prompt);
  const search = quoted?.[1];

  const parts: string[] = [];
  if (doctype) parts.push(`DocType = ${doctype}`);
  if (docstatus !== undefined) parts.push(`docstatus = ${docstatus}`);
  if (search) parts.push(`từ khóa "${search}"`);

  return {
    doctype,
    docstatus,
    search,
    summary:
      parts.length > 0
        ? `Bộ lọc đề xuất (chỉ đọc): ${parts.join(", ")}.`
        : "Không nhận diện được bộ lọc cụ thể; bạn có thể gõ ví dụ: 'hóa đơn đã ghi sổ' hoặc 'tài sản nháp'.",
  };
}

export function extractMentions(text: string): readonly string[] {
  const matches = text.match(/@([a-zA-Z0-9._+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,})/g) ?? [];
  return Array.from(new Set(matches.map((m) => m.slice(1).toLowerCase())));
}
