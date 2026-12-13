export type FieldType =
  | "Data"
  | "Text"
  | "Int"
  | "Decimal"
  | "Currency"
  | "Percent"
  | "Date"
  | "Datetime"
  | "Select"
  | "Check"
  | "Link"
  | "DynamicLink"
  | "Table"
  | "Attach"
  | "Code";

export interface DocField {
  readonly fieldname: string;
  readonly label: string;
  readonly fieldtype: FieldType;
  readonly reqd?: boolean;
  readonly unique?: boolean;
  readonly readOnly?: boolean;
  readonly hidden?: boolean;
  readonly options?: string;
  readonly default?: string | number | boolean;
  readonly dependsOn?: string;
  readonly mandatoryDependsOn?: string;
  readonly fetchFrom?: string;
  readonly inListView?: boolean;
  readonly inStandardFilter?: boolean;
  readonly allowOnSubmit?: boolean;
  readonly noCopy?: boolean;
  readonly setOnlyOnce?: boolean;
  readonly precision?: number;
  readonly permlevel?: number;
  readonly section?: string;
}

export type NamingRule =
  | { readonly kind: "series"; readonly pattern: string }
  | { readonly kind: "field"; readonly field: string }
  | { readonly kind: "uuid" };

export interface PermissionRule {
  readonly role: string;
  readonly permlevel: number;
  readonly read?: boolean;
  readonly write?: boolean;
  readonly create?: boolean;
  readonly delete?: boolean;
  readonly submit?: boolean;
  readonly cancel?: boolean;
  readonly amend?: boolean;
  readonly report?: boolean;
  readonly export?: boolean;
  readonly print?: boolean;
  readonly share?: boolean;
  readonly ifOwner?: boolean;
}

export interface DocTypeDef {
  readonly name: string;
  readonly module: string;
  readonly isSubmittable: boolean;
  readonly isChild?: boolean;
  readonly isTree?: boolean;
  readonly isSingle?: boolean;
  readonly namingRule: NamingRule;
  readonly titleField: string;
  readonly sortField: string;
  readonly searchFields: readonly string[];
  readonly fields: readonly DocField[];
  readonly permissions: readonly PermissionRule[];
  readonly controller: string;
}
