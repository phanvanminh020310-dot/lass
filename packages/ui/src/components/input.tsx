import * as React from "react";
import { cn } from "../lib/utils.js";

export const Input = React.forwardRef<
  HTMLInputElement,
  React.InputHTMLAttributes<HTMLInputElement>
>(({ className, type = "text", ...props }, ref) => (
  <input
    ref={ref}
    type={type}
    className={cn(
      "flex h-8 w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 text-[13px] text-[var(--text)] placeholder:text-[var(--text-muted)] transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:bg-[var(--surface-subtle)] disabled:text-[var(--text-muted)]",
      className,
    )}
    {...props}
  />
));
Input.displayName = "Input";

export const Textarea = React.forwardRef<
  HTMLTextAreaElement,
  React.TextareaHTMLAttributes<HTMLTextAreaElement>
>(({ className, ...props }, ref) => (
  <textarea
    ref={ref}
    className={cn(
      "flex min-h-[76px] w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 py-2 text-[13px] text-[var(--text)] placeholder:text-[var(--text-muted)] transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:bg-[var(--surface-subtle)] disabled:text-[var(--text-muted)]",
      className,
    )}
    {...props}
  />
));
Textarea.displayName = "Textarea";

export const SelectInput = React.forwardRef<
  HTMLSelectElement,
  React.SelectHTMLAttributes<HTMLSelectElement>
>(({ className, children, ...props }, ref) => (
  <select
    ref={ref}
    className={cn(
      "flex h-8 w-full rounded-[var(--radius-control)] border border-[var(--border-strong)] bg-[var(--bg)] px-2.5 text-[13px] text-[var(--text)] transition-colors duration-100 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)] focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:bg-[var(--surface-subtle)] disabled:text-[var(--text-muted)]",
      className,
    )}
    {...props}
  >
    {children}
  </select>
));
SelectInput.displayName = "SelectInput";

export interface CheckboxInputProps extends Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "type"
> {
  label?: string;
}

export const CheckboxInput = React.forwardRef<HTMLInputElement, CheckboxInputProps>(
  ({ className, label, ...props }, ref) => (
    <label className="inline-flex cursor-pointer items-center gap-2 text-[13px] text-[var(--text)]">
      <input
        ref={ref}
        type="checkbox"
        className={cn(
          "h-3.5 w-3.5 rounded-[4px] border border-[var(--border-strong)] accent-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent)]",
          className,
        )}
        {...props}
      />
      {label ? <span>{label}</span> : null}
    </label>
  ),
);
CheckboxInput.displayName = "CheckboxInput";
