import { cn } from "../lib/utils.js";

export type DocumentStatusTone = "draft" | "submitted" | "cancelled" | "pending" | "processing";

const STATUS_META: Record<DocumentStatusTone, { dotClass: string; defaultLabel: string }> = {
  draft: { dotClass: "bg-[var(--text-muted)]", defaultLabel: "Nháp" },
  submitted: { dotClass: "bg-[var(--success)]", defaultLabel: "Đã ghi sổ" },
  cancelled: { dotClass: "bg-[var(--danger)]", defaultLabel: "Đã hủy" },
  pending: { dotClass: "bg-[var(--warning)]", defaultLabel: "Chờ duyệt" },
  processing: { dotClass: "bg-[var(--accent)]", defaultLabel: "Đang xử lý" },
};

export interface StatusDotProps {
  tone: DocumentStatusTone;
  label?: string;
  className?: string;
}

export function StatusDot({ tone, label, className }: StatusDotProps) {
  const meta = STATUS_META[tone];
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 text-[12px] font-medium text-[var(--text)]",
        className,
      )}
    >
      <span className={cn("h-2 w-2 shrink-0 rounded-full", meta.dotClass)} aria-hidden="true" />
      <span>{label ?? meta.defaultLabel}</span>
    </span>
  );
}
