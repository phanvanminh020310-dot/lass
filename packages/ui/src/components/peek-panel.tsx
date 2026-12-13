"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { ArrowUpRight, X } from "lucide-react";
import type { ReactNode } from "react";
import { Button } from "./button.js";
import { SlidePanel } from "./motion.js";

export interface PeekPanelProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  title: string;
  subtitle?: string;
  onOpenFull?: () => void;
  children: ReactNode;
}

export function PeekPanel({
  open,
  onOpenChange,
  title,
  subtitle,
  onOpenFull,
  children,
}: PeekPanelProps) {
  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-40 bg-black/15" />
        <Dialog.Content
          data-testid="peek-panel"
          className="fixed bottom-0 right-0 top-0 z-50 flex w-full max-w-md flex-col border-l border-[var(--border)] bg-[var(--bg)] shadow-[var(--shadow-popover)] focus:outline-none"
        >
          <SlidePanel className="flex h-full flex-col">
            <div className="flex h-[var(--topbar-height)] shrink-0 items-center justify-between border-b border-[var(--border)] px-4">
              <div className="min-w-0">
                <Dialog.Title className="truncate text-[14px] font-semibold tracking-[-0.01em] text-[var(--text)]">
                  {title}
                </Dialog.Title>
                {subtitle ? (
                  <Dialog.Description className="truncate font-mono text-[11px] text-[var(--text-muted)]">
                    {subtitle}
                  </Dialog.Description>
                ) : (
                  <Dialog.Description className="sr-only">Xem nhanh chứng từ</Dialog.Description>
                )}
              </div>
              <div className="flex items-center gap-1">
                {onOpenFull ? (
                  <Button
                    type="button"
                    variant="secondary"
                    size="sm"
                    data-testid="peek-open-full"
                    onClick={onOpenFull}
                  >
                    Mở đầy đủ
                    <ArrowUpRight className="h-3.5 w-3.5" />
                  </Button>
                ) : null}
                <Button
                  type="button"
                  variant="ghost"
                  size="icon"
                  data-testid="peek-close"
                  aria-label="Đóng xem nhanh"
                  onClick={() => onOpenChange(false)}
                >
                  <X className="h-4 w-4" />
                </Button>
              </div>
            </div>
            <div className="flex-1 overflow-y-auto p-4">{children}</div>
          </SlidePanel>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
