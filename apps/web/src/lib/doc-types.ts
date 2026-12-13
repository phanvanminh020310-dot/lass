import type {
  ActionBarPermissions,
  ChildGridColumn,
  ChildGridRow,
  ChildGridServerTotals,
  TimelineAttachmentItem,
  TimelineAuditItem,
  TimelineCommentItem,
} from "@lass/ui";

export interface DocDetailDto {
  readonly id: string;
  readonly name: string;
  readonly doctype: string;
  readonly docstatus: number;
  readonly version: number;
  readonly amendedFrom: string | null;
  readonly title: string;
  readonly data: Record<string, unknown>;
  readonly items: readonly ChildGridRow[];
  readonly serverTotals: ChildGridServerTotals;
  readonly permissions: ActionBarPermissions;
}

export interface TimelineDataDto {
  readonly audit: readonly TimelineAuditItem[];
  readonly comments: readonly TimelineCommentItem[];
  readonly attachments: readonly TimelineAttachmentItem[];
}

export const INVOICE_ITEM_COLUMNS: readonly ChildGridColumn[] = [
  { key: "item_code", label: "Mã hàng" },
  { key: "qty", label: "Số lượng", mono: true, widthClass: "w-28" },
  { key: "rate", label: "Đơn giá", mono: true, widthClass: "w-32" },
];

const DOCTYPE_LABELS: Readonly<Record<string, string>> = {
  "Sales Invoice": "Hóa đơn bán",
  Item: "Hàng hóa",
  Asset: "Tài sản",
};

export function getDoctypeLabel(doctype: string): string {
  return DOCTYPE_LABELS[doctype] ?? doctype;
}
