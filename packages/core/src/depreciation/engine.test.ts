import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { MoneyDecimal } from "../decimal.js";
import { generateDepreciationSchedule } from "./engine.js";

describe("Pure Depreciation Engine (M8-T02, §4.9)", () => {
  it("T-DEP-1: cost 12,000,000, salvage 1,200,000, 36 months -> 300,000/month, total 10,800,000", () => {
    const rows = generateDepreciationSchedule({
      cost: "12000000",
      salvage: "1200000",
      usefulLifePeriods: 36,
      startDate: "2026-01-01",
      method: "STRAIGHT_LINE",
      precision: 0,
    });

    expect(rows).toHaveLength(36);
    for (const r of rows) {
      expect(r.depreciationAmount).toBe("300000");
    }
    expect(rows[35]?.accumulatedDepreciation).toBe("10800000");
    expect(rows[35]?.netBookValue).toBe("1200000");
  });

  it("T-DEP-2: cost 1,000.00, salvage 0, 3 months -> 333.33, 333.33, 333.34", () => {
    const rows = generateDepreciationSchedule({
      cost: "1000.00",
      salvage: "0.00",
      usefulLifePeriods: 3,
      startDate: "2026-01-01",
      method: "STRAIGHT_LINE",
      precision: 2,
    });

    expect(rows.map((r) => r.depreciationAmount)).toEqual(["333.33", "333.33", "333.34"]);
    expect(rows[2]?.netBookValue).toBe("0.00");
  });

  it("T-DEP-3: cost 10,000, rate 20%/year (DECLINING_BALANCE) -> 2000, 1600, 1280, ...", () => {
    const rows = generateDepreciationSchedule({
      cost: "10000.00",
      salvage: "0.00",
      usefulLifePeriods: 5,
      startDate: "2026-01-01",
      method: "DECLINING_BALANCE",
      rate: "0.20",
      periodUnit: "YEAR",
      precision: 2,
    });

    expect(rows[0]?.depreciationAmount).toBe("2000.00");
    expect(rows[1]?.depreciationAmount).toBe("1600.00");
    expect(rows[2]?.depreciationAmount).toBe("1280.00");
    expect(rows[4]?.netBookValue).toBe("0.00");
  });

  it("Property (1000 runs): Σ schedule === cost - salvage AND NBV never < salvage", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 100, max: 10_000_000 }),
        fc.integer({ min: 0, max: 50 }),
        fc.integer({ min: 1, max: 60 }),
        fc.constantFrom<"STRAIGHT_LINE" | "DECLINING_BALANCE">(
          "STRAIGHT_LINE",
          "DECLINING_BALANCE",
        ),
        (costCents, salvagePct, life, method) => {
          const cost = new MoneyDecimal(costCents).div(100);
          const salvage = cost.times(salvagePct).div(100).toDecimalPlaces(2);
          const rows = generateDepreciationSchedule({
            cost: cost.toFixed(2),
            salvage: salvage.toFixed(2),
            usefulLifePeriods: life,
            startDate: "2026-01-01",
            method,
            rate: "0.20",
            precision: 2,
          });

          const sum = rows.reduce((s, r) => s.plus(r.depreciationAmount), new MoneyDecimal(0));
          expect(sum.eq(cost.minus(salvage))).toBe(true);
          for (const row of rows) {
            expect(new MoneyDecimal(row.netBookValue).gte(salvage)).toBe(true);
          }
        },
      ),
      { numRuns: 1000 },
    );
  });
});
