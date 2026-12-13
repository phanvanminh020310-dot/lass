"use client";

import { Plus } from "lucide-react";
import type { ReactNode } from "react";
import { useEffect, useRef, useState } from "react";
import { cn } from "../lib/utils.js";
import { Button } from "./button.js";
import { DataListToolbar, type DataListGroupBy } from "./data-list-toolbar.js";
import { EmptyState } from "./empty-state.js";
import { CheckboxInput } from "./input.js";
import { DataSkeleton, ErrorState } from "./states.js";
import { StatusDot, type DocumentStatusTone } from "./status-dot.js";

export type { DataListGroupBy } from "./data-list-toolbar.js";

export interface DataListRecord {
  readonly id: string;
  readonly name: string;
  readonly title: string;
  readonly docstatus: number;
  readonly createdAt: string;
  readonly subtitle?: string;
  readonly amount?: string;
}

export interface DataListProps<T extends DataListRecord> {
  items: readonly T[];
  isLoading: boolean;
  error?: string | null;
  onRetry?: () => void;
  search: string;
  onSearchChange: (value: string) => void;
  statusFilter: string;
  onStatusFilterChange: (value: string) => void;
  groupBy: DataListGroupBy;
  onGroupByChange: (value: DataListGroupBy) => void;
  sortDir: "asc" | "desc";
  onSortDirChange: (value: "asc" | "desc") => void;
  hasMore?: boolean;
  onLoadMore?: () => void;
  onCreate?: () => void;
  canCreate?: boolean;
  onOpen: (item: T) => void;
  onPeek: (item: T) => void;
  emptyIcon: ReactNode;
  emptyTitle: string;
  emptyDescription: string;
  createLabel?: string;
}

function docstatusToTone(docstatus: number): DocumentStatusTone {
  if (docstatus === 1) return "submitted";
  if (docstatus === 2) return "cancelled";
  return "draft";
}

function docstatusLabel(docstatus: number): string {
  if (docstatus === 1) return "Đã ghi sổ";
  if (docstatus === 2) return "Đã hủy";
  return "Nháp";
}

export function DataList<T extends DataListRecord>({
  items,
  isLoading,
  error,
  onRetry,
  search,
  onSearchChange,
  statusFilter,
  onStatusFilterChange,
  groupBy,
  onGroupByChange,
  sortDir,
  onSortDirChange,
  hasMore = false,
  onLoadMore,
  onCreate,
  canCreate = true,
  onOpen,
  onPeek,
  emptyIcon,
  emptyTitle,
  emptyDescription,
  createLabel = "Tạo mới",
}: DataListProps<T>) {
  const [compact, setCompact] = useState(false);
  const [activeIndex, setActiveIndex] = useState(0);
  const [selectedIds, setSelectedIds] = useState<ReadonlySet<string>>(new Set());
  const searchInputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target;
      if (
        target instanceof HTMLElement &&
        ["input", "textarea", "select"].includes(target.tagName.toLowerCase())
      ) {
        return;
      }
      if (items.length === 0) return;

      if (event.key.toLowerCase() === "j") {
        event.preventDefault();
        setActiveIndex((idx) => Math.min(idx + 1, items.length - 1));
      } else if (event.key.toLowerCase() === "k") {
        event.preventDefault();
        setActiveIndex((idx) => Math.max(idx - 1, 0));
      } else if (event.key === " ") {
        const current = items[activeIndex];
        if (current) {
          event.preventDefault();
          onPeek(current);
        }
      } else if (event.key === "Enter") {
        const current = items[activeIndex];
        if (current) {
          event.preventDefault();
          onOpen(current);
        }
      } else if (event.key === "/") {
        event.preventDefault();
        searchInputRef.current?.focus();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [activeIndex, items, onOpen, onPeek]);

  const toggleSelect = (id: string) => {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const groups = new Map<string, T[]>();
  for (const item of items) {
    const key =
      groupBy === "docstatus"
        ? docstatusLabel(item.docstatus)
        : groupBy === "date"
          ? item.createdAt.slice(0, 10)
          : "Tất cả";
    const list = groups.get(key) ?? [];
    list.push(item);
    groups.set(key, list);
  }

  return (
    <div className="flex flex-1 flex-col">
      <DataListToolbar
        search={search}
        onSearchChange={onSearchChange}
        searchInputRef={searchInputRef}
        statusFilter={statusFilter}
        onStatusFilterChange={onStatusFilterChange}
        groupBy={groupBy}
        onGroupByChange={onGroupByChange}
        sortDir={sortDir}
        onSortDirChange={onSortDirChange}
        compact={compact}
        onCompactChange={setCompact}
        selectedCount={selectedIds.size}
        canCreate={canCreate}
        onCreate={onCreate}
        createLabel={createLabel}
      />

      {isLoading ? (
        <DataSkeleton rows={6} />
      ) : error ? (
        <div className="p-6">
          <ErrorState message={error} onRetry={onRetry} />
        </div>
      ) : items.length === 0 ? (
        <div className="p-6">
          <EmptyState
            icon={emptyIcon}
            title={emptyTitle}
            description={emptyDescription}
            action={
              canCreate && onCreate ? (
                <Button type="button" size="sm" onClick={onCreate}>
                  <Plus className="h-3.5 w-3.5" />
                  {createLabel}
                </Button>
              ) : undefined
            }
          />
        </div>
      ) : (
        <div className="flex-1 divide-y divide-[var(--border)]">
          {Array.from(groups.entries()).map(([groupLabel, groupItems]) => (
            <section key={groupLabel} data-testid={`datalist-group-${groupLabel}`}>
              {groupBy !== "none" ? (
                <div className="flex items-center gap-2 bg-[var(--surface-subtle)] px-6 py-1.5 text-[12px] font-medium text-[var(--text-muted)]">
                  <span>{groupLabel}</span>
                  <span className="rounded bg-[var(--border)] px-1.5 py-0.5 font-mono text-[11px]">
                    {groupItems.length}
                  </span>
                </div>
              ) : null}
              <ul role="list" className="divide-y divide-[var(--border)]/60">
                {groupItems.map((item) => {
                  const flatIndex = items.findIndex((x) => x.id === item.id);
                  const isActive = flatIndex === activeIndex;
                  const isSelected = selectedIds.has(item.id);
                  return (
                    <li
                      key={item.id}
                      data-testid="datalist-row"
                      data-active={isActive ? "true" : "false"}
                      style={{
                        height: compact ? "var(--row-height-compact)" : "var(--row-height)",
                      }}
                      onClick={() => setActiveIndex(flatIndex)}
                      onDoubleClick={() => onOpen(item)}
                      className={cn(
                        "group flex cursor-pointer items-center gap-3 px-6 transition-colors duration-100 hover:bg-[var(--surface-subtle)]",
                        isActive && "bg-[var(--accent-soft)]/50",
                      )}
                    >
                      <div
                        onClick={(e) => e.stopPropagation()}
                        className={cn(
                          "transition-opacity duration-100",
                          isSelected ? "opacity-100" : "opacity-0 group-hover:opacity-100",
                        )}
                      >
                        <CheckboxInput
                          aria-label={`Chọn ${item.name}`}
                          checked={isSelected}
                          onChange={() => toggleSelect(item.id)}
                        />
                      </div>
                      <span className="w-36 shrink-0 font-mono text-[12px] text-[var(--text-muted)]">
                        {item.name}
                      </span>
                      <span className="min-w-0 flex-1 truncate font-medium text-[var(--text)]">
                        {item.title || "(Chưa có tiêu đề)"}
                      </span>
                      {item.amount ? (
                        <span className="font-mono text-[12px] text-[var(--text)]">
                          {item.amount}
                        </span>
                      ) : null}
                      <StatusDot tone={docstatusToTone(item.docstatus)} />
                      <span className="w-24 text-right font-mono text-[11px] text-[var(--text-muted)]">
                        {item.createdAt.slice(0, 10)}
                      </span>
                    </li>
                  );
                })}
              </ul>
            </section>
          ))}

          {hasMore && onLoadMore ? (
            <div className="flex justify-center py-4">
              <Button type="button" variant="secondary" size="sm" onClick={onLoadMore}>
                Tải thêm
              </Button>
            </div>
          ) : null}
        </div>
      )}
    </div>
  );
}
