import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { MoneyDecimal } from "../decimal.js";
import { calculateInvoiceTaxes } from "./engine.js";

describe("Pure Tax Engine (M4-T01, §4.6)", () => {
  it("T-TAX-1: matches exact cent-level cascade (289.83)", () => {
    const result = calculateInvoiceTaxes({
      precision: 2,
      items: [
        { id: "i1", qty: "2", rate: "100.00" },
        { id: "i2", qty: "1", rate: "50.50" },
      ],
      taxes: [
        { idx: 1, accountId: "tax-vat", chargeType: "ON_NET_TOTAL", rate: "10" },
        {
          idx: 2,
          accountId: "tax-surcharge",
          chargeType: "ON_PREVIOUS_ROW_TOTAL",
          rate: "5",
          rowId: 1,
        },
        {
          idx: 3,
          accountId: "tax-cess",
          chargeType: "ON_PREVIOUS_ROW_AMOUNT",
          rate: "2",
          rowId: 1,
        },
      ],
    });

    expect(result.netTotal).toBe("250.50");
    expect(result.taxes[0]?.taxAmount).toBe("25.05");
    expect(result.taxes[0]?.cumulativeTotal).toBe("275.55");
    expect(result.taxes[1]?.taxAmount).toBe("13.78");
    expect(result.taxes[2]?.taxAmount).toBe("0.50");
    expect(result.totalTaxes).toBe("39.33");
    expect(result.grandTotal).toBe("289.83");
  });

  it("T-TAX-2: inclusive 110.00 with 10% tax extracts net 100.00 and tax 10.00", () => {
    const result = calculateInvoiceTaxes({
      precision: 2,
      items: [{ id: "i1", qty: "1", rate: "110.00" }],
      taxes: [
        {
          idx: 1,
          accountId: "tax-vat",
          chargeType: "ON_NET_TOTAL",
          rate: "10",
          includedInPrintRate: true,
        },
      ],
    });

    expect(result.netTotal).toBe("100.00");
    expect(result.taxes[0]?.taxAmount).toBe("10.00");
    expect(result.grandTotal).toBe("110.00");
  });

  it("supports ACTUAL tax, DEDUCT withholding, and invoice-level discount with exact allocation", () => {
    const result = calculateInvoiceTaxes({
      precision: 2,
      additionalDiscountAmount: "10.00",
      items: [
        { id: "i1", qty: "1", rate: "60.00" },
        { id: "i2", qty: "1", rate: "40.00" },
      ],
      taxes: [
        { idx: 1, accountId: "ship", chargeType: "ACTUAL", taxAmount: "15.00" },
        {
          idx: 2,
          accountId: "wht",
          chargeType: "ON_NET_TOTAL",
          rate: "5",
          addDeduct: "DEDUCT",
        },
      ],
    });

    expect(result.netTotal).toBe("90.00");
    expect(result.taxes[0]?.taxAmount).toBe("15.00");
    expect(result.taxes[1]?.taxAmount).toBe("-4.50");
    expect(result.grandTotal).toBe("100.50");
  });

  it("Property (1000 runs): grandTotal is invariant to item ordering and Σ line tax allocations = tax row amount", () => {
    fc.assert(
      fc.property(
        fc.array(
          fc.record({
            qty: fc.integer({ min: 1, max: 50 }),
            rateCents: fc.integer({ min: 100, max: 100_000 }),
          }),
          { minLength: 1, maxLength: 8 },
        ),
        fc.integer({ min: 0, max: 25 }),
        fc.integer({ min: 0, max: 5000 }),
        (rawItems, vatRate, actualCents) => {
          const items = rawItems.map((it, idx) => ({
            id: `item-${idx}`,
            qty: String(it.qty),
            rate: new MoneyDecimal(it.rateCents).div(100).toFixed(2),
          }));
          const reversed = [...items].reverse();
          const taxes = [
            {
              idx: 1,
              accountId: "vat",
              chargeType: "ON_NET_TOTAL" as const,
              rate: String(vatRate),
            },
            {
              idx: 2,
              accountId: "ship",
              chargeType: "ACTUAL" as const,
              taxAmount: new MoneyDecimal(actualCents).div(100).toFixed(2),
            },
          ];

          const r1 = calculateInvoiceTaxes({ precision: 2, items, taxes });
          const r2 = calculateInvoiceTaxes({ precision: 2, items: reversed, taxes });

          expect(r1.grandTotal).toBe(r2.grandTotal);
          expect(r1.netTotal).toBe(r2.netTotal);

          for (const taxRow of r1.taxes) {
            const allocSum = Object.values(taxRow.itemAllocations).reduce(
              (acc, val) => acc.plus(val),
              new MoneyDecimal(0),
            );
            expect(allocSum.eq(taxRow.taxAmount)).toBe(true);
          }
        },
      ),
      { numRuns: 1000 },
    );
  });
});
