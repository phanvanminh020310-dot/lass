"use client";

import { useVirtualizer } from "@tanstack/react-virtual";
import { Plus, Trash2 } from "lucide-react";
import { useRef } from "react";
import { Button } from "./button.js";
import { Input } from "./input.js";

export interface ChildGridColumn {
  readonly key: string;
  readonly label: string;
  readonly mono?: boolean;
  readonly widthClass?: string;
}

export interface ChildGridRow {
  readonly id?: string;
  readonly data: Record<string, unknown>;
}

export interface ChildGridServerTotals {
  readonly rowCount: number;
  readonly totalQty: string;
  readonly totalAmount: string;
}

export interface ChildGridProps {
  columns: readonly ChildGridColumn[];
  rows: readonly ChildGridRow[];
  onChange: (rows: ChildGridRow[]) => void;
  readOnly?: boolean;
  serverTotals?: ChildGridServerTotals;
}

export function ChildGrid({
  columns,
  rows,
  onChange,
  readOnly = false,
  serverTotals,
}: ChildGridProps) {
  const scrollRef = useRef<HTMLDivElement>(null);
  const useVirtual = rows.length > 100;

  const virtualizer = useVirtualizer({
    count: rows.length,
    getScrollElement: () => scrollRef.current,
    estimateSize: () => 36,
    overscan: 12,
    enabled: useVirtual,
  });

  const updateCell = (rowIndex: number, colKey: string, value: string) => {
    const next = rows.map((row, idx) =>
      idx === rowIndex ? { ...row, data: { ...row.data, [colKey]: value } } : row,
    );
    onChange(next);
  };

  const addRow = () => {
    const emptyData: Record<string, unknown> = {};
    for (const col of columns) emptyData[col.key] = "";
    onChange([...rows, { data: emptyData }]);
  };

  const removeRow = (rowIndex: number) => {
    onChange(rows.filter((_, idx) => idx !== rowIndex));
  };

  const handlePaste = (event: React.ClipboardEvent, startRow: number, startCol: number) => {
    if (readOnly) return;
    const text = event.clipboardData.getData("text/plain");
    if (!text.includes("\n") && !text.includes("\t")) return;

    event.preventDefault();
    const lines = text
      .replace(/\r\n/g, "\n")
      .split("\n")
      .filter((line) => line.length > 0);

    const next = [...rows];
    for (let r = 0; r < lines.length; r++) {
      const cells = (lines[r] ?? "").split("\t");
      const targetRowIdx = startRow + r;
      const existing = next[targetRowIdx];
      const baseData: Record<string, unknown> = existing ? { ...existing.data } : {};

      for (let c = 0; c < cells.length; c++) {
        const col = columns[startCol + c];
        if (col) {
          baseData[col.key] = cells[c]?.trim() ?? "";
        }
      }
      next[targetRowIdx] = existing ? { ...existing, data: baseData } : { data: baseData };
    }
    onChange(next);
  };

  const handleKeyDown = (event: React.KeyboardEvent, rowIdx: number, colIdx: number) => {
    if (event.key === "Enter" && !readOnly) {
      event.preventDefault();
      if (rowIdx === rows.length - 1) {
        addRow();
      }
      const nextInput = scrollRef.current?.querySelector<HTMLInputElement>(
        `[data-cell="${rowIdx + 1}-${colIdx}"]`,
      );
      nextInput?.focus();
    }
  };

  const renderRow = (rowIdx: number, style?: React.CSSProperties) => {
    const row = rows[rowIdx];
    if (!row) return null;
    return (
      <div
        key={row.id ?? `row-${rowIdx}`}
        data-testid="child-grid-row"
        style={style}
        className="flex h-[36px] items-center gap-2 border-b border-[var(--border)] px-3 hover:bg-[var(--surface-subtle)]"
      >
        <span className="w-8 shrink-0 font-mono text-[11px] text-[var(--text-muted)]">
          {rowIdx + 1}
        </span>
        {columns.map((col, colIdx) => (
          <div key={col.key} className={col.widthClass ?? "flex-1"}>
            <Input
              data-cell={`${rowIdx}-${colIdx}`}
              disabled={readOnly}
              value={String(row.data[col.key] ?? "")}
              onChange={(e) => updateCell(rowIdx, col.key, e.target.value)}
              onPaste={(e) => handlePaste(e, rowIdx, colIdx)}
              onKeyDown={(e) => handleKeyDown(e, rowIdx, colIdx)}
              className={`h-7 border-transparent bg-transparent px-1.5 hover:border-[var(--border)] focus-visible:border-[var(--accent)] focus-visible:bg-[var(--bg)] ${
                col.mono ? "font-mono text-right" : ""
              }`}
            />
          </div>
        ))}
        {!readOnly ? (
          <Button
            type="button"
            variant="ghost"
            size="icon"
            aria-label={`Xóa dòng ${rowIdx + 1}`}
            className="h-7 w-7 text-[var(--text-muted)] hover:text-[var(--danger)]"
            onClick={() => removeRow(rowIdx)}
          >
            <Trash2 className="h-3.5 w-3.5" />
          </Button>
        ) : null}
      </div>
    );
  };

  return (
    <div
      data-testid="child-grid"
      data-virtualized={useVirtual ? "true" : "false"}
      className="overflow-hidden rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg)]"
    >
      <div className="flex items-center gap-2 border-b border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2 text-[11px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
        <span className="w-8 shrink-0">#</span>
        {columns.map((col) => (
          <span key={col.key} className={col.widthClass ?? "flex-1"}>
            {col.label}
          </span>
        ))}
        {!readOnly ? <span className="w-7" /> : null}
      </div>

      <div ref={scrollRef} className="max-h-[360px] overflow-y-auto">
        {useVirtual ? (
          <div style={{ height: `${virtualizer.getTotalSize()}px`, position: "relative" }}>
            {virtualizer.getVirtualItems().map((vRow) =>
              renderRow(vRow.index, {
                position: "absolute",
                top: 0,
                left: 0,
                width: "100%",
                transform: `translateY(${vRow.start}px)`,
              }),
            )}
          </div>
        ) : (
          rows.map((_, idx) => renderRow(idx))
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] bg-[var(--surface-subtle)] px-3 py-2 text-[12px]">
        {!readOnly ? (
          <Button
            type="button"
            variant="secondary"
            size="sm"
            data-testid="child-grid-add-row"
            onClick={addRow}
          >
            <Plus className="h-3.5 w-3.5" />
            Thêm dòng
          </Button>
        ) : (
          <span className="text-[var(--text-muted)]">Bảng con đã khóa</span>
        )}

        <div
          data-testid="child-grid-server-totals"
          className="flex items-center gap-4 font-mono text-[12px]"
        >
          <span className="text-[var(--text-muted)]">
            Số dòng: <strong className="text-[var(--text)]">{rows.length}</strong>
          </span>
          {serverTotals ? (
            <>
              <span className="text-[var(--text-muted)]">
                SL (server): <strong className="text-[var(--text)]">{serverTotals.totalQty}</strong>
              </span>
              <span className="text-[var(--text-muted)]">
                Tổng tiền (server):{" "}
                <strong className="text-[var(--text)]">{serverTotals.totalAmount}</strong>
              </span>
            </>
          ) : null}
        </div>
      </div>
    </div>
  );
}
