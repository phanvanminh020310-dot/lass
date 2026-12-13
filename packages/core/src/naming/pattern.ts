export interface NamingPatternContext {
  readonly date?: Date;
  readonly companyAbbr?: string;
}

export interface ParsedNamingPattern {
  readonly seriesKey: string;
  readonly prefix: string;
  readonly suffix: string;
  readonly padWidth: number;
}

const COUNTER_TOKEN_REGEX = /\{(#+)\}/;

export function parseNamingPattern(
  pattern: string,
  context: NamingPatternContext = {},
): ParsedNamingPattern {
  const date = context.date ?? new Date();
  const yyyy = String(date.getUTCFullYear());
  const yy = yyyy.slice(-2);
  const mm = String(date.getUTCMonth() + 1).padStart(2, "0");

  let resolved = pattern.replaceAll("{YYYY}", yyyy).replaceAll("{YY}", yy).replaceAll("{MM}", mm);

  if (resolved.includes("{COMPANY_ABBR}")) {
    if (!context.companyAbbr || context.companyAbbr.trim().length === 0) {
      throw new Error("Thiếu mã viết tắt công ty ({COMPANY_ABBR}) cho naming series.");
    }
    resolved = resolved.replaceAll("{COMPANY_ABBR}", context.companyAbbr.trim());
  }

  const match = COUNTER_TOKEN_REGEX.exec(resolved);
  if (!match || !match[1]) {
    throw new Error(`Mẫu naming series không hợp lệ (thiếu token {#...}): "${pattern}"`);
  }

  const padWidth = match[1].length;
  const tokenIndex = match.index;
  const prefix = resolved.slice(0, tokenIndex);
  const suffix = resolved.slice(tokenIndex + match[0].length);
  const seriesKey = `${prefix}{#${padWidth}}${suffix}`;

  return { seriesKey, prefix, suffix, padWidth };
}

export function formatSeriesName(parsed: ParsedNamingPattern, counterValue: number): string {
  const padded = String(counterValue).padStart(parsed.padWidth, "0");
  return `${parsed.prefix}${padded}${parsed.suffix}`;
}

export function buildAmendmentName(sourceName: string, isAlreadyAmended?: boolean): string {
  if (isAlreadyAmended === false) {
    return `${sourceName}-1`;
  }
  const match = /^(.*)-([1-9]\d*)$/.exec(sourceName);
  if (match && match[1] && match[2]) {
    if (isAlreadyAmended === true || !sourceName.endsWith(`-0${match[2]}`)) {
      const next = Number.parseInt(match[2], 10) + 1;
      return `${match[1]}-${next}`;
    }
  }
  return `${sourceName}-1`;
}
