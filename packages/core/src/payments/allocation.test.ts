import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { MoneyDecimal } from "../decimal.js";
import {
  allocatePaymentAutomatically,
  calculateExchangeGainLoss,
  classifyAgingBucket,
} from "./allocation.js";
import { parseBankStatementCsv, suggestBankMatches } from "./bank-csv.js";

describe("Payment allocation, Exchange Gain/Loss, Aging & Bank CSV matching (M5-T02, M5-T05, M5-T07)", () => {
  it("T-PAY-1: allocates 250 across Invoice A (100 due day 5) and Invoice B (200 due day 10) -> A=100, B=150 (rem 50)", () => {
    const res = allocatePaymentAutomatically("250.00", [
      {
        id: "inv-b",
        name: "SINV-B",
        postingDate: "2026-06-01",
        dueDate: "2026-06-10",
        outstandingAmount: "200.00",
      },
      {
        id: "inv-a",
        name: "SINV-A",
        postingDate: "2026-06-01",
        dueDate: "2026-06-05",
        outstandingAmount: "100.00",
      },
    ]);

    expect(res.allocations).toEqual([
      {
        invoiceId: "inv-a",
        invoiceName: "SINV-A",
        allocatedAmount: "100.00",
        remainingOutstanding: "0.00",
      },
      {
        invoiceId: "inv-b",
        invoiceName: "SINV-B",
        allocatedAmount: "150.00",
        remainingOutstanding: "50.00",
      },
    ]);
    expect(res.totalAllocated).toBe("250.00");
    expect(res.unallocatedAmount).toBe("0.00");
  });

  it("Property (1000 runs): Σ allocations <= payment, never exceeds invoice outstanding, exact conservation", () => {
    fc.assert(
      fc.property(
        fc.integer({ min: 1, max: 1_000_000 }),
        fc.array(
          fc.record({
            outCents: fc.integer({ min: 1, max: 300_000 }),
            dueDay: fc.integer({ min: 1, max: 28 }),
          }),
          { minLength: 0, maxLength: 8 },
        ),
        (payCents, rawInvoices) => {
          const paymentStr = new MoneyDecimal(payCents).div(100).toFixed(2);
          const invoices = rawInvoices.map((r, i) => ({
            id: `inv-${i}`,
            name: `SINV-${i}`,
            postingDate: "2026-06-01",
            dueDate: `2026-06-${String(r.dueDay).padStart(2, "0")}`,
            outstandingAmount: new MoneyDecimal(r.outCents).div(100).toFixed(2),
          }));

          const result = allocatePaymentAutomatically(paymentStr, invoices, 2);
          const sumAlloc = result.allocations.reduce(
            (s, a) => s.plus(a.allocatedAmount),
            new MoneyDecimal(0),
          );
          expect(sumAlloc.lte(paymentStr)).toBe(true);
          expect(sumAlloc.plus(result.unallocatedAmount).eq(paymentStr)).toBe(true);

          for (const a of result.allocations) {
            const orig = invoices.find((inv) => inv.id === a.invoiceId);
            expect(orig).toBeDefined();
            if (orig) {
              expect(new MoneyDecimal(a.allocatedAmount).lte(orig.outstandingAmount)).toBe(true);
              expect(new MoneyDecimal(a.remainingOutstanding).gte(0)).toBe(true);
            }
          }
        },
      ),
      { numRuns: 1000 },
    );
  });

  it("M5-T05 & M5-T06: computes multi-currency exchange gain/loss and classifies AR/AP aging buckets", () => {
    // Booked 100 USD @ 25,000 = 2,500,000 VND; received @ 25,400 = 2,540,000 VND -> Gain +40,000 VND
    const fx = calculateExchangeGainLoss({
      allocatedForeignAmount: "100.00",
      invoiceExchangeRate: "25000",
      paymentExchangeRate: "25400",
      paymentType: "RECEIVE",
      precision: 2,
    });
    expect(fx.invoiceBaseAmount).toBe("2500000.00");
    expect(fx.paymentBaseAmount).toBe("2540000.00");
    expect(fx.gainLossAmount).toBe("40000.00");

    expect(classifyAgingBucket("2026-06-20", "2026-06-30")).toBe("0-30");
    expect(classifyAgingBucket("2026-05-15", "2026-06-30")).toBe("31-60");
    expect(classifyAgingBucket("2026-04-15", "2026-06-30")).toBe("61-90");
    expect(classifyAgingBucket("2026-01-01", "2026-06-30")).toBe("90+");
  });

  it("M5-T07: parses bank CSV dry-run with per-line errors and ranks automatic match suggestions", () => {
    const csv = [
      "date,amount,reference,description",
      "2026-06-15,250.00,PE-2026-00001,Khach hang chuyen khoan",
      "bad-date,100.00,REF-2,Dong loi ngay",
      "2026-06-16,not-a-number,REF-3,Dong loi so tien",
    ].join("\n");

    const parsed = parseBankStatementCsv(csv);
    expect(parsed.validRows).toHaveLength(1);
    expect(parsed.errors).toHaveLength(2);
    expect(parsed.errors[0]?.lineNumber).toBe(3);
    expect(parsed.errors[1]?.lineNumber).toBe(4);

    const firstValid = parsed.validRows[0];
    expect(firstValid).toBeDefined();
    if (!firstValid) return;
    const matches = suggestBankMatches(firstValid, [
      {
        id: "pe-1",
        voucherType: "Payment Entry",
        voucherName: "PE-2026-00001",
        postingDate: "2026-06-15",
        amount: "250.00",
        reference: "PE-2026-00001",
      },
      {
        id: "pe-2",
        voucherType: "Payment Entry",
        voucherName: "PE-2026-00002",
        postingDate: "2026-06-14",
        amount: "250.00",
        reference: "OTHER",
      },
    ]);

    expect(matches).toHaveLength(2);
    expect(matches[0]?.candidateId).toBe("pe-1");
    expect(matches[0]?.score).toBe(100);
  });
});
