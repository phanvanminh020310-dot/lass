"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { Button } from "./button.js";
import { DialogFade } from "./motion.js";

export interface ConfirmDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  description: string;
  confirmLabel?: string;
  cancelLabel?: string;
  destructive?: boolean;
  busy?: boolean;
  onConfirm: () => void;
}

export function ConfirmDialog({
  open,
  onOpenChange,
  title,
  description,
  confirmLabel = "Xác nhận",
  cancelLabel = "Đóng",
  destructive = false,
  busy = false,
  onConfirm,
}: ConfirmDialogProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/25 backdrop-blur-[1px]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-full max-w-md -translate-x-1/2 -translate-y-1/2 focus:outline-none">
          <DialogFade className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg)] p-5 shadow-[var(--shadow-popover)]">
            <Dialog.Title className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--text)]">
              {title}
            </Dialog.Title>
            <Dialog.Description className="mt-1.5 text-[13px] text-[var(--text-muted)]">
              {description}
            </Dialog.Description>
            <div className="mt-5 flex justify-end gap-2">
              <Button
                variant="secondary"
                size="sm"
                disabled={busy}
                onClick={() => onOpenChange(false)}
              >
                {cancelLabel}
              </Button>
              <Button
                variant={destructive ? "destructive" : "default"}
                size="sm"
                disabled={busy}
                onClick={onConfirm}
              >
                {busy ? "Đang xử lý..." : confirmLabel}
              </Button>
            </div>
          </DialogFade>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
