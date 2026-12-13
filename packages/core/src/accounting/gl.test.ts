import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { MoneyDecimal } from "../decimal.js";
import { DomainError } from "../errors.js";
import { prepareBalancedGlEntries } from "./gl.js";

describe("Pure GL balancing & round-off rules (M3-T03, M3-T04, §4.5)", () => {
  it("satisfies Σdebit = Σcredit across 1000 random balanced vouchers", () => {
    fc.assert(
      fc.property(
        fc.array(fc.integer({ min: 1, max: 10_000_000 }), { minLength: 1, maxLength: 10 }),
        (centsList) => {
          let total = new MoneyDecimal(0);
          const entries = centsList.map((c, idx) => {
            const amt = new MoneyDecimal(c).div(100);
            total = total.plus(amt);
            return { accountId: `acc-dr-${idx}`, debit: amt.toFixed(4) };
          });
          entries.push({ accountId: "acc-cr-main", debit: "0", credit: total.toFixed(4) } as {
            accountId: string;
            debit: string;
            credit?: string;
          });

          const normalized = prepareBalancedGlEntries(entries);
          const sumDr = normalized.reduce((s, e) => s.plus(e.debit), new MoneyDecimal(0));
          const sumCr = normalized.reduce((s, e) => s.plus(e.credit), new MoneyDecimal(0));
          expect(sumDr.eq(sumCr)).toBe(true);
        },
      ),
      { numRuns: 1000 },
    );
  });

  it("auto-posts ≤ 0.01 difference to Round Off and rejects 0.02 as UNBALANCED", () => {
    const rounded = prepareBalancedGlEntries(
      [
        { accountId: "acc-1", debit: "100.01" },
        { accountId: "acc-2", credit: "100.00" },
      ],
      { roundOffAccountId: "acc-round-off" },
    );
    expect(rounded).toHaveLength(3);
    expect(rounded[2]?.accountId).toBe("acc-round-off");
    expect(rounded[2]?.credit).toBe("0.0100");

    expect(() =>
      prepareBalancedGlEntries(
        [
          { accountId: "acc-1", debit: "100.02" },
          { accountId: "acc-2", credit: "100.00" },
        ],
        { roundOffAccountId: "acc-round-off" },
      ),
    ).toThrow(DomainError);
  });
});
