export const DOMAIN_ERROR_CODES = [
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

export type DomainErrorCode = (typeof DOMAIN_ERROR_CODES)[number];

export class DomainError extends Error {
  public readonly code: DomainErrorCode;
  public readonly fields?: Record<string, string[]>;
  public readonly details?: unknown;

  constructor(
    code: DomainErrorCode,
    message: string,
    options?: { fields?: Record<string, string[]>; details?: unknown },
  ) {
    super(message);
    this.name = "DomainError";
    this.code = code;
    this.fields = options?.fields;
    this.details = options?.details;
  }
}
