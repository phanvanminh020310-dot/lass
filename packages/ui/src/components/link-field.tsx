"use client";

import { useEffect, useState } from "react";
import { Button } from "./button.js";
import { Input } from "./input.js";

export interface LinkOption {
  readonly value: string;
  readonly label: string;
  readonly sublabel?: string;
}

export interface LinkFieldProps {
  id?: string;
  testId?: string;
  value: string;
  onChange: (value: string) => void;
  fetchOptions: (query: string) => Promise<readonly LinkOption[]>;
  disabled?: boolean;
  placeholder?: string;
}

export function LinkField({
  id,
  testId,
  value,
  onChange,
  fetchOptions,
  disabled = false,
  placeholder = "Chọn hoặc nhập để tìm...",
}: LinkFieldProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState("");
  const [options, setOptions] = useState<readonly LinkOption[]>([]);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    if (!open || disabled) return;
    let active = true;
    setLoading(true);
    fetchOptions(query)
      .then((res) => {
        if (active) setOptions(res);
      })
      .catch(() => {
        if (active) setOptions([]);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [open, query, disabled, fetchOptions]);

  const selected = options.find((opt) => opt.value === value);

  return (
    <div className="relative">
      <Input
        id={id}
        data-testid={testId}
        disabled={disabled}
        value={open ? query : (selected?.label ?? value)}
        placeholder={placeholder}
        onFocus={() => {
          if (!disabled) {
            setOpen(true);
            setQuery(value);
          }
        }}
        onBlur={() => {
          setTimeout(() => setOpen(false), 150);
        }}
        onChange={(e) => {
          setQuery(e.target.value);
          onChange(e.target.value);
          if (!open) setOpen(true);
        }}
      />
      {open && !disabled ? (
        <div
          role="listbox"
          className="absolute left-0 right-0 top-9 z-40 max-h-52 overflow-y-auto rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg)] p-1 shadow-[var(--shadow-popover)]"
        >
          {loading ? (
            <div className="px-2.5 py-2 text-[12px] text-[var(--text-muted)]">Đang tải...</div>
          ) : options.length === 0 ? (
            <div className="px-2.5 py-2 text-[12px] text-[var(--text-muted)]">
              Không có kết quả phù hợp.
            </div>
          ) : (
            options.map((opt) => (
              <Button
                key={opt.value}
                type="button"
                variant="ghost"
                onMouseDown={(e) => {
                  e.preventDefault();
                  onChange(opt.value);
                  setOpen(false);
                }}
                className="flex h-auto w-full items-center justify-between px-2.5 py-1.5 text-left text-[13px]"
              >
                <span className="truncate">{opt.label}</span>
                {opt.sublabel ? (
                  <span className="ml-2 font-mono text-[11px] text-[var(--text-muted)]">
                    {opt.sublabel}
                  </span>
                ) : null}
              </Button>
            ))
          )}
        </div>
      ) : null}
    </div>
  );
}
