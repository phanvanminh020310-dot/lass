import { z, type ZodObject, type ZodRawShape, type ZodTypeAny } from "zod";
import type { DocField, DocTypeDef, FieldType } from "./types.js";

const DECIMAL_STRING_REGEX = /^-?\d+(\.\d+)?$/;
const ISO_DATE_REGEX = /^\d{4}-\d{2}-\d{2}$/;

function buildFieldZod(field: DocField): ZodTypeAny {
  let base: ZodTypeAny;
  switch (field.fieldtype) {
    case "Data":
    case "Text":
    case "Link":
    case "DynamicLink":
    case "Attach":
    case "Code":
      base = field.reqd ? z.string().min(1) : z.string();
      break;
    case "Int":
      base = z.number().int();
      break;
    case "Decimal":
    case "Currency":
    case "Percent":
      base = z
        .string()
        .regex(DECIMAL_STRING_REGEX, "Giá trị số thập phân phải là chuỗi decimal hợp lệ.");
      break;
    case "Date":
      base = z.string().regex(ISO_DATE_REGEX, "Ngày phải đúng định dạng YYYY-MM-DD.");
      break;
    case "Datetime":
      base = z.string().datetime();
      break;
    case "Select": {
      const choices = (field.options ?? "")
        .split("\n")
        .map((c) => c.trim())
        .filter((c) => c.length > 0);
      if (choices.length > 0) {
        const [first, ...rest] = choices;
        base = first !== undefined ? z.enum([first, ...rest]) : z.string();
      } else {
        base = z.string();
      }
      break;
    }
    case "Check":
      base = z.boolean();
      break;
    case "Table":
      base = z.array(z.record(z.string(), z.unknown()));
      break;
  }

  return field.reqd ? base : base.optional();
}

export function buildZodSchema(docType: DocTypeDef): ZodObject<ZodRawShape> {
  const shape: ZodRawShape = {};
  for (const field of docType.fields) {
    shape[field.fieldname] = buildFieldZod(field);
  }
  return z.object(shape);
}

export interface ListColumnConfig {
  readonly fieldname: string;
  readonly label: string;
  readonly fieldtype: FieldType;
}

export function buildListColumns(docType: DocTypeDef): readonly ListColumnConfig[] {
  return docType.fields
    .filter((f) => f.inListView === true && f.hidden !== true)
    .map((f) => ({
      fieldname: f.fieldname,
      label: f.label,
      fieldtype: f.fieldtype,
    }));
}

export interface FormFieldConfig {
  readonly fieldname: string;
  readonly label: string;
  readonly fieldtype: FieldType;
  readonly reqd: boolean;
  readonly readOnly: boolean;
  readonly hidden: boolean;
  readonly allowOnSubmit: boolean;
  readonly permlevel: number;
  readonly options?: string;
  readonly precision?: number;
  readonly dependsOn?: string;
}

export interface FormSectionConfig {
  readonly id: string;
  readonly label: string;
  readonly fields: readonly FormFieldConfig[];
}

export interface FormLayoutConfig {
  readonly sections: readonly FormSectionConfig[];
}

export function buildFormLayout(docType: DocTypeDef): FormLayoutConfig {
  const sectionMap = new Map<string, FormFieldConfig[]>();

  for (const field of docType.fields) {
    const sectionName = field.section ?? "Thông tin chung";
    const list = sectionMap.get(sectionName) ?? [];
    const cfg: FormFieldConfig = {
      fieldname: field.fieldname,
      label: field.label,
      fieldtype: field.fieldtype,
      reqd: field.reqd === true,
      readOnly: field.readOnly === true,
      hidden: field.hidden === true,
      allowOnSubmit: field.allowOnSubmit === true,
      permlevel: field.permlevel ?? 0,
      ...(field.options !== undefined ? { options: field.options } : {}),
      ...(field.precision !== undefined ? { precision: field.precision } : {}),
      ...(field.dependsOn !== undefined ? { dependsOn: field.dependsOn } : {}),
    };
    list.push(cfg);
    sectionMap.set(sectionName, list);
  }

  const sections: FormSectionConfig[] = [];
  for (const [label, fields] of sectionMap.entries()) {
    const id = label === "Thông tin chung" ? "general" : label.toLowerCase().replace(/\s+/g, "_");
    sections.push({ id, label, fields });
  }

  return { sections };
}

export interface StandardFilterConfig {
  readonly fieldname: string;
  readonly label: string;
  readonly fieldtype: FieldType;
  readonly options?: string;
}

export function buildStandardFilters(docType: DocTypeDef): readonly StandardFilterConfig[] {
  return docType.fields
    .filter((f) => f.inStandardFilter === true && f.hidden !== true)
    .map((f) => ({
      fieldname: f.fieldname,
      label: f.label,
      fieldtype: f.fieldtype,
      ...(f.options !== undefined ? { options: f.options } : {}),
    }));
}
