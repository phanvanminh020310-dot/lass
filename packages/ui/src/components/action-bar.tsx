"use client";

import { Check, ChevronRight, RotateCcw, Save, XCircle } from "lucide-react";
import { cn } from "../lib/utils.js";
import { Button } from "./button.js";

export interface ActionBarPermissions {
  readonly can_read: boolean;
  readonly can_write: boolean;
  readonly can_submit: boolean;
  readonly can_cancel: boolean;
  readonly can_amend: boolean;
  readonly can_delete: boolean;
}

export interface ActionBarProps {
  docstatus: number;
  isSubmittable: boolean;
  permissions: ActionBarPermissions;
  saveStatus?: "idle" | "saving" | "saved";
  busy?: boolean;
  onSave?: () => void;
  onSubmit?: () => void;
  onCancel?: () => void;
  onAmend?: () => void;
}

const STEPS: ReadonlyArray<{ status: number; label: string }> = [
  { status: 0, label: "Nháp" },
  { status: 1, label: "Đã ghi sổ" },
  { status: 2, label: "Đã hủy" },
];

export function ActionBar({
  docstatus,
  isSubmittable,
  permissions,
  saveStatus = "idle",
  busy = false,
  onSave,
  onSubmit,
  onCancel,
  onAmend,
}: ActionBarProps) {
  return (
    <div
      data-testid="doc-action-bar"
      className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border)] bg-[var(--surface-subtle)] px-6 py-2"
    >
      <div className="flex items-center gap-3">
        {isSubmittable ? (
          <ol aria-label="Vòng đời chứng từ" className="flex items-center gap-1.5 text-[12px]">
            {STEPS.map((step, idx) => {
              const active = docstatus === step.status;
              const passed = docstatus > step.status && docstatus !== 2;
              return (
                <li key={step.status} className="flex items-center gap-1.5">
                  <span
                    className={cn(
                      "inline-flex items-center gap-1 rounded-[var(--radius-control)] px-2 py-0.5 font-medium",
                      active && step.status === 0 && "bg-[var(--border)] text-[var(--text)]",
                      active && step.status === 1 && "bg-[var(--success)]/15 text-[var(--success)]",
                      active && step.status === 2 && "bg-[var(--danger)]/15 text-[var(--danger)]",
                      !active && passed && "text-[var(--success)]",
                      !active && !passed && "text-[var(--text-muted)]",
                    )}
                  >
                    {step.label}
                  </span>
                  {idx < STEPS.length - 1 ? (
                    <ChevronRight className="h-3 w-3 text-[var(--text-muted)]" />
                  ) : null}
                </li>
              );
            })}
          </ol>
        ) : null}

        {saveStatus === "saving" ? (
          <span className="text-[12px] text-[var(--text-muted)]">Đang lưu...</span>
        ) : saveStatus === "saved" ? (
          <span data-testid="autosave-indicator" className="text-[12px] text-[var(--success)]">
            Đã lưu
          </span>
        ) : null}
      </div>

      <div className="flex items-center gap-2">
        {permissions.can_write && docstatus !== 2 && onSave ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            data-testid="action-save"
            disabled={busy}
            onClick={onSave}
          >
            <Save className="h-3.5 w-3.5" />
            Lưu
          </Button>
        ) : null}

        {isSubmittable && permissions.can_submit && docstatus === 0 && onSubmit ? (
          <Button
            type="button"
            size="sm"
            data-testid="action-submit"
            disabled={busy}
            onClick={onSubmit}
          >
            <Check className="h-3.5 w-3.5" />
            Ghi sổ
          </Button>
        ) : null}

        {isSubmittable && permissions.can_cancel && docstatus === 1 && onCancel ? (
          <Button
            type="button"
            variant="destructive"
            size="sm"
            data-testid="action-cancel"
            disabled={busy}
            onClick={onCancel}
          >
            <XCircle className="h-3.5 w-3.5" />
            Hủy chứng từ
          </Button>
        ) : null}

        {isSubmittable && permissions.can_amend && docstatus === 2 && onAmend ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            data-testid="action-amend"
            disabled={busy}
            onClick={onAmend}
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Sửa đổi (Amend)
          </Button>
        ) : null}
      </div>
    </div>
  );
}
