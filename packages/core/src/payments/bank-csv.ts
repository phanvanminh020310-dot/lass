import { MoneyDecimal, toDecimalString } from "../decimal.js";

export interface ParsedBankCsvRow {
  readonly lineNumber: number;
  readonly transactionDate: string;
  readonly amount: string;
  readonly reference: string;
  readonly description: string;
}

export interface BankCsvRowError {
  readonly lineNumber: number;
  readonly message: string;
}

export interface BankCsvDryRunResult {
  readonly validRows: readonly ParsedBankCsvRow[];
  readonly errors: readonly BankCsvRowError[];
}

export function parseBankStatementCsv(csvText: string): BankCsvDryRunResult {
  const lines = csvText
    .replace(/\r\n/g, "\n")
    .split("\n")
    .map((l) => l.trim())
    .filter((l) => l.length > 0);

  const validRows: ParsedBankCsvRow[] = [];
  const errors: BankCsvRowError[] = [];

  // Skip header if first column says date
  const startIdx = lines[0]?.toLowerCase().startsWith("date") ? 1 : 0;

  for (let i = startIdx; i < lines.length; i++) {
    const lineNumber = i + 1;
    const cols = (lines[i] ?? "").split(",").map((c) => c.trim());
    const [txDate, amountRaw, reference, description] = cols;

    if (!txDate || !/^\d{4}-\d{2}-\d{2}$/.test(txDate)) {
      errors.push({ lineNumber, message: `Ngày giao dịch không hợp lệ: "${txDate ?? ""}".` });
      continue;
    }
    if (!amountRaw || !/^-?\d+(\.\d+)?$/.test(amountRaw)) {
      errors.push({ lineNumber, message: `Số tiền không hợp lệ: "${amountRaw ?? ""}".` });
      continue;
    }
    validRows.push({
      lineNumber,
      transactionDate: txDate,
      amount: toDecimalString(amountRaw, 4),
      reference: reference ?? "",
      description: description ?? "",
    });
  }

  return { validRows, errors };
}

export interface MatchCandidate {
  readonly id: string;
  readonly voucherType: string;
  readonly voucherName: string;
  readonly postingDate: string;
  readonly amount: string;
  readonly reference?: string | null;
}

export interface MatchSuggestion {
  readonly candidateId: string;
  readonly voucherName: string;
  readonly score: number;
  readonly reasons: readonly string[];
}

export function suggestBankMatches(
  tx: { readonly transactionDate: string; readonly amount: string; readonly reference: string },
  candidates: readonly MatchCandidate[],
): readonly MatchSuggestion[] {
  const txAmt = new MoneyDecimal(tx.amount).abs();
  const txMs = Date.parse(`${tx.transactionDate}T00:00:00Z`);
  const txRef = tx.reference.trim().toLowerCase();

  const suggestions: MatchSuggestion[] = [];

  for (const c of candidates) {
    const cAmt = new MoneyDecimal(c.amount).abs();
    if (!cAmt.eq(txAmt)) continue;

    let score = 50;
    const reasons: string[] = ["Khớp chính xác số tiền"];

    const cMs = Date.parse(`${c.postingDate}T00:00:00Z`);
    const dayDiff = Math.abs(Math.round((txMs - cMs) / 86_400_000));
    if (dayDiff === 0) {
      score += 30;
      reasons.push("Trùng ngày giao dịch");
    } else if (dayDiff <= 3) {
      score += 15;
      reasons.push(`Lệch ngày nhỏ (${dayDiff} ngày)`);
    }

    const cRef = (c.reference ?? c.voucherName).toLowerCase();
    if (txRef.length > 0 && (cRef.includes(txRef) || txRef.includes(c.voucherName.toLowerCase()))) {
      score += 20;
      reasons.push("Khớp mã tham chiếu");
    }

    suggestions.push({
      candidateId: c.id,
      voucherName: c.voucherName,
      score,
      reasons,
    });
  }

  return suggestions.sort((a, b) => b.score - a.score);
}
