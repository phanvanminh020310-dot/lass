"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { X } from "lucide-react";
import { Button } from "./button.js";
import { DialogFade } from "./motion.js";

const SHORTCUTS: ReadonlyArray<{ keys: string; description: string }> = [
  { keys: "⌘ K / Ctrl K", description: "Mở Command Palette" },
  { keys: "G rồi A", description: "Đi tới Tài sản (Asset)" },
  { keys: "G rồi S", description: "Đi tới Hóa đơn bán (Sales Invoice)" },
  { keys: "G rồi I", description: "Đi tới Hàng hóa (Item)" },
  { keys: "C", description: "Tạo mới chứng từ" },
  { keys: "J / K", description: "Di chuyển xuống / lên trong danh sách" },
  { keys: "Space", description: "Xem nhanh chứng từ (Peek panel)" },
  { keys: "Enter", description: "Mở trang chi tiết chứng từ" },
  { keys: "⌘ S", description: "Lưu nháp chứng từ" },
  { keys: "⌘ Enter", description: "Ghi sổ chứng từ (có xác nhận)" },
  { keys: "/", description: "Focus ô tìm kiếm" },
  { keys: "?", description: "Mở bảng phím tắt" },
];

export function ShortcutHelp({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/25 backdrop-blur-[1px]" />
        <Dialog.Content className="fixed left-1/2 top-1/2 z-50 w-full max-w-md -translate-x-1/2 -translate-y-1/2 focus:outline-none">
          <DialogFade className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg)] p-5 shadow-[var(--shadow-popover)]">
            <div className="flex items-center justify-between border-b border-[var(--border)] pb-3">
              <Dialog.Title className="text-[15px] font-semibold tracking-[-0.01em] text-[var(--text)]">
                Phím tắt bàn phím
              </Dialog.Title>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label="Đóng"
                onClick={() => onOpenChange(false)}
              >
                <X className="h-4 w-4" />
              </Button>
            </div>
            <ul className="mt-3 divide-y divide-[var(--border)]">
              {SHORTCUTS.map((s) => (
                <li key={s.keys} className="flex items-center justify-between py-2 text-[13px]">
                  <span className="text-[var(--text-muted)]">{s.description}</span>
                  <kbd className="rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text)]">
                    {s.keys}
                  </kbd>
                </li>
              ))}
            </ul>
          </DialogFade>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
