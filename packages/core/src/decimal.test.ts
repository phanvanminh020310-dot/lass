import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { MoneyDecimal, roundHalfUp, toDecimalString } from "./decimal.js";

describe("MoneyDecimal (P3 & §4.6 rounding)", () => {
  it("rounds half up accurately for positive and negative values", () => {
    expect(roundHalfUp("13.7775", 2).toFixed(2)).toBe("13.78");
    expect(roundHalfUp("0.501", 2).toFixed(2)).toBe("0.50");
    expect(roundHalfUp("2.005", 2).toFixed(2)).toBe("2.01");
    expect(roundHalfUp("-2.005", 2).toFixed(2)).toBe("-2.01");
  });

  it("formats decimal string with fixed scale without floating point drift", () => {
    const a = new MoneyDecimal("0.1");
    const b = new MoneyDecimal("0.2");
    expect(toDecimalString(a.plus(b), 2)).toBe("0.30");
  });

  it("preserves additive commutativity across random decimal strings", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: -1_000_000, max: 1_000_000 }),
        fc.integer({ min: -1_000_000, max: 1_000_000 }),
        (x, y) => {
          const dx = new MoneyDecimal(x).div(100);
          const dy = new MoneyDecimal(y).div(100);
          expect(dx.plus(dy).eq(dy.plus(dx))).toBe(true);
        },
      ),
    );
  });
});
