import { describe, expect, it } from "vitest";
import {
  explainDomainError,
  extractMentions,
  translateNaturalLanguageToFilter,
} from "../copilot/assistant.js";
import { formatVnd, validateVnTaxId } from "../localization/vn.js";

describe("M10 Core: AI Copilot read-only assistant, Mentions & VN Localization", () => {
  it("explains domain errors and translates Vietnamese natural language into read-only filters", () => {
    expect(explainDomainError("UNBALANCED")).toContain("Tổng Nợ");
    expect(explainDomainError("PERIOD_CLOSED")).toContain("khóa sổ");

    const filter = translateNaturalLanguageToFilter('Tìm hóa đơn đã ghi sổ "Acme"');
    expect(filter.doctype).toBe("Sales Invoice");
    expect(filter.docstatus).toBe(1);
    expect(filter.search).toBe("Acme");

    expect(extractMentions("Nhờ @ketoan@lass.local và @admin@lass.local duyệt giúp")).toEqual([
      "ketoan@lass.local",
      "admin@lass.local",
    ]);
  });

  it("validates Vietnamese Tax ID (MST 10 or 10-3 digits) and formats VND", () => {
    expect(validateVnTaxId("0101234567").valid).toBe(true);
    expect(validateVnTaxId("0101234567-001").valid).toBe(true);
    expect(validateVnTaxId("12345").valid).toBe(false);
    expect(formatVnd("12500000.60")).toBe("12.500.001 ₫");
  });
});
