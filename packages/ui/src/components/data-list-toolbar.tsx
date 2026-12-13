"use client";

import { ChevronDown, Filter, Plus, Search, SlidersHorizontal } from "lucide-react";
import type { RefObject } from "react";
import { useState } from "react";
import { Button } from "./button.js";
import { CheckboxInput, Input, SelectInput } from "./input.js";

export type DataListGroupBy = "none" | "docstatus" | "date";

export interface DataListToolbarProps {
  search: string;
  onSearchChange: (value: string) => void;
  searchInputRef: RefObject<HTMLInputElement | null>;
  statusFilter: string;
  onStatusFilterChange: (value: string) => void;
  groupBy: DataListGroupBy;
  onGroupByChange: (value: DataListGroupBy) => void;
  sortDir: "asc" | "desc";
  onSortDirChange: (value: "asc" | "desc") => void;
  compact: boolean;
  onCompactChange: (value: boolean) => void;
  selectedCount: number;
  canCreate: boolean;
  onCreate?: () => void;
  createLabel: string;
}

export function DataListToolbar({
  search,
  onSearchChange,
  searchInputRef,
  statusFilter,
  onStatusFilterChange,
  groupBy,
  onGroupByChange,
  sortDir,
  onSortDirChange,
  compact,
  onCompactChange,
  selectedCount,
  canCreate,
  onCreate,
  createLabel,
}: DataListToolbarProps) {
  const [showDisplay, setShowDisplay] = useState(false);

  return (
    <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--bg)] px-6 py-2">
      <div className="flex flex-wrap items-center gap-2">
        <div className="relative w-56">
          <Search className="pointer-events-none absolute left-2.5 top-2 h-3.5 w-3.5 text-[var(--text-muted)]" />
          <Input
            ref={searchInputRef}
            data-testid="datalist-search"
            value={search}
            onChange={(e) => onSearchChange(e.target.value)}
            placeholder="Tìm kiếm..."
            className="pl-8"
          />
        </div>

        <div className="inline-flex items-center gap-1.5 rounded-[var(--radius-control)] border border-[var(--border)] bg-[var(--surface-subtle)] px-2 py-1 text-[12px]">
          <Filter className="h-3.5 w-3.5 text-[var(--text-muted)]" />
          <span className="text-[var(--text-muted)]">Trạng thái:</span>
          <SelectInput
            data-testid="datalist-status-filter"
            aria-label="Lọc theo trạng thái"
            value={statusFilter}
            onChange={(e) => onStatusFilterChange(e.target.value)}
            className="h-6 w-auto border-0 bg-transparent px-1 text-[12px]"
          >
            <option value="all">Tất cả</option>
            <option value="0">Nháp</option>
            <option value="1">Đã ghi sổ</option>
            <option value="2">Đã hủy</option>
          </SelectInput>
        </div>

        {selectedCount > 0 ? (
          <span className="rounded-[var(--radius-control)] bg-[var(--accent-soft)] px-2 py-1 text-[12px] font-medium text-[var(--accent)]">
            Đã chọn {selectedCount}
          </span>
        ) : null}
      </div>

      <div className="relative flex items-center gap-2">
        <Button
          type="button"
          variant="secondary"
          size="sm"
          data-testid="datalist-display-btn"
          onClick={() => setShowDisplay((v) => !v)}
        >
          <SlidersHorizontal className="h-3.5 w-3.5" />
          Display
          <ChevronDown className="h-3 w-3 text-[var(--text-muted)]" />
        </Button>

        {showDisplay ? (
          <div
            data-testid="datalist-display-popover"
            className="absolute right-0 top-9 z-30 w-64 rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg)] p-3 shadow-[var(--shadow-popover)]"
          >
            <div className="space-y-3 text-[12px]">
              <label className="block">
                <span className="mb-1 block text-[var(--text-muted)]">Nhóm theo</span>
                <SelectInput
                  data-testid="datalist-group-select"
                  value={groupBy}
                  onChange={(e) => onGroupByChange(e.target.value as DataListGroupBy)}
                >
                  <option value="none">Không nhóm</option>
                  <option value="docstatus">Trạng thái</option>
                  <option value="date">Ngày tạo</option>
                </SelectInput>
              </label>
              <label className="block">
                <span className="mb-1 block text-[var(--text-muted)]">Sắp xếp ngày tạo</span>
                <SelectInput
                  data-testid="datalist-sort-select"
                  value={sortDir}
                  onChange={(e) => onSortDirChange(e.target.value as "asc" | "desc")}
                >
                  <option value="desc">Mới nhất trước</option>
                  <option value="asc">Cũ nhất trước</option>
                </SelectInput>
              </label>
              <CheckboxInput
                label="Hiển thị mật độ gọn (28px)"
                checked={compact}
                onChange={(e) => onCompactChange(e.target.checked)}
              />
            </div>
          </div>
        ) : null}

        {canCreate && onCreate ? (
          <Button type="button" size="sm" data-testid="datalist-create-btn" onClick={onCreate}>
            <Plus className="h-3.5 w-3.5" />
            {createLabel}
          </Button>
        ) : null}
      </div>
    </div>
  );
}
