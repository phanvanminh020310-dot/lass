import { describe, expect, it } from "vitest";
import { buildAmendmentName, formatSeriesName, parseNamingPattern } from "./pattern.js";

describe("Naming series pattern parser (M1-T03, §4.3)", () => {
  it("parses tokens {YYYY}, {YY}, {MM}, {COMPANY_ABBR}, and {#####}", () => {
    const parsed = parseNamingPattern("{COMPANY_ABBR}-SINV-{YYYY}-{MM}-{#####}", {
      date: new Date("2026-03-15T00:00:00Z"),
      companyAbbr: "LVN",
    });

    expect(parsed.seriesKey).toBe("LVN-SINV-2026-03-{#5}");
    expect(parsed.padWidth).toBe(5);
    expect(formatSeriesName(parsed, 1)).toBe("LVN-SINV-2026-03-00001");
    expect(formatSeriesName(parsed, 42)).toBe("LVN-SINV-2026-03-00042");
  });

  it("produces different seriesKey across years for automatic annual reset", () => {
    const y2026 = parseNamingPattern("SINV-{YYYY}-{####}", {
      date: new Date("2026-12-31T00:00:00Z"),
    });
    const y2027 = parseNamingPattern("SINV-{YYYY}-{####}", {
      date: new Date("2027-01-01T00:00:00Z"),
    });
    expect(y2026.seriesKey).not.toBe(y2027.seriesKey);
    expect(formatSeriesName(y2027, 1)).toBe("SINV-2027-0001");
  });

  it("computes incremental amendment names (-1, -2, -3)", () => {
    expect(buildAmendmentName("SINV-2026-00001")).toBe("SINV-2026-00001-1");
    expect(buildAmendmentName("SINV-2026-00001-1")).toBe("SINV-2026-00001-2");
    expect(buildAmendmentName("SINV-2026-00001-9")).toBe("SINV-2026-00001-10");
  });
});
