import type { ZodError } from "zod";

export const ERROR_CODES = [
  "VALIDATION",
  "FORBIDDEN",
  "UNAUTHORIZED",
  "NOT_FOUND",
  "CONFLICT",
  "DOCSTATUS_INVALID",
  "PERIOD_CLOSED",
  "INSUFFICIENT_STOCK",
  "UNBALANCED",
  "LINKED_DOCUMENTS",
  "RATE_LIMITED",
  "INTERNAL",
] as const;

export type ErrorCode = (typeof ERROR_CODES)[number];

export const HTTP_STATUS_BY_CODE: Record<ErrorCode, number> = {
  VALIDATION: 400,
  UNAUTHORIZED: 401,
  FORBIDDEN: 403,
  NOT_FOUND: 404,
  CONFLICT: 409,
  DOCSTATUS_INVALID: 422,
  PERIOD_CLOSED: 422,
  INSUFFICIENT_STOCK: 422,
  UNBALANCED: 422,
  LINKED_DOCUMENTS: 422,
  RATE_LIMITED: 429,
  INTERNAL: 500,
};

export interface ApiOkEnvelope<TData, TMeta = Record<string, unknown>> {
  ok: true;
  data: TData;
  meta?: TMeta;
}

export interface ApiErrorEnvelope {
  ok: false;
  error: {
    code: ErrorCode;
    message: string;
    fields?: Record<string, string[]>;
  };
}

export class AppError extends Error {
  public readonly code: ErrorCode;
  public readonly statusCode: number;
  public readonly fields?: Record<string, string[]>;

  constructor(code: ErrorCode, message: string, fields?: Record<string, string[]>) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.statusCode = HTTP_STATUS_BY_CODE[code];
    this.fields = fields;
  }
}

export function ok<TData, TMeta = Record<string, unknown>>(
  data: TData,
  meta?: TMeta,
): ApiOkEnvelope<TData, TMeta> {
  return meta === undefined ? { ok: true, data } : { ok: true, data, meta };
}

export function err(
  code: ErrorCode,
  message: string,
  fields?: Record<string, string[]>,
): ApiErrorEnvelope {
  return fields === undefined
    ? { ok: false, error: { code, message } }
    : { ok: false, error: { code, message, fields } };
}

export function formatZodFields(error: ZodError): Record<string, string[]> {
  const fields: Record<string, string[]> = {};
  for (const issue of error.issues) {
    const key = issue.path.length > 0 ? issue.path.join(".") : "_root";
    const list = fields[key];
    if (list) {
      list.push(issue.message);
    } else {
      fields[key] = [issue.message];
    }
  }
  return fields;
}
