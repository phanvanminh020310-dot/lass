"use client";

import { buildFormLayout, type DocTypeDef, type FormFieldConfig } from "@lass/meta";
import { ChevronDown, ChevronRight } from "lucide-react";
import { useState } from "react";
import { Button } from "./button.js";
import { CheckboxInput, Input, SelectInput, Textarea } from "./input.js";
import { LinkField, type LinkOption } from "./link-field.js";

export interface DocFormProps {
  docType: DocTypeDef;
  docstatus: number;
  values: Record<string, unknown>;
  onChange: (fieldname: string, value: unknown) => void;
  fetchLinkOptions?: (targetDoctype: string, query: string) => Promise<readonly LinkOption[]>;
  fieldErrors?: Readonly<Record<string, string[]>>;
}

function evaluateDependsOn(expr: string | undefined, values: Record<string, unknown>): boolean {
  if (!expr) return true;
  const trimmed = expr.trim();
  const eqMatch = /^([a-zA-Z0-9_]+)\s*===\s*["']([^"']+)["']$/.exec(trimmed);
  if (eqMatch && eqMatch[1] && eqMatch[2] !== undefined) {
    return String(values[eqMatch[1]] ?? "") === eqMatch[2];
  }
  return Boolean(values[trimmed]);
}

export function DocForm({
  docType,
  docstatus,
  values,
  onChange,
  fetchLinkOptions,
  fieldErrors,
}: DocFormProps) {
  const layout = buildFormLayout(docType);
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});

  const toggleSection = (id: string) => {
    setCollapsed((prev) => ({ ...prev, [id]: !prev[id] }));
  };

  const renderControl = (field: FormFieldConfig, isLocked: boolean) => {
    const rawVal = values[field.fieldname];
    const stringVal = rawVal === undefined || rawVal === null ? "" : String(rawVal);

    if (field.fieldtype === "Text") {
      return (
        <Textarea
          id={`field-${field.fieldname}`}
          data-testid={`docform-field-${field.fieldname}`}
          disabled={isLocked}
          value={stringVal}
          onChange={(e) => onChange(field.fieldname, e.target.value)}
        />
      );
    }

    if (field.fieldtype === "Select") {
      const choices = (field.options ?? "")
        .split("\n")
        .map((s) => s.trim())
        .filter((s) => s.length > 0);
      return (
        <SelectInput
          id={`field-${field.fieldname}`}
          data-testid={`docform-field-${field.fieldname}`}
          disabled={isLocked}
          value={stringVal}
          onChange={(e) => onChange(field.fieldname, e.target.value)}
        >
          <option value="">-- Chọn --</option>
          {choices.map((choice) => (
            <option key={choice} value={choice}>
              {choice}
            </option>
          ))}
        </SelectInput>
      );
    }

    if (field.fieldtype === "Check") {
      return (
        <CheckboxInput
          id={`field-${field.fieldname}`}
          data-testid={`docform-field-${field.fieldname}`}
          disabled={isLocked}
          checked={Boolean(rawVal)}
          onChange={(e) => onChange(field.fieldname, e.target.checked)}
          label={field.label}
        />
      );
    }

    if (field.fieldtype === "Link" && field.options && fetchLinkOptions) {
      return (
        <LinkField
          id={`field-${field.fieldname}`}
          testId={`docform-field-${field.fieldname}`}
          disabled={isLocked}
          value={stringVal}
          onChange={(val) => onChange(field.fieldname, val)}
          fetchOptions={(q) => fetchLinkOptions(field.options ?? "", q)}
        />
      );
    }

    const isNumeric =
      field.fieldtype === "Currency" ||
      field.fieldtype === "Decimal" ||
      field.fieldtype === "Percent" ||
      field.fieldtype === "Int";

    return (
      <Input
        id={`field-${field.fieldname}`}
        data-testid={`docform-field-${field.fieldname}`}
        type={field.fieldtype === "Date" ? "date" : "text"}
        inputMode={isNumeric ? "decimal" : undefined}
        disabled={isLocked}
        value={stringVal}
        onChange={(e) => {
          const val =
            field.fieldtype === "Int" && /^\d+$/.test(e.target.value)
              ? Number.parseInt(e.target.value, 10)
              : e.target.value;
          onChange(field.fieldname, val);
        }}
        className={isNumeric ? "font-mono" : undefined}
      />
    );
  };

  return (
    <div data-testid="doc-form" className="space-y-4">
      {layout.sections.map((section) => {
        const isClosed = collapsed[section.id] === true;
        const visibleFields = section.fields.filter(
          (f) => !f.hidden && f.fieldtype !== "Table" && evaluateDependsOn(f.dependsOn, values),
        );

        return (
          <section
            key={section.id}
            className="rounded-[var(--radius-card)] border border-[var(--border)] bg-[var(--bg)]"
          >
            <Button
              type="button"
              variant="ghost"
              onClick={() => toggleSection(section.id)}
              className="flex h-10 w-full items-center justify-between rounded-b-none border-b border-[var(--border)] px-4 text-[13px] font-semibold"
            >
              <span>{section.label}</span>
              {isClosed ? (
                <ChevronRight className="h-4 w-4 text-[var(--text-muted)]" />
              ) : (
                <ChevronDown className="h-4 w-4 text-[var(--text-muted)]" />
              )}
            </Button>

            {!isClosed ? (
              <div className="grid grid-cols-1 gap-4 p-4 sm:grid-cols-2">
                {visibleFields.map((field) => {
                  const isLocked =
                    field.readOnly || docstatus === 2 || (docstatus === 1 && !field.allowOnSubmit);
                  const errors = fieldErrors?.[field.fieldname];

                  return (
                    <div
                      key={field.fieldname}
                      className={field.fieldtype === "Text" ? "sm:col-span-2" : undefined}
                    >
                      {field.fieldtype !== "Check" ? (
                        <label
                          htmlFor={`field-${field.fieldname}`}
                          className="mb-1 block text-[12px] font-medium text-[var(--text-muted)]"
                        >
                          {field.label}
                          {field.reqd ? (
                            <span className="ml-0.5 text-[var(--danger)]">*</span>
                          ) : null}
                        </label>
                      ) : null}
                      {renderControl(field, isLocked)}
                      {errors && errors.length > 0 ? (
                        <p role="alert" className="mt-1 text-[12px] text-[var(--danger)]">
                          {errors.join(", ")}
                        </p>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            ) : null}
          </section>
        );
      })}
    </div>
  );
}
