"use client";

import * as Dialog from "@radix-ui/react-dialog";
import { Command } from "cmdk";
import { Search } from "lucide-react";
import type { ReactNode } from "react";
import { DialogFade } from "./motion.js";

export interface CommandItem {
  readonly id: string;
  readonly label: string;
  readonly group: string;
  readonly shortcut?: string;
  readonly icon?: ReactNode;
  readonly keywords?: readonly string[];
  readonly onSelect: () => void;
}

export interface CommandPaletteProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  items: readonly CommandItem[];
  placeholder?: string;
}

export function CommandPalette({
  open,
  onOpenChange,
  items,
  placeholder = "Gõ lệnh, tìm DocType hoặc bản ghi...",
}: CommandPaletteProps) {
  const groups = Array.from(new Set(items.map((item) => item.group)));

  return (
    <Dialog.Root open={open} onOpenChange={onOpenChange}>
      <Dialog.Portal>
        <Dialog.Overlay className="fixed inset-0 z-50 bg-black/25 backdrop-blur-[1px]" />
        <Dialog.Content
          aria-label="Bảng lệnh nhanh"
          className="fixed left-1/2 top-[18%] z-50 w-full max-w-lg -translate-x-1/2 focus:outline-none"
        >
          <Dialog.Title className="sr-only">Bảng lệnh nhanh</Dialog.Title>
          <DialogFade className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg)] shadow-[var(--shadow-popover)]">
            <Command className="flex flex-col">
              <div className="flex items-center border-b border-[var(--border)] px-3">
                <Search className="mr-2 h-4 w-4 shrink-0 text-[var(--text-muted)]" />
                <Command.Input
                  data-testid="cmdk-input"
                  placeholder={placeholder}
                  className="h-11 w-full bg-transparent text-[13px] text-[var(--text)] placeholder:text-[var(--text-muted)] focus:outline-none"
                />
              </div>
              <Command.List className="max-h-80 overflow-y-auto p-1.5">
                <Command.Empty className="py-6 text-center text-[13px] text-[var(--text-muted)]">
                  Không tìm thấy lệnh phù hợp.
                </Command.Empty>
                {groups.map((group) => (
                  <Command.Group
                    key={group}
                    heading={group}
                    className="[&_[cmdk-group-heading]]:px-2 [&_[cmdk-group-heading]]:py-1.5 [&_[cmdk-group-heading]]:text-[11px] [&_[cmdk-group-heading]]:font-medium [&_[cmdk-group-heading]]:uppercase [&_[cmdk-group-heading]]:tracking-wider [&_[cmdk-group-heading]]:text-[var(--text-muted)]"
                  >
                    {items
                      .filter((i) => i.group === group)
                      .map((item) => (
                        <Command.Item
                          key={item.id}
                          value={[item.label, ...(item.keywords ?? [])].join(" ")}
                          onSelect={() => {
                            onOpenChange(false);
                            item.onSelect();
                          }}
                          className="flex cursor-pointer items-center justify-between rounded-[var(--radius-control)] px-2.5 py-2 text-[13px] text-[var(--text)] aria-selected:bg-[var(--accent-soft)] aria-selected:text-[var(--accent)]"
                        >
                          <span className="flex items-center gap-2">
                            {item.icon}
                            <span>{item.label}</span>
                          </span>
                          {item.shortcut ? (
                            <kbd className="rounded border border-[var(--border)] bg-[var(--surface-subtle)] px-1.5 py-0.5 font-mono text-[11px] text-[var(--text-muted)]">
                              {item.shortcut}
                            </kbd>
                          ) : null}
                        </Command.Item>
                      ))}
                  </Command.Group>
                ))}
              </Command.List>
            </Command>
          </DialogFade>
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
